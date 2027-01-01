# bOS 10.4.0 · Extend the web office

Для розробки створіть власний форк вихідного коду. Працюйте з порожнім тестовим офісом. Готовий підписаний каталог встановлення залишайте без змін. Доступ до вебофісу для персоналу та середовище розробника налаштовують окремо.

## Choose a boundary

- **Operating the office.** A browser user can open a personal thread, search, explore a dashboard and act through a permitted app. The web server checks the signed-in user for every request. On a company server, an optional model on loopback answers selected questions. It gets no shell, arbitrary URL or execution tools.
- **Connecting a client.** The server archive contains `agents/`, or download an individual ZIP under Connectors. A client starts an MCP stdio adapter as a separate user process. Review its target and pair with a separate personal grant. A successful discovery test only means the tools are available. Confirm the scope in bOS, exercise it with a synthetic record, revoke and check denial. Do not copy a deployment identity into a developer profile.
- **Changing the product.** Clone the clean template or the approved private source into a separate worktree. Give the coding agent the source directory and the synthetic fixture. Keep keys, database files, production configuration, browser sessions and staff conversations outside it. Read `AGENTS.md` before editing. Set a small acceptance case for the intended role. Test it with another role which should not have access.
- **Publishing.** A release is a reviewed artefact. Keep the existing web office and previous signing fingerprint available for rollback. Migrate only after an administrator has tested recovery using the planned server version. Do not commit generated keys, published tenant settings or QA traces to the template.

## Rebuild on an offline company network

The optional source rebuild uses the public web and server code. The running company installation and any model service stay separate. Developers need Git, Node.js 24.24.0, npm 11 and OpenSSL. The company web URL alone is enough for ordinary staff.

On the connected build machine, open a reviewed source checkout and choose a new directory outside the repository. This command downloads the npm archives named in the two lockfiles and checks their SHA-512 digests. It covers macOS and Linux on arm64 and x64. No npm profile, cookies, previous installs or developer settings travel with the archives.

```bash
node tools/develop.mjs prepare ../bOS-deps
```

Take this directory and the matching verified bOS source bundle into your company build environment. Keep the dependency archives internal and retain each dependency’s license. Verify the source bundle checksum against the release record before cloning. For development keep changes in a branch of the company repository.

```bash
set -eu
umask 077
git clone bOS-10.4.0.bundle bOS-dev
cd bOS-dev
git switch -c company/first-change
node tools/develop.mjs check ../bOS-deps
node tools/develop.mjs install ../bOS-deps
node tools/develop.mjs test
node engine/pack.mjs --built --offline-deps ../bOS-deps
```

The check compares the exact source lockfiles and every actual byte of each dependency. A mismatch stops the install. Install refuses existing dependency directories. It stages both projects before attaching their dependencies. npm runs offline, with a temporary profile, relative archive paths and lifecycle scripts disabled. The original source lockfiles stay unchanged. Repeat the test command after editing. Run the pack command only with the just-tested build. The new company gets its own signing fingerprint in `engine/node_modules/release/release-key.sha256`. Keep that fingerprint separately and clear changes through the company's review.

A successful command ends with JSON including `ok` and exits with code zero. Stop on any nonzero exit. The test command runs type checking, builds the office and uses temporary test identities to check workflows and recovery. With local Chrome and the matching Playwright WebKit runtime already installed, run `node tools/develop.mjs test both` to include dashboard, connector, search and 3D interaction checks. Use `chromium` or `webkit` to select one. The developer archive excludes vendor agent programs, models, browsers and public website hosting tools. Obtain these separately if needed.

## Onboard employees without giving them a developer account

Send an employee the company's personal invitation through its approved channel. They only need a web browser. For practice you can share [First day](https://b10s.click/cloud/first-day/) before the invitation. It contains four synthetic roles, a short interactive exercise, and a text alternative for machines without WebGL.

For an offline rehearsal, build a **single HTML file** in a clean source checkout after installing the locked development dependencies. The optional second argument is the approved HTTPS origin of the company. Use a domain, with a port if needed. Keep links containing personal invitations or keys out of a shared training file. Omit the origin for the neutral edition.

```sh
node site/cloud/first-day/build.mjs ../First-Day.html
node site/cloud/first-day/build.mjs ../Team-First-Day.html https://office.example.org
node site/cloud/first-day/lesson.e2e.mjs
node site/cloud/manual/book.e2e.mjs
```

