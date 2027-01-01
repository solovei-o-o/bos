# bOS X installer

The [owner guide](../../engine/instructions/x.md) covers the public wizard, private onboarding, offline files and recovery. This directory contains the separate launch route. It has no production database, mailbox, finance integrations, office login or cloud rental credentials.

The default path uses one BitLaunch VPS for the web office, identity and database. On that VPS the owner enters their Vast.ai key to quote GPU compute for Qwen3.6 35B A3B, fills in the company and owner details, then confirms billing for that GPU separately. Only approved prompts and selected context reach the rented machine. The other options live under alternative installation methods.

## Select features before ordering

The [catalog](https://b10s.click/install/x/#apps/en) works without an order or keys. Each module, app, workflow or connector selection can be saved as a `.bos.json` file. A shared review link contains public identifiers only. The wizard carries the selected IDs to the private activation screen. The owner reviews the selection before creating the office or importing files on an existing server. External services require their own account and a separate, read-only connection in the office. See [package management](../../engine/instructions/packages.md) for private networks and recovery.

## Compare the two bills before ordering

Open the [auto-pause estimator](https://b10s.click/install/x/#cost/en) before entering a key. Other views include [hours from a bill](https://b10s.click/install/x/#cost/en/work), [always on](https://b10s.click/install/x/#cost/en/month) and [two-hour testing](https://b10s.click/install/x/#cost/en/trial). A [four-week estimate](https://b10s.click/install/x/#cost/en/auto/28) can fit shorter offers. Replace `en` with `uk`, `he` or `ru` to change the language. The fragment only selects the locale, mode and horizon. Workload settings stay in page memory. Adjusting the calculator cannot configure a paid machine. Select the same timeout in the private setup step.

### Estimate a shared GPU

A session starts with the team's first approved request and runs through the final reply before a stop. Count parallel requests and pauses shorter than the timeout within that session. If the timeout changes, reconsider the session count. There is one shared timer. Use your own workload or enter billed hours when available.

The default example uses 22 active days in 30 (20 in 28). Each day has 12 sessions of 5 minutes, 1 paid minute to start the model per session and a 5-minute wait before each stop. The estimate adds 10 paid minutes once for initial model setup. This gives 2,914 GPU minutes and 40,286 paused minutes in 30 days. These assumptions are editable and are not measurements of any customer or a guaranteed model speed. Exclude unbilled host scheduling or image loading. If no sessions start, no model download or GPU compute is budgeted. Cap each day at 24 hours, alert on overlap and never move excess time onto idle days.

Compare the displayed estimate to the identical machine, bandwidth and VPS term running continuously. The comparison uses the full precision of the public rates. With an unknown paused storage price, show the running disk rate as a proxy and separately show the effect of doubling it. That sensitivity check is not a provider quote or an upper bound. Override the proxy in the cost settings when the provider gives a rate.

- BitLaunch publishes the [calendar-month cap](https://help.bitlaunch.io/en/articles/4847135-how-does-billing-work). A dated 2-vCPU, 4 GB reference quote is shown until the owner checks the [account catalogue](https://developers.bitlaunch.io/reference/view-host-create-options). Refresh the public reference and its date together in `prices.mjs` after reviewing the provider tariff. For a rolling 30 days the calculator allocates 720 hourly slots across UTC months and applies the cap to each. Choose the single-month option to compare against one 30-day calendar month.
- The anonymous `GET market.json` requests only a fixed [Vast.ai on-demand search](https://docs.vast.ai/api-reference/search/search-offers). It forwards no visitor headers, keys or query parameters. The edge caches only the normalized public rates for up to 120 seconds. Unavailability shows dated examples. Zero suitable offers is a separate state. The signed VPS checks the real offer and account again. The estimate cannot reserve anything.
- Qwen3.6 35B uses one GPU with at least 32 GB VRAM and a 60 GB allocation. The search mirrors the signed installer’s first eight eligible results. The rest of the same search (up to 32 entries in all) is a separate market comparison. A market-only budget is labelled as such and cannot be selected in the signed wizard unless it later appears in the first eight. The estimate excludes mining and known nonstandard VRAM variants, collapses duplicate rates per region and requires the whole period to fit. The lowest total wins, including network costs. A host reliability rating does not guarantee uptime.
- GPU cost uses the provider total hourly price with the running disk included. For stopped hours add the [paused disk rate](https://docs.vast.ai/guides/instances/pricing) in USD per GB per 30 days times 60 GB, prorated over 720 hours. [Restart capacity](https://docs.vast.ai/guides/instances/manage-instances) is not guaranteed. The manual hours view starts with 176 of 720 hours (160 of 672 for four weeks). Include all billed starts and waits. The two-hour test assumes deletion of both instances after testing.
- The default network allowance is 30 GB inbound and 1 GB outbound, including a first model download of 21.17 GB. Adjust it for your workload. Prices estimate service usage. Deposits, taxes, optional services and VPS overages depend on the provider. See [Vast.ai funding](https://docs.vast.ai/guides/get-started/quickstart). A change in the cost preview never updates a confirmed order.

## Release and maintenance

The [selector](https://b10s.click/install/) routes an anonymous visitor to a specific profile. Only public model names and language appear in those links. `engine/runtime/x/catalog.mjs` defines the weight pins, VRAM and disk sizes. A 35B CPU selection is restricted to self-managed machines. Web-only provisioning writes an explicit no-model state. Never treat a missing GPU or a refused credential as permission to switch billing modes.

For distribution operators, run `node tools/check-x.mjs` before packing. A new server release uploaded to the stable channel must be built with `BOS_CHANNEL_SIGNING_FILE` set to the absolute path of the private ML-DSA-65 PKCS#8 DER file outside the source and build directories. The matching public key fingerprint lives in `engine/runtime/care/channel.mjs`. Forks should choose their own origin and issuer before making a distribution. A normal development build without a signing key makes no stable release claim. Never copy production keys into a fork or a dependency cache.

For an installer-only revision, keep the reviewed server, its signed manifest and original public source snapshot together. Set `BOS_REUSE_STABLE=1`, leave `BOS_CHANNEL_SIGNING_FILE` unset and supply the previous installer's `public/bin` path. The builder checks the signed manifest against the old receipt, server version, package digest, byte length, signing fingerprint and schema. It preserves those signed bytes. Check that the release tree in the new receipt matches the frozen export before publishing. Run `node site/install/test/channel.e2e.mjs INSTALLER SERVER_DIRECTORY` without a signing key to verify the channel and a clean checkout.

For end-to-end testing, run `node site/install/test/entry.e2e.mjs PORTAL INSTALLER chromium` and repeat with `webkit`. Both arguments are assembled directories with a public folder. This checks all 15 selections in four languages, public handoff to the matching worker, a synthetic quote where applicable and the return to the same selection. All network calls are intercepted. On the signed clean-office test, `BOS_TEST_PREVIOUS_DISTRIBUTION` and `BOS_TEST_PREVIOUS_PIN` enable a previous-version write, upgrade and restore drill. Keep synthetic data separate.

For an existing stock 10.1.0 Ubuntu host, open [Update your server](https://b10s.click/install/x/#update/en) before applying the first 10.4.0 update. Verify the backup and review the command. The digest-checked launcher accepts `refresh-updater` as a separate maintenance operation. It locks installation and maintenance, recognizes only the exact root-owned 10.1.0 utility, preserves a private copy, then replaces it atomically. It leaves service, certificate, office data, permissions and installed release unchanged. Repeat runs on the same utility are harmless. Custom builds require review. The subsequent `sudo bos-x-update check` is read-only. Schedule `sudo bos-x-update apply` separately. After switching, the bundled Node runtime verifies the configured server identity, TLS, readiness result and served browser entry over loopback. This works behind static NAT without relying on the host curl TLS feature set.

Use the [owner maintenance guide](../../engine/instructions/care.md) for private backup storage, operator alerts and rollback. The updater runs as a local operator command. Only the server process handles the office contents. A release check never sends a database, user identifier or profile.

## Reproduce the build

Use the repository's [locked development environment](../../docs/DEVELOPMENT.md). From a clean checkout, build the release, then assemble an unused output directory outside the repository. Never launch the template in `api/launch.sh` directly. Assembly pins the release, file checksums and runtime versions.

```bash
node engine/build.mjs
node engine/pack.mjs --built
node --test site/install/test/*.test.mjs engine/test/x-*.test.mjs
node site/install/test/browser.e2e.mjs chromium
node site/install/test/browser.e2e.mjs webkit
node site/install/test/pricing.e2e.mjs chromium
node site/install/test/pricing.e2e.mjs webkit
work=$(mktemp -d)
node site/install/build.mjs "$work/x" engine/node_modules/release
node site/install/test/worker.e2e.mjs "$work/x"
site/node_modules/.bin/wrangler deploy --dry-run --config "$work/x/wrangler.jsonc" --outdir "$work/compiled"
```

For a later release pass the previous reviewed `public/bin` directory as the third argument to build.mjs. Retain the immutable payloads so existing launch scripts and devices can start. Compare the receipt with the exact staged assets before changing a route. Existing server archives and install pages live independently.

## Build the local download option

The [local entry](https://b10s.click/install/x/#local/uk) takes no account, token or payment. The public installer can serve smaller, target-specific archives. The public site offers a local file check in the browser. The browser excludes files of a different length and uses SHA-256 for a full match. The owner chooses 4B or 9B before downloading. The launcher checks Node and the signed server locally and fetches the pinned model and CPU runtime if needed. Keep using the selected edition for that office. Use `--prepare` on a connected computer of the same architecture before transferring the complete folder into an offline network. Only a separate, verified data directory contains the working office. See the [operator guide](../../tools/owner-kit/README.md).

For a release, verify `release-key.sha256` through a trusted channel independent of the package. Obtain the unmodified Node 24.24.0 tar.gz archives for darwin-arm64, linux-x64 and linux-arm64 in `$NODE_ARCHIVES`. The builder verifies the pinned archives and exact file inventory. Use an empty staging directory. Keep Chromium and WebKit QA evidence outside the checkout.

```bash
signed=engine/node_modules/release
server="$signed/Workspace-bOS-10.4.0"
work=$(mktemp -d)
export BOS_RELEASE_PIN="$(cat "$signed/release-key.sha256")"
node tools/owner-kit/web.mjs "$server" "$NODE_ARCHIVES" "$work/starters"
python3 tools/owner-kit/check_tar.py "$work/starters"/*.tar.gz
node site/install/build.mjs "$work/x" "$signed" "${PREVIOUS_BIN:--}" "$work/starters"
node site/install/test/worker.e2e.mjs "$work/x"
for browser in chromium webkit; do
  node site/install/test/download.e2e.mjs "$work/x" "$browser" local
done
```

Set `PREVIOUS_BIN` to the last reviewed `public/bin` before an upgrade. Retain the accompanying receipt and assets. The release step checks each fragment and the server serves whole archives and byte ranges. Direct requests for `.part` files return 404. Preserve links only for starter archives with the `portable-v1` marker. On the first upgrade, confirm that all unnormalized starter links and fragments have been retired. Keep the existing server archives and bootstrap scripts available to active installations. A user with a cached pre-upgrade page can reload it for the current link. Stage assets before switching the HTML. After publishing, repeat the download checks with `live` in place of `local`. They only allow GET and HEAD under the public installer path.

## Share an audited starter for other companies

An operator may include the source via `BOS_PUBLIC_TEMPLATE=1` on the installer build command. By default this option is off. Only enable it for a clean, reviewed, redistributable repository. The exporter checks files and creates a new single-commit Git bundle, excluding hosted remotes and prior history. Confirm the tree in the installer receipt and test a fresh clone before publishing. The installer and the public download both include a `HEAD` pointing to `main`. Test with `git -c init.defaultBranch=master clone bOS-X.bundle bOS-X` and verify the checked out files before running any scripts. Retain the previous hashed files during upgrades.

In the public installer open **Guide → Models and source code → Download code**, verify the downloaded bundle against the listed digest, then run `git clone -b main bOS-X.bundle bOS-X`. Start with [development](../../docs/DEVELOPMENT.md). No tenant configuration, billing accounts or data are required for an isolated local build.

For the portable offline edition, collect the pinned 4B model and three CPU runtime archives in `$AI_CACHE` using the [model guide](../../engine/instructions/x.md). Use the same server and Node archives. Include the model, runtime and third-party license notices with the handoff. Sign and verify the complete handoff separately. Run `python3 tools/owner-kit/check_tar.py /path/to/bOS-10.4.0-local.tar.gz` to verify the extracted metadata before distribution. Keep the starter and any installed office out of one another's directories.

```bash
node tools/owner-kit/assemble.mjs "$server" "$NODE_ARCHIVES" "$AI_CACHE" "$work/Company"
node tools/owner-kit/check.mjs "$work/Company"
```

Run the check as a regular user on each target with at least 7 GB of RAM. Only run it on a trusted fresh build or an independently verified archive. It copies into a disposable folder, checks startup restrictions and incomplete files, and never opens a live service.

### Rebuild and sign the complete offline delivery

Use a clean commit. The builder exports sanitized sources with `tools/public.mjs`, checks each agent against the signed inventory, assembles the three CPU targets and signs the entire archive and tree. The verifier reads large model files in chunks. The private signing key lives only for that build. The package has its own delivery pin. The inner server and agent release pins stay unchanged.

Use the same `$signed`, `$server`, `$NODE_ARCHIVES`, `$BOS_RELEASE_PIN` and `$work` as above. The first step downloads only pinned license texts. For an offline rebuild, use `Company/Notices` from the matching verified release. To prepare the model cache on a connected build machine set `BOS_HOME` to an empty staging directory outside the checkout. Use the signed server to check every target before packaging.

```bash
node tools/owner-kit/notices.mjs "$work/notices"
export BOS_HOME="$work/prepare"
mkdir -m 700 "$BOS_HOME"
for host in darwin-arm64 linux-arm64 linux-x64; do
  node "$server/launch.mjs" ai prepare 4b "$host"
  node "$server/launch.mjs" ai verify 4b "$host"
done
node tools/owner-kit/offline.mjs "$signed" "$NODE_ARCHIVES" "$BOS_HOME/ai" "$work/notices" "$work/delivery"
```

The default Git bundle contains a single clean snapshot with `main` and `release/X`. A separately audited public Git bundle with those two refs can be passed as the last argument. In that case set `BOS_PUBLIC_BUNDLE_SHA256` to its independently approved digest. The exported release tree must match. Review its entire history and public rights before including a bundle. Never pass a private repository or an active office.

Give the recipient the whole delivery directory and send the printed `deliveryPin` and `hashes` separately. Check the digest of `SHA256SUMS` first, then verify all entries with a trusted SHA-256 tool. On a trusted Node release set `BOS_DELIVERY_PIN` to the independently confirmed pin. From the delivery directory verify before extracting or launching anything.

```bash
node tools/verify-kit.mjs --pin "$BOS_DELIVERY_PIN" --proof OFFLINE-PROOF.json --archive bOS-10.4.0-local.tar.gz
node tools/verify-kit.mjs --pin "$BOS_DELIVERY_PIN" --proof OFFLINE-PROOF.json --folder bOS-X
```

Open `bOS-X/START.html` after verification. The local browser edition starts without external accounts. For a team use a separate LAN or hosted installation. Distribute individual invitations to staff. Keep the build directory, storage keys, private threads and provider accounts under the owner's control.

## Data flow

1. The installer at `https://b10s.click/install/x/` receives a BitLaunch key over TLS, retrieves [account](https://developers.bitlaunch.io/reference/view-account-1), [SSH key labels](https://developers.bitlaunch.io/reference/list-ssh-keys) and [host options](https://developers.bitlaunch.io/reference/view-host-create-options). Only hosts supporting startup scripts and matching the requested Ubuntu image, capacity, region and access method qualify. If none qualify, offer the separate, owner-operated server path.
2. On explicit confirmation recheck the account and price. An account-scoped SQLite Durable Object serializes reservations and retains only a public commitment and timestamp. Only then call [Create Server](https://developers.bitlaunch.io/reference/create-server). An uncertain response only triggers readback. The tab can invalidate a request that never reached the reservation step. Cloudflare receives the BitLaunch credential and, if needed, a generated root password in transit. Disable payload logging, analytics and third-party scripts. Never store provider credentials as Worker settings or include them in URLs.
3. A public IPv4 and directly reachable TCP 80/443 allow [short-lived IP certificates](https://letsencrypt.org/2026/03/11/shorter-certs-certbot/). The server installs under a dedicated account. The browser checks the server commitment before navigation. Only the server receives the one-time setup secret and the company owner's identity. The activation endpoint disappears on completion. The installed office uses its own TLS keys, sealed data, authentication and roles.
4. CPU inference runs through a private socket. In GPU mode, the company server checks the price, verifies explicit consent and records the request before the [Vast.ai create call](https://docs.vast.ai/api-reference/creating-instances-with-api). The remote process brings a short-lived activation ticket and opens an outbound HTTPS connection. It has no application database credentials, workspace sessions or shell channel to the office. Its operator can see selected prompts on the GPU. Use server mode for workloads requiring all inference on the office machine. Provider deletion and billing remain under the customer's control.

## Automatic power

New private onboarding requests a stopped Vast instance by default. Separate owner consent covers paid automatic starts, retention of the encrypted credential on the VPS and a 5-minute idle timeout. Zero selects manual control and immediate startup. Requests from older clients without a timeout never opt in. The public comparison page needs no key or paid instance.

The office handles [one instance](https://docs.vast.ai/api-reference/instances/show-instance) at a time. Its receipt, label, machine, model and office must agree. Only an authenticated owner can change power settings. A new key is checked by reading the existing contract. Verify state-change permission with an authorized real start and stop. The office seals the key at `BOS_HOME/ai/vast.bos` independently of office backups. The company must reauthorize control after restoring to another installation. Limit key scope and rotate it in Connectors → AI for threads. Never add keys to the image, template, agent prompts or client storage.

The controller shares one wake across seats and waits for authenticated GPU polling. The chat worker checks permissions again before sending text. A queued or running request prevents automatic pause. A health check never starts an idle GPU. Capacity waits are bounded to 90 seconds, stalled startup to 8 minutes without progress, and total boot to 30 minutes. Provider propagation and network timeouts can add time. Failed stops retry with backoff and the UI indicates unconfirmed state. A clean server exit requests a stop. Recovery checks the contract without waking it. During a VPS or API outage, verify the instance directly in Vast.ai. No automatic purchase or destruction takes place after setup.

Run `node engine/build.mjs`, then `node --test engine/test/x-*.test.mjs` and `BOS_BROWSER=chromium node --test engine/test/x-power.e2e.mjs`. Also run with WebKit. These tests use isolated offices with synthetic provider responses and never rent hardware.

## Verification limits

The default tests use synthetic accounts and intercept network traffic. No purchase occurs. Tests can verify quote invalidation, retry, detached inference, rejection of partial answers and encrypted tab recovery. Real capacity, network rules, customer balances, delivery of public certificates and GPU throughput require a customer-authorized run. For manual QA check the server logs privately. Publish only aggregate results.

For a separate deployment, review issuer, setup origin, pinned artifact URLs, routes and the server's allowed origin as one unit. Changing a logo alone does not move the trust boundary.

### Updating the owner page

Keep the previous output with its receipt and pass its `public/bin` folder to the build. The builder checks old script and CSS files against that receipt. The next page references content-addressed files. Stage their URLs together with the old page, verify them from the public origin, then promote the new page. This allows a previously opened tab to finish setup during an update. Server payloads, recovery codes and active orders stay on the original release.

For a new server open `/install/x/`. For a clean server you already own open `/install/x/#own/en`. For a local machine open `/install/x/#local/en`. Both options also accept `uk`, `he` and `ru`. An interrupted checkout takes precedence in the same tab.
