// The profile identifier must remain stable across native upgrades.
import {sha256Hex as digest} from '../app/server/sha256.ts'
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
const sharedCLI = "/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex";
export const cli = existsSync(sharedCLI) ? sharedCLI : join(homedir(), sharedCLI.slice(1));
export {digest}
export function requireValue(ok, code = "unavailable") {
  if (!ok) throw Error(code);
}
export function accountKey(result) {
  requireValue(result?.account?.type === "chatgpt" && !!result.userId && !!result.account.email, "signedOut");
  return digest(["Workspace bOS/6.4", result.userId, result.account.email.toLowerCase(), result.account.workspaceId || result.account.accountId || result.account.workspaceName || ""].join("\0"));
}

// The Mac bundle builds these same rules from the web source. An explicit
// recipient must never be forwarded to the assistant as an ordinary prompt.
export {messageRequest} from '../app/lib/message-request.ts'
export {containsCredential} from '../app/lib/private-text.ts'
export const validId=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value)
export const validSeat=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)