Open the file in a browser. The trainer runs without a server and makes no network requests. The optional workspace link appears only after someone completes an exercise. It opens the regular web entry for that office. Each person still needs their own valid login. Compare the printed SHA-256 with the delivery copy. The builder refuses to replace a file. Do not put an internal company edition in a public release. The rehearsal requires no account and stores neither scores nor credentials.

## Rehearse a change

Use the repository root with Node.js 24.24.0, npm and OpenSSL. Run from a non-privileged account. Obtain development dependencies and the matching Playwright browsers on the build machine. Keep installed company servers independent of this toolchain.

```bash
set -euo pipefail
umask 077
for folder in app engine
do
  (cd "$folder" && npm ci --ignore-scripts --no-fund --no-audit)
done
npm --prefix app run typecheck
node engine/build.mjs
node --test --test-concurrency=2 engine/test/{first-run,local-desk,launcher,discovery,stage-events,thread-drafts}.test.mjs engine/test/cli.e2e.mjs
(cd app && node node_modules/playwright-core/cli.js install chromium webkit)
for browser in chromium webkit
do
  BOS_BROWSER="$browser" node --test --test-concurrency=1 engine/test/desktop-{first-run,path,search,mcp,agent,map,stage,apps}.e2e.mjs
done
node engine/pack.mjs --built
```

The desktop suite uses generated identities and temporary databases. The registry fixture models the browser API when the browser lacks WebMCP. Test the actual host too before promising that a given assistant can see browser tools. To exercise a clean install in an isolated account, first check that localhost port 8864 is unused. Then run `node --test engine/test/clean-office.e2e.mjs` with `BOS_TEST_DISTRIBUTION` pointing to the extracted server folder and `BOS_TEST_PIN` set to the independent fingerprint. The live-model portion requires a deliberately configured loopback test model. Do not run this fixture against an existing office.

### Project beside an existing conversation

With the signed-in desktop thread already in view, request `bos_show_dashboard` with `{"board":"plan","lens":"above","beside":true}` through an available browser tool registry. Wait for the acknowledgement. It checks the permission, active seat, real dock, channel and selected angle, and returns display state only. It never submits, reads or replaces the composer. If the view is too narrow or another action is open, explain that the view needs space. Keep the existing thread intact. Only the person can insert a point into their draft. For an explicit data request use a separately granted read tool.

### Point to an app, leave activation to the operator

In a WebMCP-enabled browser call `bos_web_catalog` first. Use a matching area and id from that result in `bos_show_room_apps`, for example `{"area":"plan","app":"calendar","lens":"orbit"}`. Keep the tool's room-only invocation compatible. Never use a URL, a display name or an owner-only id for another seat. Expect a shelf receipt only after the pilot reaches the target. An accessible compact view returns `mode: "list"`. Neither receipt implies a launch or a business action. The employee equivalents are `/apps calendar` and **Ctrl+Enter** on a selected application in search.

The release command builds both server and browser. For a UI-only iteration run `node engine/build.mjs web`. A clean checkout also builds the server inputs required by the notices. After a server or dependency change run the full build again. Keep UI utility classes in `app/`. Test fixtures, workspace guides and temporary experiments outside that directory do not contribute styles.

### Work through a checklist

- Keep the signed-in catalog derived from `destinations` and `productCatalog`. The public `workflowCatalog` is a list of translated examples. For any user action, resolve `productFlows` against their visible app IDs and require the planner. Keep the sequence for a published ID stable across languages and updates. New ordering requires a new ID so the old checklist will still open the right app.
- A WebMCP-capable browser may list `bos_web_catalog.workflows` and preview an offered ID through `bos_open_panel` with `{"panel":"apps","workflow":"daily"}`. The paired stdio MCP server is a separate, limited surface. It cannot run planners on the user's behalf. An open preview is never proof a step was performed.
- On a disposable office, start a checklist, toggle a step, reload a second session, retry the same request and verify one receipt. Confirm the UI handles stale revisions and an incomplete task stays open. Use `engine/test/product-flows.test.mjs`, `engine/test/desktop-flows.e2e.mjs`, `engine/test/desktop-mcp.e2e.mjs` and `engine/test/product-readiness.test.mjs`. The installation report checks structural contracts without reading business records. Do not treat it as provider authentication.

## Where to make changes

