// The profile identifier must remain stable across native upgrades.
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
const sharedCLI = "/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex";
export const cli = existsSync(sharedCLI) ? sharedCLI : join(homedir(), sharedCLI.slice(1));
export const digest = (text) => createHash("sha256").update(text).digest("hex");
export function requireValue(ok, code = "unavailable") {
  if (!ok) throw Error(code);
}
export function accountKey(result) {
  requireValue(result?.account?.type === "chatgpt" && !!result.userId && !!result.account.email, "signedOut");
  return digest(["Workspace bOS/6.4", result.userId, result.account.email.toLowerCase(), result.account.workspaceId || result.account.accountId || result.account.workspaceName || ""].join("\0"));
}
