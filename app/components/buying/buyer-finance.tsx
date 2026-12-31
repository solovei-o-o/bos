'use client';

import {useFinanceFormState, type FinanceFormState, type FinanceFormListener} from '../traffic/use-finance-form'
import {useFinanceClock} from '../traffic/use-finance-day'
import {financeDay,financeSourceName,financeTimeZone} from '../../lib/traffic-report-view'
import {AdReports} from '../team/ad-reports'
import {t} from '../team/astra-text'
import {trafficReportsPath} from '../../lib/traffic-reports'
import {ui,localizedNumber} from '../i18n/interface'
import { CalendarDays, Check, Copy, FileText, Plus } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, jsonBody } from '../api';
import { useBuyerHistory, useBuyerPath } from './buyer-access';
import { BuyerFinanceHistory } from './buyer-finance-history';
import { buyerFinancePath, formatTrafficReport, type BuyerFinance, type DailySpend, type TrafficReportRow } from '../../lib/buyer-finance';

const dollars = localizedNumber({ style: 'currency', currency: 'USD' });
const money = (minor: number) => dollars.format(minor / 100);
const sourceName = (source: BuyerFinance['sources'][number]) => financeSourceName(source.project,source.name);
type Dates = { from: string; to: string };
type Editor = { type: 'spend'; entry: DailySpend } | { type: 'funding'; id: string } | { type: 'topUp'; id: string; fundingId: string };

function cpl(row: TrafficReportRow) {
  return row.spendMinor !== null && row.leads ? money(Math.round(row.spendMinor / row.leads)) : '—';
}