| Change | Entry points | Acceptance case |
| --- | --- | --- |
| App, area or shortcut | `app/components/team/space/desk/directory.ts`, `orbit/StationApps.tsx`, `orbit/ModuleDeck.tsx` under the same space | Open from search, 3D and keyboard. Return to the same draft. Check denied links against the server. |
| Dashboard | `orbit/board-data.ts`, `desk/Boards.tsx`, `desk/Details.tsx`, `engine/edge/priorities.mjs` | Compare counts, channel scope, filters, empty sets and detail routes for each role. |
| Contextual search | `app/lib/discovery.ts`, `desk/indices.ts`, `desk/results.ts`, `desk/search-data.ts` | Respect active room, user and visible channels. Discard stale fetches and preserve Unicode. Keep typed searches out of shared activity. |
| Live feedback | `app/lib/scene-actions.ts`, `orbit/bench-events.ts`, `orbit/workbench.ts`, `app/lib/workspace-sync.ts` | Display acknowledgement only after the actual operation. Replay never repeats the operation. Check reduced motion and keyboard use. |
| Agent adapter | `engine/agents/run.mjs`, `macOS/frontier-mcp.mjs`, `engine/pack-agents.mjs`, `engine/runtime/agent-kits.mjs` | Run stdio initialize and tools/list. Probe the official CLI in an isolated profile. Pair a synthetic account, verify a read and verify refusal after revocation. |
| Browser tools | `app/lib/work-tools.mjs`, `app/components/team/space/use-cloud-tools.ts` | Register tools once, filter the catalogue and refuse unknown or disallowed IDs. Test cleanup on sign-out. |
| Local host and private replies | `engine/runtime/local-desk.mjs`, `desk-queue.mjs`, `local-model.mjs`, `engine/src/desk.mjs` | Verify explicit context selection, owner and thread boundaries, cancel and retry, scoped updates and restored access. |
| Offline operator guide | `engine/first-run/`, `engine/agents/model-address.mjs`, `engine/runtime/portable.mjs` | Generate both START.html files, verify CSP and network isolation, test separate creation, restart and diagnostics on one data folder. |
| Delivery | `engine/build.mjs`, `engine/pack.mjs`, `tools/public.mjs` | Check `server.sha256`, `agents.sha256` and every signed archive. Distribute the verified fingerprint through an independent channel. |

For a new client, use a unique lowercase identifier. Register the label and scope on both client and server. Add it to the allowed packaging lists, setup view and role tests. Keep the command and arguments separate. The executable is the operator's installed official CLI. The target must be an approved exact HTTPS origin. Never execute commands from chat content. Keep `bos-office` focused on working inside a tenant. Development belongs to a source fork.

## Installing optional applications and service connectors

An office can contain only the base screens. Always query the current user's authorized catalog. Skip unavailable workflow steps and refresh active sessions after a change. Keep agent grants, data access, invitation rights, connector consent and package selection separate. Do not use a disabled page as a reason to grant a role, create a second office or retry a write.

- Keep native IDs, translations, host requirements and paired service definitions in `app/lib/package-catalog.ts`. Preserve existing IDs. Each optional ID needs one entry in the installer's library. Add gates for application-specific APIs, reports, active MCP sessions, search, 3D and deep links. Shared forms, identity, revocation and scheduled deliveries have their own lifecycles.
- Accept `bos.pack/1` with exactly the keys format, modules, apps and connectors. Validate in the browser, CLI and server. Export the resolved list for exact copies. Package files contain identifiers only. Never accept executable code, company data, a key or a URL from a selection file. The signed release provides the implementation.
- Providers require explicit owner action in the office, after setup. Register a fixed read, field allow-list and minimal receipt in `engine/runtime/market/services.mjs`. Check the provider's latest API documentation. Add both language labels and sample responses to tests. Send requests only via the bounded HTTPS transport. Never expose a credential to apps, observers, logs or the site installer.
- Extend `engine/test/market-*.mjs`, `engine/test/market.e2e.mjs`, `site/install/test/packages.e2e.mjs` and `site/cloud/collection.test.mjs`. Test with simulated services, two live sessions, a new installation, an existing office and a restore. Run `node tools/develop.mjs test both` in the prepared build environment.
- For upgrades from 10.3.0, set `BOS_TEST_PREVIOUS_DISTRIBUTION` to that read-only server folder and `BOS_TEST_PREVIOUS_PIN` to its trusted public key fingerprint. Run `node --test engine/test/market-upgrade.mjs` after building. The test verifies the old signature before loading it and checks the same synthetic office across both versions.
- Read the [owner guide](../engine/instructions/packages.md) for private service routes and CLI examples. Server provisioning accepts `--packages` for first setup only. Use `node launch.mjs packages FILE.bos.json` for a dry run. Existing offices require the owner's authenticated review, current revision and confirmation.

## 3D projections

