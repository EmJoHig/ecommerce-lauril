import { lstat } from "node:fs/promises";

export async function isFinancialWindowPending(): Promise<boolean> {
  const path = process.env.LAURIL_FINANCIAL_GUARD;
  if (!path) return false;
  if (path !== "/root/lauril-releases/deploy/pending") return true;
  try {
    await lstat(path);
    return true;
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) return true;
    try {
      const directory = await lstat("/root/lauril-releases/deploy");
      return !directory.isDirectory() || directory.isSymbolicLink();
    } catch {
      return true;
    }
  }
}
