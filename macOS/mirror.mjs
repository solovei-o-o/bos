// <stdin>
import { createInterface } from "node:readline";
import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

import {cli,requireValue as ok,accountKey,containsCredential,messageRequest,validId as uuid,validSeat,digest} from './core-session.mjs'
var fixed;
function pairedIdentity() {
  return fixed;
}
function bind(input) {
  ok(Object.keys(input).length === 2 && validSeat(input.pin) && (!fixed || fixed === input.pin) && input.request);
  fixed = input.pin;
  return input.request;
}

// The console and mirror must pin exactly the same profile and Work topics.
import {stopSession} from './codex-transport.mjs'
import { launch, createWork, meta, validModel } from './work-chat.mjs';

var tag2 = "bOS \xB7 \u041C\u0456\u0439 \u0434\u0435\u043D\u044C\n";
function receipt(seat, id) {
  const h = digest("bOS/work/day/1\0" + seat + "\0" + id);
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
  ok(q && validSeat(q.seat));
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
  let controller = new AbortController(), closing;
  function reset() {
    if (closing) return closing;
    const old = api, work = handler;
    api = handler = void 0;
    return closing = stopSession(controller, work?.stop, old).finally(() => {
      if (!finished) controller = new AbortController();
      closing = void 0;
    });
  }
  async function stop() {
    finished = true;
    reply?.(null);
    await reset();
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
      }, controller.signal);
      if (finished) {
        await next.close();
        throw Error("closed");
      }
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
      await reset();
    }
  }
  return { run, stop };
}
async function main() {
  const bridge = relay();
  const stream = createInterface({ input: process.stdin });
  let busy = false, closing = false, timer;
  const close = async () => {
    if (closing) return;
    closing = true;
    clearTimeout(timer);
    stream.close();
    await bridge.stop();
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
if (process.argv[2] === "--mirror" && process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) void main();
export {
  incoming,
  relay,
  validateRelay
};