The setup list and the four selectable adapters in the 3D view share the same personal control snapshot through `desk/AgentAccess.tsx`. Adding a visible adapter requires a tested launcher, an assigned protocol name and a reviewed capability set. Agent geometry receives only a client index, selection, palette, aggregate active states and a short-lived cue. Keep identifiers, time stamps and labels in the accessible view. Profile awards use `/api/team/assistant?operation=mastery`, the office work ledger and the same versioned journey mutation as the classic screen.

Use `engine/test/desktop-agent.e2e.mjs` to test synthetic pairing, read, activity and revocation. Test both 3D hit regions and labels after every camera move. Changing selection must have no effect on access, work or reward records.

Task transitions and agent connections share `orbit/turntable.ts` with a single stage and a single picking surface. For tasks, the React dialog owns the planner revision, per-step drafts and explicit confirmation. The renderer gets only shape and selection data plus the pilot appearance. Use `engine/test/desktop-path.e2e.mjs` to check physical objects at three angles, keyboard access, reduced motion, narrow fallback, context loss, a held server receipt and two tasks with identical titles. Always re-measure the screen origin for picking after the dialog changes height.

## CLI references

The isolated-profile checks used Codex 0.180.0-alpha.5.1, OpenClaw 2026.12.22, Hermes Agent 0.19.0 and Qwen Code 0.33.1. Recheck the clients after each major update. A client may require separate model setup, consent and an account.

