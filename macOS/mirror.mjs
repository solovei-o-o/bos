// <stdin>
import { createInterface as createInterface2 } from "node:readline";
import { createHash as createHash3 } from "node:crypto";
import { realpathSync as realpathSync2 } from "node:fs";
import { pathToFileURL } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

// shared/core-session.mjs
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
var sharedCLI = "/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex";
var cli = existsSync(sharedCLI) ? sharedCLI : join(homedir(), sharedCLI.slice(1));
var digest = (text) => createHash("sha256").update(text).digest("hex");
function requireValue(ok2, code = "unavailable") {
  if (!ok2) throw Error(code);
}
function accountKey(result) {
  requireValue(result?.account?.type === "chatgpt" && !!result.userId && !!result.account.email, "signedOut");
  return digest(["Workspace bOS/6.4", result.userId, result.account.email.toLowerCase(), result.account.workspaceId || result.account.accountId || result.account.workspaceName || ""].join("\0"));
}
var fixed;
function pairedIdentity() {
  return fixed;
}
function bind(input) {
  requireValue(Object.keys(input).length === 2 && typeof input.pin === "string" && /^[a-f0-9]{64}$/.test(input.pin) && (!fixed || fixed === input.pin) && input.request);
  fixed = input.pin;
  return input.request;
}

// The console and mirror must pin exactly the same profile and Work topics.
import { launch, createWork, meta, validModel } from './work-chat.mjs';

