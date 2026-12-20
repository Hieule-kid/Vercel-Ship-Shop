/**
 * The admin agent's persistent, named Vercel Sandbox: runs `bash` and holds the memory file.
 * Network is denied and no app secrets are passed in; store data is written in as files.
 */
import { Sandbox } from "@vercel/sandbox";
import { ADMIN_PASSWORD } from "./admin-auth";
import { DATA_DIR, MEMORY_DIR, MEMORY_FILE } from "./sandbox-paths";

export { DATA_DIR, MEMORY_DIR, MEMORY_FILE, WORKDIR } from "./sandbox-paths";

export const ADMIN_SANDBOX_NAME = "ship-it-shop-admin";

const SESSION_TIMEOUT_MS = 10 * 60 * 1000;
const MAX_MEMORY_BYTES = 20_000;
const MAX_NOTE_CHARS = 500;

export async function getAdminSandbox(): Promise<Sandbox> {
  return Sandbox.getOrCreate({
    name: ADMIN_SANDBOX_NAME,
    persistent: true,
    networkPolicy: "deny-all",
    timeout: SESSION_TIMEOUT_MS,
    // Memory must outlive the default 30-day snapshot TTL.
    snapshotExpiration: 0,
    keepLastSnapshots: { count: 1 },
    tags: { app: "ship-it-shop", role: "admin-agent" },
    onCreate: async (sandbox) => {
      await sandbox.mkDir(DATA_DIR);
      await sandbox.mkDir(MEMORY_DIR);
    },
  });
}

export interface MemoryRead {
  /** File contents, or null when no memory has been saved yet. */
  memory: string | null;
  /** Set when the sandbox could not be reached (the chat should still work). */
  error: string | null;
}

/** Read the memory file; a missing file is normal, and a sandbox failure must not break the chat. */
export async function readAdminMemory(): Promise<MemoryRead> {
  try {
    const sandbox = await getAdminSandbox();
    const buffer = await sandbox.readFileToBuffer({ path: MEMORY_FILE });
    if (!buffer) return { memory: null, error: null };
    const text = buffer.toString("utf8");
    return { memory: text.trim() ? text : null, error: null };
  } catch (err) {
    console.error("[admin] could not read memory:", err);
    return { memory: null, error: "the admin sandbox was unreachable" };
  }
}

export class MemoryError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "MemoryError";
    this.code = code;
  }
}

/** Keep a note to one line and refuse anything that looks like a credential. */
export function sanitizeNote(raw: string): string {
  const note = raw.replace(/\s+/g, " ").trim();
  if (!note) throw new MemoryError("EMPTY_NOTE", "The note is empty.");
  if (note.length > MAX_NOTE_CHARS) {
    throw new MemoryError(
      "NOTE_TOO_LONG",
      `Notes must be at most ${MAX_NOTE_CHARS} characters; shorten it and try again.`,
    );
  }
  const secrets = [process.env.BYPASS_SECRET, ADMIN_PASSWORD].filter(
    (s): s is string => Boolean(s),
  );
  if (secrets.some((s) => note.includes(s))) {
    throw new MemoryError(
      "SENSITIVE_NOTE",
      "That note appears to contain a credential, so it was not saved.",
    );
  }
  return note;
}

/** Append one dated note to the memory file in the sandbox. */
export async function appendAdminMemory(
  rawNote: string,
  today: string,
): Promise<{ note: string; totalNotes: number }> {
  const note = sanitizeNote(rawNote);
  const sandbox = await getAdminSandbox();
  const existing = (await sandbox.readFileToBuffer({ path: MEMORY_FILE }))?.toString("utf8") ?? "";
  const line = `- [${today}] ${note}\n`;
  const next = existing.endsWith("\n") || existing === "" ? existing + line : `${existing}\n${line}`;
  if (Buffer.byteLength(next, "utf8") > MAX_MEMORY_BYTES) {
    throw new MemoryError(
      "MEMORY_FULL",
      "Saved memory is full. Ask an employee which older notes can be removed before adding more.",
    );
  }
  await sandbox.writeFiles([{ path: MEMORY_FILE, content: Buffer.from(next, "utf8") }]);
  return { note, totalNotes: next.split("\n").filter((l) => l.startsWith("- ")).length };
}
