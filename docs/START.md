# Start your own bOS • Як розгорнути свій bOS

[Choose a deployment](https://b10s.click/en/install/) · [Estimate costs](https://b10s.click/install/x/#cost/en) · [Backups, alerts and upgrades](https://b10s.click/en/guide/care/)

## One office, browser access

1. Download the [bOS X server and agent kits](https://b10s.click/cloud/#local). Verify the archive checksum and signing key fingerprint independently. For a server without a system Node installation, prepare a [portable kit](../engine/instructions/portable.md) first.
2. Open **START.html** from the extracted package. The page works offline in Ukrainian, English, Russian and Hebrew. Choose **This computer** for a trial or **Team** for a company HTTPS domain. Only the server operator runs commands, using a private terminal in that folder.
3. For a new office use **Create office**. A local agent can review the generated instructions. The owner enters the password in the terminal. Use **Start again** with the existing data folder after stopping a server. Select **Check website** in a second terminal while it is running.
4. Sign in at `/work`, issue a personal invitation and verify the activation code directly with the recipient. Employees need only a browser. Use **Connectors** to pair a separate personal MCP client when useful.
5. For offline development start with the [independent source bundle](https://b10s.click/cloud/files/bOS-10.4.0.bundle) and [locked dependency instructions](AGENT-DEVELOPMENT.md). Keep your fork, live company data and verification artifacts separate.

## Try a real workflow first

[Open the synthetic office](https://b10s.click/demo/?lang=en) or [start with the cash-flow problem](https://b10s.click/demo/?lang=en&view=finance). Ask about a cash gap, inspect the timeline, propose moving the top-up by three days, then switch to Finance and review the new date. Return to Core. The forecast changes once the reviewer accepts. No bank transaction occurs. This walkthrough uses built-in calculations and training data. No real provider credentials belong in it.

## Choose a setup path

- [Create a workspace](https://b10s.click/en/cloud/mac/#new) on a Mac or [join a team](https://b10s.click/en/cloud/mac/#team). Select **Start with Codex** and review the draft on your Mac. If your browser cannot open the link, expand **If Codex didn’t open** and copy the same request into Codex. Send it yourself. Enter invitations, passwords and permissions only in bOS and the intended provider.
- For a trial, open the [3D office](https://b10s.click/demo/?lang=en). Select **Lead overview** below the floor. The current statuses for the last 24 hours are compared with the previous 24 hours. Open Leads from the same conversation. The synthetic records disappear on reset. In the live workspace only the owner can read this cross-team report.
- For a build you can maintain, use the [public template](https://github.com/solovei-o-o/bos) or the independent bundle below. Compare the code tree or bundle digest with the [release record](https://github.com/solovei-o-o/bos/releases/tag/v8.0.0-build.8000).

## Start from the clean Git release on a Mac

Use your own Mac user account on Apple Silicon and macOS 14+. Install Apple's Command Line Tools with `xcode-select --install` if needed. Download `bOS-10.4.0.bundle` from the public guide. Confirm its SHA-256 with the release owner through a second channel **before** running anything. A pre-existing checkout is left alone.

```sh
set -eu
cd "$HOME/Downloads"
shasum -a 256 bOS-10.4.0.bundle
```

After checking the digest, run the following in a new Terminal session.

```sh
set -eu
umask 077
mkdir -p "$HOME/Developer"
test ! -e "$HOME/Developer/bOS"
git clone --branch main ./bOS-10.4.0.bundle "$HOME/Developer/bOS"
cd "$HOME/Developer/bOS"
git remote remove origin
git fsck --full
git log --oneline --all
bash tools/start-mac.sh demo
```

The public bundle has one root commit and no company history. The public template can also contain earlier, reviewed public releases. To start from your own fork, clone the reviewed revision into a new folder. The server download `Workspace-bOS-8.0.0-server.tar.gz` is a compiled deployment package. For development use the Git bundle or a reviewed checkout.

| Run from the clean Git checkout | Result |
| --- | --- |
| `bash tools/start-mac.sh check` | Fetch the pinned build toolchain, install locked packages, check types, build the browser demo and run a synthetic test selection. |
| `bash tools/start-mac.sh demo` | Also build, verify and launch the local synthetic demo. |
| `bash tools/start-mac.sh office` | Also build and open the Mac onboarding app with your own identity. |
| `bash tools/start-mac.sh build` | Build both applications without opening or installing either. |

First build needs network access for software dependencies. It never buys a domain, creates a hosted account or grants connector access. The launcher installs in `~/Applications` only if the destination is free. On a conflict it prints the new build path and keeps your existing copy. The downloadable DMG is a **developer preview**. Leave Gatekeeper enabled. A local build is not Apple notarization.

## Optional Mac workflow

1. Open [ChatGPT for Mac](https://chatgpt.com/download/) and complete sign-in yourself. bOS checks the active account. Its installer offers the full synthetic demo on Free, team access with an invitation on supported paid plans, and new-office setup on Pro and eligible higher seats. These are bOS admission rules. Available models and tools vary by account.
2. Create a fresh local office and save the recovery password in your own manager. First inspect the host, then choose local-only or use the [company deployment instructions](../engine/DEPLOY-WITH-AGENT.md). Keep the public release website separate from the team's service.
3. Select tools in setup and verify each account and scope. An invitation gives the employee their own seat. It contains no shared provider password. Test losing access after revocation before inviting more people.
4. For the 3D office, select the assistant or use the message bar. Inspect the displayed model and destination before sending. A local hint or route works without running a model. The model needs the linked account. Skydive also depends on [supported hardware, OS, account and user permissions](https://help.openai.com/en/articles/20001745-using-skydive-on-your-mac).
5. On an owner Mac, open **Core → Development** with `~/Developer/bOS` present. Pick an approved file, state one change and read the exact source to be shared. Send it to Codex, inspect the proposed edits, then discard or save a separate branch. The editor checks syntax. Run tests on that branch before merging. No push is implicit.

## Перший результат українською

Відкрийте [повне демо](https://b10s.click/demo/?lang=uk), натисніть на помічника в 3D і запитайте «Коли буде касовий розрив?». У [Finance](../engine/instructions/finance.md) перенесіть поповнення на три дні, погодьте іншою роллю і перевірте прогноз у Core. Дані синтетичні. Гроші залишаються на місці.

Для власної розробки перевірте відбиток файлу `bOS-10.4.0.bundle` через незалежне джерело. Команди вище створюють чисту копію в `~/Developer/bOS` та відкривають демо. Щоб створити робочий простір, виконайте в цій папці `bash tools/start-mac.sh office`. Пройдіть [перший вхід, домен і підключення](../INSTALL-WITH-CHATGPT.md). Власник бачить панель розробки з перевіркою змін. Керівники можуть підготувати завдання, учасники працюють у межах свого доступу. Модель і режим поглибленої роботи визначаються доступністю в конкретному ChatGPT.

## Continue independently

Read the [founding principles](PRINCIPLES.md), [working agreement](../AGENTS.md), [security review](SECURITY.md), [deployment guide](../engine/DEPLOY-WITH-AGENT.md) and [test plan](../engine/test/README.md). Choose a new empty repository under your own control and set your remote there. Review `git status`, the entire history and remotes first. Publish only the intended clean branch. Keep private development, company data, installer keys and approvals separate. Preserve [LICENSE](../LICENSE), [NOTICE](../NOTICE) and applicable third-party notices. The Apache-2.0 license covers the original project code. Provider accounts, trademarks and private company material remain separate.
