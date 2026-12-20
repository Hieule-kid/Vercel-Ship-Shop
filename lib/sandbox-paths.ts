/** Sandbox paths, dependency-free so the workflow bundle doesn't pull in `@vercel/sandbox`. */

// /vercel/sandbox is the sandbox's writable working directory.
export const WORKDIR = "/vercel/sandbox";
export const DATA_DIR = `${WORKDIR}/data`;
export const MEMORY_DIR = `${WORKDIR}/memory`;
export const MEMORY_FILE = `${MEMORY_DIR}/admin-memory.md`;