- [Codex MCP](https://developers.openai.com/codex/mcp/) and [skills](https://developers.openai.com/codex/skills/).
- [OpenClaw MCP](https://docs.openclaw.ai/tools/mcp), [registry](https://docs.openclaw.ai/cli/mcp/registry) and [skills](https://docs.openclaw.ai/tools/skills).
- [Hermes CLI](https://github.com/NousResearch/hermes-agent/blob/main/apps/docs/content/en/reference/cli-commands.md), [MCP](https://github.com/NousResearch/hermes-agent/blob/main/skills/autonomous-ai-agents/hermes-agent/references/native-mcp.md) and [skills](https://hermes-agent.nousresearch.com/docs/user-guide/features/skills/).
- [Qwen Code MCP](https://qwenlm.github.io/qwen-code-docs/en/developers/tools/mcp-server/) and [skills](https://qwenlm.github.io/qwen-code-docs/en/users/features/skills/).
- [WebMCP browser API changes](https://developer.chrome.com/docs/ai/webmcp/updates).

## Small local model rehearsal

The self-hosted web thread can use a server-side loopback model. An employee needs a browser and an office seat. The optional CLI path runs independently on a trusted operator machine. Install OpenClaw, Hermes Agent or Qwen Code and a tool-capable streaming model, then use an isolated OS account and a release ZIP from the office. Use the actual model ID and its HTTP loopback port. Replace the `qwencode` directory with `openclaw` or `hermes` for the other clients.

```sh
node qwencode/verify.mjs --pin "$BOS_RELEASE_PIN"
node qwencode/start.mjs local-check connection.json office-model 8081
node qwencode/start.mjs local connection.json office-model 8081
```

The check validates the profile and MCP discovery. The interactive command selects an OpenAI-compatible endpoint at 127.0.0.1. Clients that require an SDK key receive an inert placeholder. Use an isolated loopback service without a credential. For protected model services use the office server's key file option. Apply an operating system network policy and disk encryption. Client configuration does not provide process isolation.

OpenClaw uses the embedded runtime with a local provider, direct MCP tools and an explicit allowlist. Hermes Agent reads a custom model endpoint and the `bos` toolset. Qwen Code uses the OpenAI transport with the permitted server list. The three dedicated profiles all start the same read-only two-tool adapter. The MCP server rejects other tool names before it contacts the office.

Verify that the model sees just `bos_pair` and `bos_my_day` in the small profile. A person confirms a short task grant in the web office. Keep that process open. Compare the time under **This session** in **MCP** with the private thread. The 30-day history includes earlier grants from the same client. A restarted adapter needs a fresh grant. Revoke and check that another read is denied. A model reply alone cannot prove a call. The regular profile still exposes the full set of eight MCP tools under independent, human-approved scopes.

See [Qwen model settings](https://qwenlm.github.io/qwen-code-docs/en/users/configuration/model-providers/), [tool settings](https://qwenlm.github.io/qwen-code-docs/en/users/configuration/settings/) and [privacy options](https://qwenlm.github.io/qwen-code-docs/en/users/support/tos-privacy/). Revalidate all three against the installed CLI after upgrades. The company supplies the inference service, models and native clients separately.

## Enterprise profile and the Core team

- Work in a synthetic office. The browser and the server import the same pure rules from `app/lib/identity`, `app/lib/enterprise` and `app/lib/agents`. Runtime entry points are `engine/runtime/identity/gateway.mjs`, `engine/runtime/erp/api.mjs` and `engine/runtime/agents/api.mjs`. Rebuild before testing server-side policy. Tests import the built files.
- Keep provider endpoints and credentials server-side. Do not copy prompts into receipts or telemetry. Keep observations scoped to the authenticated person and the current policy. Verify permissions both before a model call and again before committing its result. For fixtures use a synthetic transport. Do not invoke a real billable API from tests.
- Run `node engine/build.mjs`, then `node --test engine/test/enterprise/*.test.mjs`. The two-browser suite in `node tools/develop.mjs test both` includes the access matrix, agents, the 3D desk, ERP and cross-session handoff.
- For a cluster rehearsal, use only a disposable Linux K3s VM that can reach its own ClusterIPs. Begin in a separately verified server directory, with a matching Node.js, OpenSSL, kubectl, a scratch kubeconfig, a local StorageClass and the images loaded. Set `BOS_RELEASE_PIN`, `BOS_LAB_CONTEXT`, `BOS_LAB_IMAGE` (registry digest) and `BOS_LAB_DISPOSABLE=yes`. Then run `bash /path/to/source/engine/test/enterprise/cluster-lab.sh`. The lab creates two new randomly named namespaces, simulates duplicate requests and outages, rotates certificates, scales workers and verifies an encrypted restore. It deliberately pauses and restarts its own pods. It uses no real account or model key. It leaves the lab namespaces and encrypted artifacts in the VM so you can inspect them. Discard that VM when finished.
- In an isolated air-gapped CI lab, `BOS_LAB_INTERRUPT=yes` additionally expects a lab-only kubectl wrapper that rejects exactly one office workload apply and removes the marker `$QA_FOLDER/qa-once`. The operator must resume from the sealed pending profile. Leave this flag unset with stock kubectl.

## Перевірка Core на локальному обчислювачі

Після збірки вкажіть каталог із перевіреними файлами моделі та її рушія з комплекту інсталяції. Цей окремий тест запускає локальну модель, створює тимчасовий офіс і двох тестових працівників, звіряє зміну лічильника 1 → 2 та перевіряє відповідь. API-ключі й платні ресурси не потрібні.

```sh
BOS_CORE_FIXTURE="/path/to/bOS-X/Company/AI" node --test engine/test/enterprise/core-local.mjs
BOS_CORE_FIXTURE="/path/to/Models" BOS_CORE_SIZE=9b node --test engine/test/enterprise/core-local.mjs
```

BOS_CORE_FIXTURE має вказувати на каталог конкретного комплекту. У каталозі 4B і каталозі додаткових моделей різний склад файлів. Для автоматичного тесту відповіді Vast.ai та зовнішніх сервісів використовуйте стандартну синтетичну перевірку `node --test engine/test/enterprise/{agents,provider}.test.mjs`.

## Ізольований перегляд після збірки

На Mac з Apple Silicon та Google Chrome можна підготувати вправу на двох тестових облікових записах. Спершу звірте відбиток сервера з незалежною копією від власника релізу. Укажіть у `DELIVERY` теку, що містить `bOS-X/Company`, а в `OFFLINE_DEPS` підготовлений набір npm. Два порожні каталоги для знімків `OUT` і `OUT2` мають бути поза комплектом.

```bash
BOS_RELEASE_PIN="$INDEPENDENT_FINGERPRINT" node tools/owner-kit/preview/generate.mjs "$DELIVERY" "$OFFLINE_DEPS"
bash "$DELIVERY/Preview/Try bOS.command" --check
BOS_EVIDENCE="$OUT" bash "$DELIVERY/Preview/Try bOS.command" --review --counters
BOS_EVIDENCE="$OUT2" bash "$DELIVERY/Preview/Try bOS.command" --review --on-device
```

Перший сценарій потребує лише лічильників. Для другого потрібен комплект із Qwen 4B і щонайменше 16 ГіБ оперативної пам’яті. Перегляд використовує окрему тимчасову базу й ізольовані профілі. Він звіряє Playwright Core з контрольним числом SHA-512 у lock-файлі. Файли перегляду мають власний маніфест поза підписаним пакетом компанії. Для ручної перевірки відкрийте `Preview/Try bOS.command`.
