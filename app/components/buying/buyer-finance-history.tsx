'use client';

import {ui,localizedNumber,localizedDate} from '../i18n/interface'
import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { buyerFinanceHistoryPath, type BuyerFinanceHistory } from '../../lib/buyer-finance-history';
import { useBuyerPath } from './buyer-access';

const amount = localizedNumber({style:'currency', currency:'USD'});
const money = (minor: number | null) => minor === null ? '—' : amount.format(minor / 100);
const dateFormat = localizedDate({day:'numeric', month:'short', year:'numeric', timeZone:'UTC'});
const date = (value: string) => dateFormat.format(new Date(value));

export function BuyerFinanceHistory() {
  const path = useBuyerPath(buyerFinanceHistoryPath);
  const [data, setData] = useState<BuyerFinanceHistory>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const details = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    api<BuyerFinanceHistory>(path, {signal:controller.signal}).then(history => {
      if (!controller.signal.aborted) setData(history);
    }).catch(error => {
      if (!controller.signal.aborted && error?.status !== 403 && error?.status !== 404) setFailed(true);
    });
    return () => controller.abort();
  }, [path, retry]);

  useEffect(() => {
    if (details.current && window.location.hash === '#historical-finance') {
      details.current.open = true;
      details.current.scrollIntoView({block:'start'});
    }
  }, [data]);

  if (failed) return <p className="buyer-finance-status" role="alert">{ui("Could not load historical finance. ")}<button type="button" className="buyer-text-action" onClick={() => {setFailed(false);setRetry(n => n + 1);}}>{ui("Try again")}</button></p>;
  if (!data || !(data.funding.length || data.topups.length || data.spend.length || data.snapshots.length)) return null;
  const wallets = new Map(data.funding.map(f => [f.id, f.name]));
  const showFees = data.funding.some(f => f.feeMinor || f.setupMinor);
  return <details className="buyer-panel buyer-finance-history" id="historical-finance" ref={details}>
    <summary><span>{ui("In-house Buying finance history")}</span><small>{ui("Read only · USD")}</small></summary>
    <div className="buyer-history-body">
      <h3>{ui("Historical wallets")}</h3>
      <div className="buyer-table-scroll"><table className="buyer-table">
        <thead><tr><th scope="col">{ui("Wallet")}</th><th scope="col">{ui("Funded")}</th><th scope="col">{ui("Spend")}</th>
          {showFees && <th scope="col">{ui("Fees and setup")}</th>}<th scope="col">{ui("Balance")}</th></tr></thead>
        <tbody>{data.funding.map(f => <tr key={f.id}><th scope="row">{f.name}</th><td>{money(f.fundedMinor)}</td><td>{money(f.spentMinor)}</td>
          {showFees && <td>{money(f.feeMinor + f.setupMinor)}</td>}<td>{money(f.balanceMinor)}</td></tr>)}</tbody>
      </table></div>
      {!!data.topups.length && <><h3>{ui("Top-ups")}</h3><div className="buyer-table-scroll"><table className="buyer-table">
        <thead><tr><th scope="col">{ui("Day")}</th><th scope="col">{ui("Wallet")}</th><th scope="col">{ui("Amount")}</th></tr></thead>
        <tbody>{data.topups.map(t => <tr key={t.id}><th scope="row">{date(t.day)}</th><td>{wallets.get(t.fundingId) || '—'}</td><td>{money(t.amountMinor)}</td></tr>)}</tbody>
      </table></div></>}
      {!!data.spend.length && <><h3>{ui("Spend entries")}</h3><div className="buyer-table-scroll"><table className="buyer-table">
        <thead><tr><th scope="col">{ui("Day")}</th><th scope="col">{ui("Project")}</th><th scope="col">{ui("Entry")}</th><th scope="col">{ui("Wallet")}</th><th scope="col">{ui("Amount")}</th></tr></thead>
        <tbody>{data.spend.map(s => <tr key={s.id}><th scope="row">{date(s.day)}</th><td>{s.project}<small>{s.sourceName}</small></td>
          <td>{s.label}{s.revision > 1 && <small>{ui("Revision ")}{s.revision}</small>}</td><td>{wallets.get(s.fundingId) || '—'}</td><td>{money(s.amountMinor)}</td></tr>)}</tbody>
      </table></div></>}
      {!!data.snapshots.length && <><h3>{ui("Saved report history")}</h3><div className="buyer-table-scroll"><table className="buyer-table">
        <thead><tr><th scope="col">{ui("Saved")}</th><th scope="col">{ui("Reporting period")}</th><th scope="col">{ui("Version")}</th><th scope="col">{ui("Spend")}</th><th scope="col">{ui("Closing balance")}</th></tr></thead>
        <tbody>{data.snapshots.map(s => <tr key={s.id}><th scope="row">{date(s.occurredAt)}</th>
          <td>{s.from && s.to ? date(s.from) + ' – ' + date(s.to) : '—'}</td>
          <td>{s.version} · {s.kind}</td><td>{money(s.spendMinor)}</td><td>{money(s.balanceAfterMinor)}</td></tr>)}</tbody>
      </table></div></>}
    </div>
  </details>;
}
