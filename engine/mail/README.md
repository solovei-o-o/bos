# Private company mail

A single domain may be bound to a single signed office. The inbound Email Routing Worker has no public fetch handler. The office calls the named `OfficeMail` RPC entry point. The provider sends through the `OUTBOUND` Email Sending binding. No third-party mailbox, forwarding address or separate Google login is required.

## Provision

1. Confirm domain ownership and review existing mail and authentication records before any DNS switch. Use the [Cloudflare setup for sending](https://developers.cloudflare.com/email-service/get-started/send-emails/) and [Email Routing](https://developers.cloudflare.com/email-service/email-routing/). Review domain-wide DMARC and the bounce subdomain. Verify MX, SPF and DKIM at the authoritative servers.
2. Install the pinned packages with `npm ci --ignore-scripts --prefix engine/mail`. Build outside the repository with `node engine/mail/build.mjs "$OUT" "$SERVICE" "$ACCOUNT"`. Keep the account, config, keys, receipts and deployment artifacts outside Git.
3. Put JSON in the encrypted `BOS_MAIL` binding. Set `office` to the signed Office Durable Object ID, `origin` to the exact HTTPS office origin and `domain` to the lowercase mail domain. Keep independent 32-byte random `seal` and `privacy` keys as hex strings. Back up the configuration securely. Changing these identifiers or keys without a migration makes prior messages inaccessible. The default `admin` address is owner-only and cannot be disabled.
4. Configure the inbound route to the Worker. Only active recipients on the bound domain are accepted. Use an approved catch-all only on a dedicated domain. Unknown and disabled mailboxes get a rejection. Existing unrelated routes must be reviewed before enabling it.
5. Declare `mail` with that Worker name in the private company manifest. Rebuild the office with `tools/company-release.mjs`, verify the service entry point, office ID, unchanged Sites policy and existing bindings. Deploy without replacing the secrets, office object or the service's durable storage.
6. In the authenticated office open `/crm?view=mail`. The owner manages addresses in `/crm?view=mail&pane=addresses`. A member sees active addresses assigned to their own signed identity. The owner can read all folders and disable an address without erasing its history. Roles, recipient access and sender identity are checked server side.

## Operations

Incoming messages are capped at 5 MiB including MIME encoding. Mail is displayed as inert text. Download attachments only from a trusted source. Outgoing mail is plain text to one recipient with an explicit review step. There is a per-seat submission cap of 12 per minute in addition to provider limits. A persistent nonce prevents duplicate retries. Check the provider before resubmitting an uncertain delivery. An accepted send is not proof of receipt. Check the actual inbox during an approved internal test.

Content, addresses, message headers, previews and attachment chunks are encrypted. Opaque routing keys, counts, flags, time, actor references and audit actions remain queryable. No message content is written to application logs. Monitoring should use counts and delivery states only. Keep the Worker and previous office versions for rollback. Never drop the mailbox namespace as part of a rollback.

## Local checks

Run `node --test --test-concurrency=1 engine/mail/*.test.mjs`. Build the web client and run `node --test --test-name-pattern="Company mail" engine/edge/test/workspace.e2e.mjs` to exercise the composer, mobile layout and alias form. Tests use synthetic recipients and an isolated sender.