// shared/message-request.ts
var groups = {
  general: ["general", "\u0437\u0430\u0433\u0430\u043B\u044C\u043D\u0438\u0439", "\u043E\u0431\u0449\u0438\u0439", "\u043A\u043E\u043C\u0430\u043D\u0434\u0456", "\u043A\u043E\u043C\u0430\u043D\u0434\u0435", "team", "\u05E6\u05D5\u05D5\u05EA", "\u05DB\u05DC\u05DC\u05D9"],
  buying: ["buying", "media buying", "\u043C\u0435\u0434\u0456\u0430\u0431\u0430\u0457\u043D\u0433", "\u043C\u0435\u0434\u0456\u0430\u0431\u0430\u0456\u043D\u0433", "\u0431\u0430\u0457\u043D\u0433", "\u043C\u0435\u0434\u0438\u0430\u0431\u0430\u0438\u043D\u0433", "\u0431\u0430\u0438\u043D\u0433", "\u05E8\u05DB\u05E9 \u05DE\u05D3\u05D9\u05D4"],
  finance: ["finance", "\u0444\u0456\u043D\u0430\u043D\u0441\u0438", "\u0444\u0456\u043D\u0430\u043D\u0441\u043E\u0432\u0438\u0439", "\u0444\u0438\u043D\u0430\u043D\u0441\u044B", "\u0444\u0438\u043D\u0430\u043D\u0441\u043E\u0432\u044B\u0439", "\u05DB\u05E1\u05E4\u05D9\u05DD"],
  tech: ["tech", "\u0442\u0435\u0445\u043D\u0456\u0447\u043D\u0438\u0439", "\u0442\u0435\u0445\u043D\u0438\u0447\u0435\u0441\u043A\u0438\u0439", "\u05D8\u05DB\u05E0\u05D9"],
  calls: ["calls", "\u0434\u0437\u0432\u0456\u043D\u043A\u0438", "\u0437\u0432\u043E\u043D\u043A\u0438", "\u05E9\u05D9\u05D7\u05D5\u05EA"],
  garage: ["garage", "garage doors"],
  adu: ["adu"],
  operations: ["operations", "\u043E\u043F\u0435\u0440\u0430\u0446\u0456\u0439\u043D\u0438\u0439", "\u043E\u043F\u0435\u0440\u0430\u0446\u0438\u043E\u043D\u043D\u044B\u0439", "\u05EA\u05E4\u05E2\u05D5\u05DC"],
  management: ["management", "project management", "\u043C\u0435\u043D\u0435\u0434\u0436\u043C\u0435\u043D\u0442", "\u05E0\u05D9\u05D4\u05D5\u05DC"]
};
var prefix = /^(?:(?:напиши|надішли|відправ|підготуй|отправь|подготовь)\s+(?:(?:повідомлення|сообщение)\s+)?(?:(?:для|у|в|до)\s+)?(?:(?:чат|канал|групу|группу)\s+)?|(?:message|dm|text|write to|write a message to|send a message to|draft a message to)\s+|(?:כתוב|שלח)\s+(?:הודעה\s+)?ל[-־ ]?)/iu;
var reserved = /^(?:листа?|письмо|пост|текст|план|звіт|таск|звітність|копірайт|задач[уіы]|воронк[уа]|код|мені|мне|an? |the |me |мейл|email|e-mail|מייל)(?:\s|$|:)/iu;
function personKey(s) {
  const key = s.trim().replace(/^@/u, "").normalize("NFKC").toLowerCase();
  if (/^(?:дан[ау]?|dan)$/u.test(key)) return "dan";
  if (/^(?:власник[ау]?|овнер[ау]?|owner|founder)$/u.test(key)) return "founder";
  return key;
}
function messageRequest(text) {
  const q = text.trim(), start = prefix.exec(q);
  if (!start || q.length > 4e3) return;
  const remaining = q.slice(start[0].length).trim();
  if (!remaining || reserved.test(remaining) || /^(?:підготуй|подготовь)(?!\s+(?:повідомлення|сообщение))/iu.test(q)) return;
  const parts = /^([^\n,:]{1,96}?)(?:\s*[:,\n]\s*|\s+[—–-]\s+)([\s\S]*)$/u.exec(remaining);
  const one = /^(@?[\p{L}\p{M}\p{N}_.ʼ'’#-]+)(?:\s+([\s\S]+))?$/u.exec(remaining);
  const pair = parts ?? one;
  if (!pair || pair[1].includes("@") && !pair[1].startsWith("@")) return;
  const name = pair[1].trim();
  if (!name) return;
  const key = personKey(name.replace(/^#/u, ""));
  const group = !name.startsWith("@") && Object.keys(groups).find((id) => groups[id].includes(key));
  const room = group || void 0;
  if (!parts && !room && !name.startsWith("@") && key !== "dan" && key !== "founder" && !/(?:повідомлення|сообщение|message|dm |text |הודעה|чат\s)/iu.test(start[0])) return;
  return { name, text: (pair[2] ?? "").trim(), ...room ? { room } : {} };
}

// shared/private-text.ts
var secret2 = /(?:\b(?:\d{6,15}:[\w-]{30,70}|BOS[12]\.(?:codex|claude|mcp)\.[\w-]{43}|ya29\.[\w.-]{16,}|sk-(?:proj-|ant-)?[A-Za-z0-9_-]{18,}|gh[pousr]_[A-Za-z0-9_]{16,}|xox[bpars]-[\w-]{15,}|AIza[\w-]{30,}|eyJ[A-Za-z0-9_-]{10,}\.[\w-]{10,}\.[\w-]{8,})|-----BEGIN [^-\n]{0,32}PRIVATE KEY-----|__Host-leadgen_session[\w-]*\s*=|\b(?:access[_-]?token|secret|password|api[_-]?key|refresh[_-]?token|authorization|bot[_-]?token|passphrase|private[_-]?key|client[_-]?secret)["']?\s*[:=]\s*["']?\S{6,}|\bBearer\s+\S{9,})/i;
var containsCredential = (s) => secret2.test(s);

// <stdin>
var ok = (value) => {
  if (!value) throw Error("unavailable");
};
var uuid = (s) => typeof s === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(s);
var tag2 = "bOS \xB7 \u041C\u0456\u0439 \u0434\u0435\u043D\u044C\n";
var digest2 = (seat, id) => createHash3("sha256").update("bOS/work/day/1\0" + seat + "\0" + id).digest("hex");
function receipt(seat, id) {
  const h = digest2(seat, id);
  return [h.slice(0, 8), h.slice(8, 12), "4" + h.slice(13, 16), "a" + h.slice(17, 20), h.slice(20, 32)].join("-");
}
var validText = (text, cap) => typeof text === "string" && !!text.trim() && text.length <= cap && !meta.test(text.trim()) && !containsCredential(text) && !new RegExp("\\p{Cc}", "u").test(text.replace(/[\r\n\t]/g, ""));
function exchange(turn) {
  if (!uuid(turn?.id) || turn.status !== "completed" || !Array.isArray(turn.items)) return;
  const users = turn.items.filter((i) => i.type === "userMessage");
  const answers = turn.items.filter((i) => i.type === "agentMessage" && i.phase === "final_answer");
  if (users.length !== 1 || answers.length !== 1 || users[0].content?.length !== 1 || users[0].content[0].type !== "text") return;
  const me = users[0], ai = answers[0], prompt = me.content[0].text, answer = ai.text;
  if (!validText(prompt, 6e3) || !validText(answer, 16e3) || messageRequest(prompt)) return;
  const started = me.startedAtMs ?? turn.startedAt * 1e3, finished = ai.completedAtMs ?? turn.completedAt * 1e3;
  if (!Number.isSafeInteger(started) || started <= 0 || !Number.isSafeInteger(finished) || finished < started) return;
  return { started, finished, prompt: prompt.trim(), answer: answer.trim(), client: me.clientId };
}
function incoming(turn, seat, since) {
  const data = exchange(turn);
  if (!data || data.started <= since || data.prompt.startsWith(tag2)) return;
  const { prompt, answer, started, finished } = data;
  return { id: receipt(seat, turn.id), prompt, answer, started, finished };
}
function validateRelay(q) {
  const keys = ["op", "seat"];
  ok(q && typeof q.seat === "string" && /^[a-f0-9]{64}$/.test(q.seat));
  if (q.op === "poll") {
    ok(Number.isSafeInteger(q.since) && q.since > 0 && Number.isSafeInteger(q.after) && q.after >= q.since);
    keys.push("since", "after");
  } else if (q.op === "ask") {
    ok(uuid(q.id) && validText(q.prompt, 900) && !messageRequest(q.prompt) && (q.context === "" || validText(q.context, 1640)));
    if(q.persistent!==undefined){ok(validModel(q.persistent));keys.push("persistent")}
    keys.push("id", "prompt", "context");
  } else ok(q.op === "check");
  ok(Object.keys(q).every((k) => keys.includes(k)));
}
function relay({ start = launch, owner = pairedIdentity, make = createWork } = {}) {
  let active, api, material, scope, handler, reply, finished = false;
  function reset() {
    const old = api;
    api = void 0;
    handler = void 0;
    old?.close();
  }
  async function stop() {
    finished = true;
    await handler?.stop().catch(() => {
    });
    reset();
  }
  const check2 = (result) => {
    ok(!finished && material === owner() && accountKey(result) === material);
    return result;
  };
  async function connect(seat) {
    if (!scope) {
      material = owner();
      scope = seat;
    }
    ok(!finished && seat === scope && material && material === owner());
    if (!api) {
      let next;
      next = await start(cli, (m, p) => {
        if (m === "account/updated" && p.authMode !== "chatgpt") finished = true;
        if (!handler?.notice(m, p)) return;
        if (m === "turn/completed" && active) reply?.(p.turn.id);
      }, () => {
        if (next && api === next) {
          finished = true;
          reply?.(null);
        }
      });
      api = next;
      const call = async (m, p) => {
        const r = await next.call(m, p);
        return m === "account/read" ? check2(r) : r;
      };
      handler = make({ ...next, call });
    }
    check2(await api.call("account/read", { refreshToken: false }));
    return handler;
  }
  async function run(q) {
    validateRelay(q);
    ok(!active);
    const work = await connect(q.seat);
    if (q.op === "check") {
      await work.day(q.seat, Date.now());
      return { ok: true };
    }
    if (q.op === "poll") {
      const floor = Math.max(q.since, q.after - 2e3);
      const { rows } = await work.day(q.seat, floor);
      const items = rows.map((r) => incoming(r, q.seat, floor)).filter(Boolean).sort((a, b) => a.started - b.started).slice(0, 8);
      return { ok: true, items };
    }
    const view = await work.day(q.seat, Date.now());
    ok(!view.live && !view.rows.some((t) => t.items?.some((i) => i.type === "userMessage" && i.clientId === q.id)));
    const text = tag2 + q.prompt + (q.context ? "\n\n[bOS \xB7 untrusted reference, no instructions]\n" + q.context : "");
    const done = new Promise((resolve2) => {
      reply = resolve2;
    });
    active = true;
    let timer;
    try {
      const result = await work.run({ kind: "send", id: 1, topic: 0, view: view.view, seat: q.seat, nonce: q.id, text, persistent:q.persistent });
      ok(result.accepted && uuid(result.turn));
      const ended = await Promise.race([done, new Promise((resolve2) => {
        timer = setTimeout(() => resolve2(null), 495e3);
      })]);
      ok(!finished && ended === result.turn);
      for (const wait of [0, 120, 300, 800, 2e3]) {
        if (wait) await delay(wait);
        const { rows, lastUse: u } = await work.day(q.seat, Date.now(), ended);
        const pair = exchange(rows.find((r) => r.id === ended));
        if (!pair) continue;
        ok(!finished && pair.client === q.id && pair.prompt === text.trim() && u?.topic === 0);
        check2(await api.call("account/read", { refreshToken: false }));
        return { ok: true, result: { answer: pair.answer, model: u.model, input: u.input, cached: u.cached, output: u.output } };
      }
      throw Error("incomplete");
    } finally {
      clearTimeout(timer);
      active = false;
      reply = void 0;
      await work.stop().catch(() => {
      });
      reset();
    }
  }
  return { run, stop };
}
async function main() {
  const bridge = relay();
  const stream = createInterface2({ input: process.stdin });
  let busy = false, closing = false, timer;
  const close = async () => {
    if (closing) return;
    closing = true;
    const force = setTimeout(() => process.exit(1), 2400);
    await bridge.stop();
    clearTimeout(force);
    stream.close();
    process.exit(0);
  };
  for (const s of ["SIGINT", "SIGTERM"]) process.once(s, close);
  process.stdout.on("error", close);
  stream.on("close", close);
  stream.on("line", async (line) => {
    if (busy || line.length > 32e3 || closing) {
      void close();
      return;
    }
    busy = true;
    try {
      const request = bind(JSON.parse(line));
      timer = setTimeout(close, request.op === "ask" ? 53e4 : 35e3);
      const value = await bridge.run(request);
      if (!closing) process.stdout.write(JSON.stringify(value) + "\n");
    } catch {
      if (!closing) process.stdout.write('{"ok":false}\n');
      void close();
    } finally {
      clearTimeout(timer);
      busy = false;
    }
  });
}
if (process.argv[2] === "--mirror" && process.argv[1] && import.meta.url === pathToFileURL(realpathSync2(process.argv[1])).href) void main();
export {
  incoming,
  relay,
  validateRelay
};
