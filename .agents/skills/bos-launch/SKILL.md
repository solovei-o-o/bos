---
name: bos-launch
description: Deploy bOS on a company server with browser-only access or set up bOS for a ChatGPT workspace, verify a private launch, or help a member join an existing office. Use for first deployment or onboarding in this repository. For existing business questions use the company’s bos-workspace skill.
---

# Start the correct bOS office

Resolve the intended ChatGPT workspace, company and user role. An invitation, an existing office or an installed company plugin indicates a join. An update to a live office uses the existing profile and [update process](../../../docs/MANAGED.md). Never start a second company to fix a login problem.

## Owner installation from the web

For a new bOS X office, open [Install X](https://b10s.click/install/x/) or follow [the private AI guide](../../../engine/instructions/x.md) for a disconnected network. The owner selects the account and confirms each rental in the wizard. Never request a token or password in chat. Check an existing order before retrying. Check the first reply and retained conversation after reload. A connected account does not prove a running GPU.

## Local server and agent clients

If the operator wants a private local installation, follow [the company guide](../../../engine/instructions/local-company.md). Check the release fingerprint through a separate trusted channel. Run a synthetic first login and verify backup recovery in another directory. Workers only need a browser, a trusted HTTPS office address and an individual invitation. In a running office open Connectors to get a per-client kit with the correct target. Let the individual verify and approve their own MCP grant. A model on loopback is optional. For development, read [the source guide](../../../docs/AGENT-DEVELOPMENT.md) and work in a separate clean checkout.

## Join a ChatGPT workspace

Open the company's verified private launch page. Let the member sign in with their own ChatGPT account and accept the invitation personally. Check the visible company, role and plugin identity in Team. Use /test in Dot to distinguish sign-in, plugin access, optional replies and event delivery. Use /activity to check visibility. An owner sees the team, a member sees only their own activity. On a device without the plugin, prefer the existing workspace installation over a second copy.

## New hosted company

1. From a trusted clean checkout follow [the build steps](../../../docs/DEVELOPMENT.md) and [cloud launch](../../../docs/chatgpt-workspace.md). For a rehearsal use only local fixtures. For an authorized launch use the current Sites skill and a new private unpublished Site. Verify the selected account, project, owner, assigned HTTPS address and empty checkout. Confirm the operator's Cloudflare account, its assigned workers.dev subdomain and the intended unused Worker name. Use the private Sites address unless a separate verified domain was requested.
2. Run workspace-bootstrap create and workspace-delivery preview as documented. A preview is local. Check project, account, company, exact hostnames and migration set. Report any mismatch before making provider changes. Keep secrets in provider tools or approved secret storage. Never put keys, tokens, private messages, login codes or invitations in prompts, source files, plugin kits or logs.
3. When publication is authorized for those exact resources, use workspace-delivery publish-office with the matching plan. A reservation is resumable only if empty and owned by this plan. After an ambiguous response, inspect the service and version first. Do not retry a write against a live service.
4. Use the Sites plugin to check the project's current environment revision, then set the values shown in the plan as protected settings. Provision independent keys for this company as described in MANAGED.md. Only the edge link is shared with the Worker. Set the temporary first-owner login to the confirmed owner. Never copy another company's settings. Verify the diff, commit the generated gateway and migrations in the correct Sites repository, and use the official private deployment flow. Preserve private access. Let the owner activate the office. Verify the binding, remove the temporary owner login and deploy the configuration change. Recheck session and role.
5. Register the company's own plugin from Team in the workspace catalog using approved administration tools. Verify developer, identity, available tools and scopes. Apply the requested defaults only to available OpenAI-published plugins after checking current policy and prerequisites. Keep personal OAuth decisions with each member. Do not enroll anyone into a paid plan. Support optional local Codex only through this company's verified kit.
6. Verify anonymous denial, personal sign-in, /test, /focus and a matching /activity period in chat and the 3D workspace. If authorized test accounts are available, verify separation across two roles with synthetic data. Report which steps were completed on the live service and which still require an account owner or individual consent. A successful dry run, a saved version or delivery of a queue signal alone does not establish a working reply.
