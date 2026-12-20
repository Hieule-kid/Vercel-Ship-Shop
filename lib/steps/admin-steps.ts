/** Step functions behind the admin tools: read-only store fetches saved in full to the sandbox for `bash`. */
import {
  getBackOfficeReturns,
  getBackOfficeSales,
  getBackOfficeStock,
  getBackOfficeSupportTickets,
  type GetBackOfficeReturnsParams,
  type GetBackOfficeSalesParams,
  type GetBackOfficeStockParams,
  type GetBackOfficeSupportTicketsParams,
} from "@/lib/api";
import type {
  AdminDatasetResult,
  BashResult,
  DatasetResult,
  SaveMemoryResult,
} from "@/lib/agent-types";
import {
  DATA_DIR,
  MEMORY_FILE,
  MemoryError,
  WORKDIR,
  appendAdminMemory,
  getAdminSandbox,
} from "@/lib/sandbox";
import { ToolInputError, toolStep } from "@/lib/tool-helpers";
import type {
  BackOfficeDateRangeMeta,
  BackOfficeSalesMeta,
  BackOfficeStockMeta,
  ProductSalesRow,
  Return,
  StockEntry,
  SupportTicket,
} from "@/lib/types";

const PREVIEW_ROWS = 25;
const MAX_STOCK_PAGES = 20;
const STOCK_PAGE_SIZE = 200;

const BASH_TIMEOUT_MS = 60_000;
const BASH_MAX_COMMAND_CHARS = 20_000;
const BASH_MAX_OUTPUT_CHARS = 8_000;

/** Write ALL fetched rows into the sandbox and return a model-sized preview. */
async function saveDataset<Row, Meta>(
  name: string,
  query: unknown,
  rows: Row[],
  meta: Meta,
): Promise<DatasetResult<Row, Meta>> {
  const sandbox = await getAdminSandbox();
  const file = `${DATA_DIR}/${name}-${Date.now()}.json`;
  const payload = { fetchedAt: new Date().toISOString(), query, meta, rows };
  await sandbox.writeFiles([
    { path: file, content: Buffer.from(JSON.stringify(payload, null, 2), "utf8") },
  ]);
  return {
    ok: true,
    rowCount: rows.length,
    preview: rows.slice(0, PREVIEW_ROWS),
    previewTruncated: rows.length > PREVIEW_ROWS,
    file,
    meta,
  };
}

export async function getSupportTicketsStep(
  input: GetBackOfficeSupportTicketsParams,
): Promise<AdminDatasetResult<SupportTicket, BackOfficeDateRangeMeta>> {
  "use step";
  return toolStep(async () => {
    const { data, meta } = await getBackOfficeSupportTickets(input);
    return await saveDataset("support-tickets", input, data, meta);
  });
}

export async function getReturnsHistoryStep(
  input: GetBackOfficeReturnsParams,
): Promise<AdminDatasetResult<Return, BackOfficeDateRangeMeta>> {
  "use step";
  return toolStep(async () => {
    const { data, meta } = await getBackOfficeReturns(input);
    return await saveDataset("returns", input, data, meta);
  });
}

export type InventoryMeta = BackOfficeStockMeta & {
  pagesFetched: number;
  /** True when more pages exist than were fetched (page cap or single-page mode). */
  moreAvailable: boolean;
};

export async function getInventoryStockStep(
  input: GetBackOfficeStockParams & { fetchAllPages?: boolean },
): Promise<AdminDatasetResult<StockEntry, InventoryMeta>> {
  "use step";
  return toolStep(async () => {
    const { fetchAllPages, ...params } = input;

    if (!fetchAllPages) {
      const { data, meta } = await getBackOfficeStock(params);
      return await saveDataset("inventory", input, data, {
        ...meta,
        pagesFetched: 1,
        moreAvailable: meta.pagination.hasNextPage,
      });
    }

    const rows: StockEntry[] = [];
    let page = params.page ?? 1;
    let pagesFetched = 0;
    let last: BackOfficeStockMeta | null = null;
    while (pagesFetched < MAX_STOCK_PAGES) {
      const res = await getBackOfficeStock({
        ...params,
        page,
        limit: STOCK_PAGE_SIZE,
      });
      rows.push(...res.data);
      last = res.meta;
      pagesFetched += 1;
      if (!res.meta.pagination.hasNextPage) break;
      page += 1;
    }
    const meta: InventoryMeta = {
      ...(last as BackOfficeStockMeta),
      pagesFetched,
      moreAvailable: Boolean(last?.pagination.hasNextPage),
    };
    return await saveDataset("inventory", input, rows, meta);
  });
}

export async function getSalesAnalyticsStep(
  input: GetBackOfficeSalesParams,
): Promise<AdminDatasetResult<ProductSalesRow, BackOfficeSalesMeta>> {
  "use step";
  return toolStep(async () => {
    const { data, meta } = await getBackOfficeSales(input);
    return await saveDataset("sales", input, data, meta);
  });
}

function clip(text: string): { text: string; truncated: boolean } {
  if (text.length <= BASH_MAX_OUTPUT_CHARS) return { text, truncated: false };
  return {
    text: `${text.slice(0, BASH_MAX_OUTPUT_CHARS)}\n… [output truncated]`,
    truncated: true,
  };
}

/** Run a shell command in the sandbox. A non-zero exit is a normal result; only infrastructure failures are `ok:false`. */
export async function bashStep(input: { command: string }): Promise<BashResult> {
  "use step";
  return toolStep(async () => {
    const command = input.command;
    if (!command.trim()) {
      throw new ToolInputError("EMPTY_COMMAND", "The command is empty.");
    }
    if (command.length > BASH_MAX_COMMAND_CHARS) {
      throw new ToolInputError(
        "COMMAND_TOO_LONG",
        `Commands are limited to ${BASH_MAX_COMMAND_CHARS} characters. Split the work into smaller scripts.`,
      );
    }

    const sandbox = await getAdminSandbox();
    const started = Date.now();
    let result;
    try {
      result = await sandbox.runCommand({
        cmd: "bash",
        args: ["-c", command],
        cwd: WORKDIR,
        signal: AbortSignal.timeout(BASH_TIMEOUT_MS),
      });
    } catch (err) {
      if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
        throw new ToolInputError(
          "COMMAND_TIMEOUT",
          `The command did not finish within ${BASH_TIMEOUT_MS / 1000}s and was stopped. Use a simpler script.`,
        );
      }
      throw err;
    }

    const [stdout, stderr] = await Promise.all([result.stdout(), result.stderr()]);
    const out = clip(stdout);
    const errOut = clip(stderr);
    return {
      ok: true as const,
      command,
      exitCode: result.exitCode,
      stdout: out.text,
      stderr: errOut.text,
      truncated: out.truncated || errOut.truncated,
      durationMs: Date.now() - started,
    };
  });
}
bashStep.maxRetries = 2;

export async function saveMemoryStep(input: {
  note: string;
  today: string;
}): Promise<SaveMemoryResult> {
  "use step";
  return toolStep(async () => {
    try {
      const { note, totalNotes } = await appendAdminMemory(input.note, input.today);
      return { ok: true as const, file: MEMORY_FILE, savedNote: note, totalNotes };
    } catch (err) {
      if (err instanceof MemoryError) {
        throw new ToolInputError(err.code, err.message);
      }
      throw err;
    }
  });
}