export function BuyerFinancePanel({ deviceZone, onSpendChanged, onFormState }: { deviceZone: string; onSpendChanged: () => void; onFormState?:FinanceFormListener }) {
  const [timeZone,setTimeZone]=useState(financeTimeZone)
  const now=useFinanceClock(deviceZone)
  const today=financeDay(now,timeZone)
  const [recorded,stamp]=useState(false)
  const [reports,select]=useState(()=>new URLSearchParams(location.search).get('show')==='reports')
  const bookPath=useBuyerPath(trafficReportsPath)
  const canReadHistory = useBuyerHistory();
  const [dates, setDates] = useState<Dates>({ from: today, to: today });
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: BuyerFinance; error?: string }>();
  const [editor, setEditor] = useState<Editor>();
  const [saving, setSaving] = useState(false);
  const [reportState, setReportState] = useState<FinanceFormState>(null);
  const formState = saving ? 'saving' : editor ? 'editing' : reportState;
  useFinanceFormState(formState, onFormState);
  const [message, setMessage] = useState('');
  const [formError, setFormError] = useState('');
  const [report, setReport] = useState<{ key: string; value: string }>();
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'manual'>('idle');
  const preview = useRef<HTMLTextAreaElement>(null);
  const dateEnd = dates.to || today;
  const validRange = !!dates.from && dates.from <= dateEnd && dateEnd <= today;
  const writePath = useBuyerPath(buyerFinancePath + '?' + new URLSearchParams({ timeZone }));
  const path = writePath + '&' + new URLSearchParams({ from: dates.from, to: dateEnd, page: String(page) });
  const key = path + ':' + revision;
  const current = result?.key === key ? result : undefined;
  const data = current?.data;

  useEffect(() => {
    if (!validRange) return;
    const controller = new AbortController();
    api<BuyerFinance>(path, { signal: controller.signal }).then(next => {
      if (!controller.signal.aborted) setResult({ key, data: next });
    }).catch(cause => {
      if (!controller.signal.aborted) setResult({ key, error: cause instanceof Error ? cause.message : ui('Could not load finances.') });
    });
    return () => controller.abort();
  }, [key, path, validRange]);

  function selectDate(date: Partial<Dates>) {
    setDates(previous => ({ ...previous, ...date }));
    setPage(1);
    setReport(undefined);
  }

  function chooseZone(zone:string) {
    const boundary=financeDay(now,zone)
    const limit=(day:string)=>day>boundary||day===today?boundary:day
    setTimeZone(zone)
    selectDate({from:limit(dates.from),to:limit(dates.to)})
    stamp(false)
  }

  function openEditor(next: Editor) {
    setEditor(next);
    setMessage('');
    setFormError('');
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || saving) return;
    const form = new FormData(event.currentTarget);
    const field = (name: string) => String(form.get(name) ?? '').trim();
    const day = field('day');
    const amountMinor = Math.round(Number(field('amount')) * 100);
    const payload = editor.type === 'spend'
      ? { action: 'saveSpend', id: editor.entry.id, revision: editor.entry.revision, sourceId: field('source'),
        fundingId: field('funding'), label: field('label'), day, amountMinor }
      : editor.type === 'funding'
        ? { action: 'createFunding', id: editor.id, name: field('name') }
        : { action: 'topUp', id: editor.id, fundingId: editor.fundingId, day, amountMinor };
    setSaving(true);
    setFormError('');
    try {
      await api(writePath, { method: 'POST', ...jsonBody(payload) });
      if (editor.type === 'spend') {
        if (day < dates.from || day > dateEnd || !validRange) selectDate({ from: day, to: day });
        else setPage(1);
        onSpendChanged();
      }
      setRevision(value => value + 1);
      setMessage(editor.type === 'spend' ? ui('Spend saved.') : editor.type === 'funding' ? ui('Funding source created.') : ui('Top-up recorded.'));
      setEditor(undefined);
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : ui('Could not save. Try again.'));
    } finally {
      setSaving(false);
    }
  }

  function createReport() {
    if (!data) return;
    setCopyStatus('idle');
    setReport({ key, value: formatTrafficReport(data, dates.from, dateEnd) });
  }

  async function copyReport() {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(report.value);
      setCopyStatus('copied');
    } catch {
      preview.current?.focus();
      preview.current?.select();
      setCopyStatus('manual');
    }
  }

  const sources = data?.sources ?? [];
  const funding = data?.funding ?? [];
  const fundedRows = data?.report.filter(row => row.spendMinor !== null) ?? [];
  const totalSpend = fundedRows.reduce((total, row) => total + (row.spendMinor ?? 0), 0);
  const totalLeads = data?.report.reduce((total, row) => total + row.leads, 0) ?? 0;
  const spendLeads = fundedRows.reduce((total, row) => total + row.leads, 0);
  const balance = funding.reduce((total, row) => total + row.balanceMinor, 0);
  const addSpend = () => openEditor({ type: 'spend', entry: {
    id: crypto.randomUUID(), sourceId: (sources.find(source => source.active) ?? sources[0])?.id ?? '',
    fundingId: funding.length === 1 ? funding[0].id : '', day: dateEnd, label: '', amountMinor: 0, revision: 0,
  } });
  const actions = (label: string) => <>
    {formError && <p className="buyer-finance-error" role="alert">{formError}</p>}
    <div className="buyer-finance-actions">
      <button className="buyer-primary" type="submit">{saving ? ui('Saving…') : label}</button>
      <button className="buyer-utility" type="button" onClick={() => setEditor(undefined)}>{ui("Cancel")}</button>
    </div>
  </>;

  return <div className="buyer-finance">
    <div className="atr-tabs">
      <button type="button" data-atr="spend" disabled={!!reportState} aria-pressed={!reports} onClick={()=>{select(false);setMessage('');stamp(false)}}>{t('trSpend')}</button>
      <button type="button" data-atr="reports" disabled={saving||!!editor} aria-pressed={reports} onClick={()=>{select(true);setMessage('')}}>{t('trBook')}</button>
    </div>
    {!reports&&canReadHistory && <BuyerFinanceHistory/>}
    <div className="buyer-panel buyer-finance-range">
      <div className="buyer-finance-period"><CalendarDays size={19} aria-hidden="true"/>
        <label className="buyer-time-zone">{t('trZonePick')}
          <select value={timeZone} disabled={!!formState} onChange={e=>chooseZone(e.target.value)}>
            <option value={financeTimeZone}>{ui("Los Angeles")}</option>
            {deviceZone!==financeTimeZone&&<option value={deviceZone}>{t('trDeviceZone')} · {deviceZone.replaceAll('_',' ')}</option>}
          </select>
        </label>
        <label>{ui("From")}<input type="date" disabled={!!formState} value={dates.from} max={today} onChange={event => selectDate({ from: event.target.value })}/></label>
        <label>{ui("Through")}<input type="date" disabled={!!formState} value={dates.to} min={dates.from || undefined} max={today} onChange={event => selectDate({ to: event.target.value })}/></label>
      </div>
      {!reports&&<button className="buyer-primary" type="button" onClick={createReport} disabled={!data?.report.length}>
        <FileText size={16} aria-hidden="true"/>{ui(" Generate report")}
      </button>}
    </div>
    {recorded&&reports&&<p role="status" className="buyer-finance-status">{t('trPublished')}</p>}
    {message && !reports&&<p className="buyer-finance-status" role="status">{message}</p>}
    {!validRange ? <p className="buyer-empty" role="alert">{ui("Choose a valid date range through today.")}</p>
      : current?.error ? <div className="buyer-empty"><p role="alert">{current.error}</p>
        <button className="buyer-utility" type="button" onClick={() => setRevision(value => value + 1)}>{ui("Try again")}</button></div>
      : !data ? <p className="buyer-empty" role="status">{ui("Loading finances…")}</p>
      : reports ? <AdReports onFormState={setReportState} path={bookPath} from={dates.from} to={dateEnd} timeZone={timeZone} buyer={data}
          onAddFunding={()=>{select(false);openEditor({type:'funding',id:crypto.randomUUID()})}}
          onChange={()=>{setRevision(value=>value+1);onSpendChanged();stamp(true)}}/> : <>
      {report?.key === key && <section className="buyer-panel buyer-finance-preview" aria-labelledby="traffic-report-preview">
        <header className="buyer-panel-heading"><h2 id="traffic-report-preview">{t('trPeriodSum')}</h2>
          <button className="buyer-utility" type="button" onClick={copyReport}>
            {copyStatus === 'copied' ? <Check size={16} aria-hidden="true"/> : <Copy size={16} aria-hidden="true"/>}
            {copyStatus === 'copied' ? ui('Copied') : ui('Copy report')}
          </button>
        </header>
        <textarea aria-label={ui("Generated traffic report")} ref={preview} readOnly value={report.value} rows={Math.min(16, report.value.split('\n').length)} />
        {copyStatus === 'manual' && <p role="status">{ui("Copy the selected text.")}</p>}
      </section>}
      <dl className="buyer-kpis" aria-label={ui("Finance totals")}>
        <div><dt>{ui("Total spend")}</dt><dd>{fundedRows.length ? money(totalSpend) : '—'}</dd></div>
        <div><dt>{ui("Leads")}</dt><dd>{totalLeads}<span>{ui("Excludes test leads")}</span></dd></div>
        <div><dt>CPL</dt><dd>{spendLeads ? money(Math.round(totalSpend / spendLeads)) : '—'}<span>{ui("Sources with reported spend")}</span></dd></div>
        <div><dt>{t("trClosing")}</dt><dd className={balance < 0 ? 'buyer-finance-negative' : undefined}>{funding.length ? money(balance) : '—'}<span>{dateEnd}</span></dd></div>
      </dl>
      <section className="buyer-panel" aria-labelledby="traffic-report-breakdown">
        <header className="buyer-panel-heading"><h2 id="traffic-report-breakdown">{ui("Traffic report")}</h2></header>
        {data.report.length ? <div className="buyer-table-scroll" role="region" aria-labelledby="traffic-report-breakdown" tabIndex={0}><table className="buyer-table buyer-finance-table">
          <thead><tr><th scope="col">{ui("Campaign / desk")}</th><th scope="col">{ui("Spend")}</th><th scope="col">{ui("Leads")}</th><th scope="col">CPL</th></tr></thead>
          <tbody>{data.report.map(row => <tr key={row.sourceId}><th scope="row">{row.label}</th><td data-label={ui("Spend")}>{row.spendMinor === null ? '—' : money(row.spendMinor)}</td>
            <td data-label={ui("Leads")}>{row.leads}</td><td data-label={"CPL"}>{cpl(row)}</td></tr>)}</tbody>
        </table></div> : <p className="buyer-empty">{ui("No spend or leads in this period.")}</p>}
      </section>
      <section className="buyer-panel" aria-labelledby="daily-spend">
        <header className="buyer-panel-heading"><h2 id="daily-spend">{ui("Daily spend")}</h2>
          <button className="buyer-utility" type="button" disabled={saving || !sources.length} onClick={addSpend}><Plus size={16} aria-hidden="true"/>{ui(" Add spend")}</button>
        </header>
        {editor?.type === 'spend' && <form className="buyer-finance-form" key={editor.entry.id} onSubmit={save}>
          <fieldset disabled={saving}>
            <legend>{editor.entry.revision ? ui('Edit daily spend') : ui('Add daily spend')}</legend>
            <label>{ui("Date")}<input name="day" type="date" required defaultValue={editor.entry.day} max={today}/></label>
            <label>{ui("Traffic source")}<select name="source" defaultValue={editor.entry.sourceId} required>
              {sources.map(source => <option key={source.id} value={source.id}>{sourceName(source)}</option>)}
            </select></label>
            <label>{ui("Spend (USD)")}<input name="amount" type="number" min="0" max="1000000000" step="0.01" inputMode="decimal" required autoFocus
              defaultValue={editor.entry.revision ? (editor.entry.amountMinor / 100).toFixed(2) : ''}/></label>
            <label>{ui("Funding source")}<select name="funding" defaultValue={editor.entry.fundingId}>
              <option value="">{ui("Unassigned")}</option>{funding.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
            </select></label>
            <label>{ui("Report label (optional)")}<input name="label" maxLength={100} defaultValue={editor.entry.label} placeholder={ui("GD (test)")}/></label>
            {editor.entry.revision>0&&<p className="buyer-help">{t('trSpendNotice')}</p>}
            {actions(ui('Save spend'))}
          </fieldset>
        </form>}
        {data.daily.length ? <div className="buyer-table-scroll" role="region" aria-labelledby="daily-spend" tabIndex={0}><table className="buyer-table buyer-finance-table">
          <thead><tr><th scope="col">{ui("Date")}</th><th scope="col">{ui("Traffic source")}</th><th scope="col">{ui("Funding source")}</th><th scope="col">{ui("Spend")}</th><th scope="col">{ui("Edit")}</th></tr></thead>
          <tbody>{data.daily.map(row => {
            const source = sources.find(item => item.id === row.sourceId);
            return <tr key={row.id}>
              <td data-label={ui("Date")}><time dateTime={row.day}>{row.day}</time></td>
              <th scope="row">{row.label || (source && sourceName(source))}</th>
              <td data-label={ui("Funding source")}>{funding.find(item => item.id === row.fundingId)?.name ?? ui('Unassigned')}</td>
              <td data-label={ui("Spend")}>{money(row.amountMinor)}</td>
              <td data-label=""><button className="buyer-utility" type="button" disabled={saving} aria-label={ui('Edit spend for ') + row.day}
                onClick={() => openEditor({ type: 'spend', entry: row })}>{ui("Edit")}</button></td>
            </tr>;
          })}</tbody>
        </table></div> : <p className="buyer-empty">{sources.length ? ui('No daily entries in this period.') : ui('No traffic sources assigned to this workspace.')}</p>}
        {(page > 1 || data.more) && <div className="buyer-finance-pagination">
          <button className="buyer-utility" type="button" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>{ui("Previous")}</button>
          <button className="buyer-utility" type="button" disabled={!data.more} onClick={() => setPage(value => value + 1)}>{ui("Next")}</button>
        </div>}
      </section>
      <section className="buyer-panel" aria-labelledby="funding-sources">
        <header className="buyer-panel-heading">
          <div><h2 id="funding-sources">{ui("Funding sources")}</h2><p>{t("trBalanceHint")}</p></div>
          <button className="buyer-utility" type="button" disabled={saving}
            onClick={() => openEditor({ type: 'funding', id: crypto.randomUUID() })}><Plus size={16} aria-hidden="true"/>{ui(" Add funding source")}</button>
        </header>
        {editor?.type === 'funding' && <form className="buyer-finance-form" key={editor.id} onSubmit={save}>
          <fieldset disabled={saving}><legend>{ui("Add funding source")}</legend>
            <label>{ui("Name")}<input name="name" autoFocus required maxLength={90} placeholder={ui("Agency or ad account")}/></label>
            {actions(ui('Add source'))}
          </fieldset>
        </form>}
        {editor?.type === 'topUp' && <form className="buyer-finance-form" key={editor.id} onSubmit={save}>
          <fieldset disabled={saving}><legend>{ui('Top up ') + (funding.find(row => row.id === editor.fundingId)?.name ?? ui('funding source'))}</legend>
            <label>{ui("Amount (USD)")}<input name="amount" type="number" min="0.01" max="1000000000" step="0.01" inputMode="decimal" autoFocus required/></label>
            <label>{ui("Date")}<input name="day" type="date" max={today} defaultValue={today} required/></label>
            {actions(ui('Record top-up'))}
          </fieldset>
        </form>}
        {funding.length ? <div className="buyer-table-scroll" role="region" aria-labelledby="funding-sources" tabIndex={0}><table className="buyer-table buyer-finance-table">
          <thead><tr><th scope="col">{ui("Source")}</th><th scope="col">{t("trOpening")}</th><th scope="col">{ui("Top-ups")}</th><th scope="col">{t("trFee")}</th><th scope="col">{t("trSetup")}</th><th scope="col">{ui("Spend")}</th><th scope="col">{t("trClosing")}</th><th scope="col">{ui("Top up")}</th></tr></thead>
          <tbody>{funding.map(row => <tr key={row.id}><th scope="row">{row.name}</th><td data-label={t("trOpening")}>{money(row.openingMinor)}</td><td data-label={ui("Top-ups")}>{money(row.fundedMinor)}</td><td data-label={t("trFee")}>{money(row.feeMinor)}</td><td data-label={t("trSetup")}>{money(row.setupMinor)}</td><td data-label={ui("Spend")}>{money(row.spentMinor)}</td>
            <td data-label={t("trClosing")} className={row.balanceMinor < 0 ? 'buyer-finance-negative' : undefined}><strong>{money(row.balanceMinor)}</strong></td>
            <td data-label=""><button className="buyer-utility" type="button" disabled={saving} aria-label={ui('Top up ') + row.name}
              onClick={() => openEditor({ type: 'topUp', id: crypto.randomUUID(), fundingId: row.id })}>{ui("Top up")}</button></td></tr>)}</tbody>
        </table></div> : <p className="buyer-empty">{ui("Add an agency or ad account to track its balance.")}</p>}
        {!!data.topups.length && <details className="buyer-finance-topups"><summary>{ui("Recent top-ups")}</summary><ul>
          {data.topups.map(topup => <li key={topup.id}><time dateTime={topup.day}>{topup.day}</time>
            <span>{funding.find(row => row.id === topup.fundingId)?.name}</span><strong>{money(topup.amountMinor)}</strong></li>)}
        </ul></details>}
      </section>
    </>}
  </div>;
}
