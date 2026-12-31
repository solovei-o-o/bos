'use client';

import {ui} from '../i18n/interface'
import { useState } from 'react';
import { api, jsonBody } from '../api';

type Delivery = {
  submittedBefore: string;
  total: number;
  claimed: number;
  claimedNative: number;
  noSubmission: number;
  otherDestination: number;
  states: { sent: number; pending: number; failed: number; cancelled: number; accepted: number; awaiting_confirmation: number; other: number };
  native: { configuredForms: number; unresolvedForms: number; total: number; sent: number; ready: number; waiting: number; processing: number; failed: number; excluded: number };
};
const path = '/api/leadgen/buying/meta-submissions';

export function MetaLeadDelivery({ campaignId, pixelId }: { campaignId: string; pixelId: string }) {
  const [report, setReport] = useState<Delivery>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function checkOrSend(send: boolean) {
    if (busy || (send && !report)) return;
    setBusy(true);
    setError('');
    try {
      if (send && report) {
        const options = { method: 'POST', ...jsonBody({ campaignId, pixelId, submittedBefore: report.submittedBefore }) };
        let remaining = report.states.pending + report.native.ready;
        while (remaining > 0) {
          const batch = await api<Delivery>(path, options);
          setReport(batch);
          const claimed = batch.claimed + batch.claimedNative;
          if (claimed === 0 || batch.states.pending + batch.native.ready === 0) break;
          remaining -= claimed;
        }
      } else {
        setReport(await api<Delivery>(path + '?' + new URLSearchParams({ campaignId, pixelId })));
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : ui('Could not check Meta delivery. Refresh the status before retrying.'));
    } finally {
      setBusy(false);
    }
  }

  return <section aria-label={ui("Meta Lead delivery")}>
    <h3>{ui("Meta Lead delivery")}</h3>
    <p>{ui("Pixel ")}{pixelId}</p>
    <div className="buyer-garage-actions">
      <button type="button" className="buyer-utility" disabled={busy} onClick={() => checkOrSend(false)}>{ui("Check delivery")}</button>
      {report && report.states.pending + report.native.ready > 0 && <button type="button" className="buyer-utility" disabled={busy} onClick={() => checkOrSend(true)}>{ui("Send eligible leads")}</button>}
    </div>
    {busy && <p role="status">{ui("Checking delivery…")}</p>}
    {error && <p role="alert">{error}</p>}
    {report && <div aria-live="polite">
      <p>{ui("Website leads · ")}{report.total}{ui(" submitted · ")}{report.states.sent}{ui(" accepted by Meta · ")}{report.states.pending}{ui(" pending")}</p>
      {report.noSubmission > 0 && <p>{report.noSubmission}{ui(" without a recorded Meta Lead event.")}</p>}
      {report.otherDestination > 0 && <p>{report.otherDestination}{ui(" recorded for a different pixel.")}</p>}
      {report.states.failed > 0 && <p>{report.states.failed}{ui(" failed delivery.")}</p>}
      {report.states.cancelled > 0 && <p>{report.states.cancelled}{ui(" cancelled.")}</p>}
      {report.states.accepted + report.states.awaiting_confirmation + report.states.other > 0 && <p>{ui("Additional events are awaiting a final status.")}</p>}
      <p>{ui("Facebook lead forms linked by credential · ")}{report.native.configuredForms}{ui(" forms · ")}{report.native.total}{ui(" Lead events · ")}{report.native.sent}{ui(" accepted by Meta")}</p>
      {report.native.unresolvedForms > 0 && <p>{report.native.unresolvedForms}{ui(" form connections could not be verified.")}</p>}
      {report.native.total > report.native.sent && <p>{report.native.ready}{ui(" ready · ")}{report.native.waiting + report.native.processing}{ui(" waiting · ")}{report.native.failed}{ui(" failed · ")}{report.native.excluded}{ui(" excluded")}</p>}
    </div>}
  </section>;
}
