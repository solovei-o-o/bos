'use client';

import {t} from '../team/astra-text'
import {ui,localizedNumber,localizedDate} from '../i18n/interface'
import {aduPartnerDesk} from '../../lib/adu-partner'
import { ChevronDown, Headphones, MessageSquare, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  buyingPath, buyingPeriodLabels, buyingPeriods,
  type BuyingDesk, type BuyingLead, type BuyingLeadComments, type BuyingLeadStatus, type BuyingPeriod,
} from '../../lib/buying';
import {aduAppointmentKey} from '../../lib/adu-partner';
import { api } from '../api';
import { useBuyerPath } from './buyer-access';
import { AdminLeadRecordings } from '../leadgen/admin-lead-recordings';
import { Badge, text } from '../leadgen/ui';

const number = localizedNumber();
const handoffStatus = {
  assigned: 'Assigned',
  in_progress: 'In progress',
  completed: 'Completed',
};

function statusLabel(status: string) {
  if (status === 'bypassed') return 'No confirmation required';
  if (status === 'consent_withdrawn') return 'Consent withdrawn';
  if (status === 'sold') return 'Sold';
  if (status === 'other') return 'Other';
  if (status === 'unverified') return 'Needs review';
  return text(status);
}

type Dates = { from: string; to: string };

type BuyerLeadProps = {
  desk: BuyingDesk;
  timeZone: string;
  project: string;
  onProjectChange: (value: string) => void;
  period: BuyingPeriod;
  onPeriodChange: (value: BuyingPeriod) => void;
  dates: Dates;
  onDatesChange: (value: Dates) => void;
  source:string;
  onSourceChange:(value:string)=>void;
  funnel: string;
  onFunnelChange: (value: string) => void;
  area:string;zipSort:string;onAreaChange:(value:string)=>void;onZipSort:(value:string)=>void;
  geo: string;
  onGeoChange: (value: string) => void;
  status: BuyingLeadStatus | '';
  onStatusChange: (value: BuyingLeadStatus | '') => void;
  onReset: () => void;
  loading: boolean;
  failed: boolean;
  retry: () => void;
  pagination: ReactNode;
};

function SelectFilter({ label, children, value, onChange }: {
  label: string;
  children: ReactNode;
  value: string;
  onChange: (value: string) => void;
}) {
  return <label className="buyer-lead-filter">
    <span>{label}</span>
    <span className="buyer-select">
      <select value={value} onChange={event => onChange(event.target.value)}>{children}</select>
      <ChevronDown size={15} aria-hidden="true"/>
    </span>
  </label>;
}

export function BuyerLeads({
  desk, timeZone, project, onProjectChange, period, onPeriodChange, dates, onDatesChange, funnel, onFunnelChange,
  source,onSourceChange,area, zipSort, onAreaChange, onZipSort, geo, onGeoChange, status, onStatusChange, onReset, loading, failed, retry, pagination,
}: BuyerLeadProps) {
  const [lead, setLead] = useState<BuyingLead | null>(null);
  const [recordingLead, setRecordingLead] = useState<BuyingLead | null>(null);
  const recordingPath = useBuyerPath(buyingPath + '/leads/' + encodeURIComponent(recordingLead?.id ?? '') + '/recordings');
  const [dateDraft, setDateDraft] = useState(dates);
  const date = useMemo(() => localizedDate({
    year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone,
  }), [timeZone]);
  const invalidDates = Boolean(dateDraft.from && dateDraft.to && dateDraft.from > dateDraft.to);
  const customDates = Boolean(dates.from || dates.to);
  const dateDirty = dateDraft.from !== dates.from || dateDraft.to !== dates.to;
  const funnelNames = new Map(desk.funnels.map(item => [item.id,item.id==='untracked'?ui('Untracked'):item.label]));
  const selectedFunnel = desk.funnels.find(item => item.id === funnel);
  const { geoOptions, hasUnknownGeo, statusOptions } = desk.leadFilters;
  const zipOptions = geo && geo !== 'unknown' && !geoOptions.includes(geo) ? [...geoOptions, geo].sort() : geoOptions;
  const statuses = status && !statusOptions.includes(status) ? [...statusOptions, status] : statusOptions;

  function applyDates(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (dateDirty && !invalidDates) onDatesChange(dateDraft);
  }

  return <>
    {!loading && !failed && !!desk.testLeads?.length && <section aria-labelledby="buyer-test-leads">
      <header className="buyer-panel-heading"><div>
        <h2 id="buyer-test-leads">{ui("Latest shared tests")}</h2>
        <p>{ui("Campaign metrics exclude these CRM tests.")}</p>
      </div></header>
      <div className="buyer-table-scroll"><table className="buyer-table">
        <thead><tr><th scope="col">{ui("Campaign")}</th><th scope="col">{ui("Received by CRM · Local time")}</th><th scope="col">{ui("Status")}</th></tr></thead>
        <tbody>{desk.testLeads.map(row => <tr key={row.id}>
          <th scope="row">{row.campaign}<small>{row.project}</small></th>
          <td><time dateTime={row.receivedAt}>{date.format(new Date(row.receivedAt))}</time>
            <small>{ui("Lead ID ")}<code className="buyer-test-lead-id">{row.id}</code></small></td>
          <td><span className="buyer-status">{ui("Test · ")}<span className="buyer-test-quality">{row.quality.replaceAll('_', ' ')}</span></span></td>
        </tr>)}</tbody>
      </table></div>
    </section>}
    <form className="buyer-lead-filters" aria-label={ui("Lead filters")} onSubmit={applyDates}>
      <SelectFilter label={ui("Project")} value={project} onChange={onProjectChange}>
        <option value="">{ui("All projects")}</option>
        {desk.projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </SelectFilter>
      <SelectFilter label="Source" value={source} onChange={onSourceChange}>
        <option value="">{ui("All sources")}</option>
        {desk.campaigns.map(c=><option key={c.id} value={c.id}>{c.name}{project?'':' · '+c.project}</option>)}
      </SelectFilter>
      <SelectFilter label={ui("Status")} value={status} onChange={value => onStatusChange(value as BuyingLeadStatus | '')}>
        <option value="">{ui("All statuses")}</option>
        {statuses.map(value => <option key={value} value={value}>{statusLabel(value)}</option>)}
      </SelectFilter>
      <SelectFilter label={ui("Funnel")} value={funnel} onChange={onFunnelChange}>
        <option value="">{ui("All funnels")}</option>
        {desk.funnels.map(item => <option key={item.id} value={item.id}>{funnelNames.get(item.id)} ({number.format(item.total)})</option>)}
        {funnel && !selectedFunnel && <option value={funnel}>{ui("Selected funnel")}</option>}
      </SelectFilter>
      <SelectFilter label="Geo (ZIP)" value={geo} onChange={onGeoChange}>
        <option value="">{ui("All ZIP codes")}</option>
        {zipOptions.map(zip => <option key={zip} value={zip}>{zip}</option>)}
        {(hasUnknownGeo || geo === 'unknown') && <option value="unknown">{ui("No ZIP recorded")}</option>}
      </SelectFilter>
      {desk.projects.some(p=>p.id===aduPartnerDesk&&(!project||project===p.id))&&
        <SelectFilter label="Group B coverage" value={area} onChange={onAreaChange}>
          <option value="">{ui("All areas")}</option>
          <option value="covered">{ui("In area")}</option>
          <option value="outside">{ui("Outside area")}</option>
          <option value="missing">{ui("ZIP missing")}</option>
        </SelectFilter>}
      <SelectFilter label="Sort by ZIP" value={zipSort} onChange={onZipSort}>
        <option value="">{ui("Newest first")}</option>
        <option value="asc">{ui("Low to high")}</option>
        <option value="desc">{ui("High to low")}</option>
      </SelectFilter>
      <div className="buyer-lead-period">
        <SelectFilter label="Date range · Local time" value={customDates ? 'custom' : period} onChange={value => {
          if (value === 'custom') return;
          setDateDraft({ from: '', to: '' });
          onPeriodChange(value as BuyingPeriod);
        }}>
          {buyingPeriods.map(value => <option key={value} value={value}>{buyingPeriodLabels[value]}</option>)}
          {customDates && <option value="custom">{ui("Custom dates")}</option>}
        </SelectFilter>
        <label className="buyer-lead-filter">
          <span>{ui("From")}</span>
          <input type="date" value={dateDraft.from} aria-invalid={invalidDates}
            onChange={event => setDateDraft(draft => ({ ...draft, from: event.target.value }))}/>
        </label>
        <label className="buyer-lead-filter">
          <span>{ui("To")}</span>
          <input type="date" value={dateDraft.to} aria-invalid={invalidDates}
            onChange={event => setDateDraft(draft => ({ ...draft, to: event.target.value }))}/>
        </label>
        <div className="buyer-lead-filter-actions">
          <button className="buyer-utility" type="submit" disabled={invalidDates || !dateDirty}>{ui("Apply dates")}</button>
          <button className="buyer-utility" type="button" onClick={() => {
            setDateDraft({ from: '', to: '' });
            onReset();
          }}>{ui("Clear filters")}</button>
        </div>
        <div className="buyer-lead-total" aria-busy={loading}>
          <span>{ui("Total leads")}</span>
          <strong aria-live="polite">{loading || failed ? '—' : number.format(desk.page.totalLeads)}</strong>
        </div>
      </div>
      {invalidDates && <p className="buyer-lead-date-error" role="alert">{ui("The end date must be on or after the start date.")}</p>}
    </form>
    {selectedFunnel && !loading && !failed && <div className="buyer-lead-toolbar">
      <dl className="buyer-funnel-totals" aria-label={ui("Selected funnel totals")}>
        {([
          ['Received', selectedFunnel.total], ['Valid', selectedFunnel.valid],
          ['Confirmed', selectedFunnel.confirmed], ['Assigned to field', selectedFunnel.handedOff], ['Sold', selectedFunnel.sold],
        ] as const).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{number.format(value)}</dd></div>)}
      </dl>
    </div>}
    <div className="buyer-lead-results" aria-busy={loading}>
      {loading ? <p className="buyer-empty" role="status">{ui("Updating leads…")}</p>
      : failed ? <div className="buyer-empty">
        <p role="alert">{ui("Could not load leads.")}</p>
        <button type="button" className="buyer-utility" onClick={retry}>{ui("Try again")}</button>
      </div>
      : desk.leads.length ? <>
        <div className="buyer-table-scroll"><table className="buyer-table buyer-leads-table">
          <thead><tr>
            <th scope="col">{ui("Lead")}</th><th scope="col">{ui("Project / funnel")}</th><th scope="col">{ui("ZIP")}</th>
            <th scope="col">{ui("Status")}</th><th scope="col">{ui("Manager")}</th><th scope="col">{ui("Field handoff")}</th><th scope="col">{ui("Lead details")}</th>
          </tr></thead>
          <tbody>{desk.leads.map(row => <tr key={row.id}>
            <th scope="row">
              <button className="buyer-lead-name" type="button" dir="auto" aria-haspopup="dialog" onClick={() => setLead(row)}>
                {row.fullName || row.reference}
              </button>
              <small><time dateTime={row.receivedAt}>{date.format(new Date(row.receivedAt))}</time></small>
            </th>
            <td>{row.project}<small>{funnelNames.get(row.funnel) ?? 'Untracked'} · {row.campaign}</small></td>
            <td>{row.zipArea?<span className="buyer-zip" data-area={row.zipArea}>
              {row.geo&&<bdi>{row.geo} · </bdi>}{row.zipArea==='outside'?ui("Outside area"):row.zipArea==='covered'?'In area':row.zipArea==='missing'?'ZIP missing':'Check ZIP'}
            </span>:row.geo || <span className="buyer-lead-muted">—</span>}</td>
            <td><div className="buyer-lead-badges" data-status={row.status}>
              <Badge value={row.status}>{statusLabel(row.status)}</Badge>
            </div></td>
            <td>{row.manager ?? <span className="buyer-lead-muted">{ui("Unassigned")}</span>}</td>
            <td>{row.handoff ? <span className="buyer-status" data-state="Active">{ui(handoffStatus[row.handoff])}</span>
              : <span className="buyer-lead-muted">{ui("Not assigned")}</span>}</td>
            <td><button type="button" className="buyer-utility buyer-notes-trigger" aria-label={t('qualOpen')+' · ' + (row.fullName || row.reference)}
              aria-haspopup="dialog" onClick={() => setLead(row)}>
              <MessageSquare size={15} aria-hidden="true"/>{t('qualOpen')}
            </button>
              <button type="button" className="buyer-utility buyer-notes-trigger" aria-haspopup="dialog" onClick={() => setRecordingLead(row)}>
                <Headphones size={15} aria-hidden="true"/>{ui(" Recordings")}
              </button>
            </td>
          </tr>)}</tbody>
        </table></div>
        {pagination}
      </> : <p className="buyer-empty" role="status">{ui("No leads match these filters.")}</p>}
    </div>
    {recordingLead && <AdminLeadRecordings key={recordingLead.id} name={recordingLead.fullName || recordingLead.reference}
      leadId={recordingLead.id} endpoint={recordingPath} apiClient={api} onClose={() => setRecordingLead(null)}
      allowDownload={false} timeZone={timeZone}/>}
    {lead && <BuyerLeadNotes lead={lead} date={date} close={() => setLead(null)}/>}
  </>;
}

export function BuyerLeadNotes({ lead, date, close }: { lead: Pick<BuyingLead,'id'|'reference'|'fullName'|'project'>; date: ReturnType<typeof localizedDate>; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [attempt, setAttempt] = useState(0);
  const commentsPath = useBuyerPath(buyingPath + '?' + new URLSearchParams({ leadComments: lead.id }));
  const [notes, setNotes] = useState<BuyingLeadComments | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    api<BuyingLeadComments>(commentsPath, { signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) setNotes(result);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [attempt, commentsPath]);

  return <dialog className="buyer-dialog buyer-lead-dialog" ref={dialog} aria-labelledby="buyer-lead-notes-title" onClose={close}>
    <header className="buyer-panel-heading">
      <div><p>{lead.fullName && lead.reference + ' · '}{lead.project}</p><h2 id="buyer-lead-notes-title" dir="auto">{lead.fullName || ui('Lead ') + lead.reference}</h2></div>
      <button className="buyer-icon" type="button" aria-label={ui("Close lead details")} onClick={() => dialog.current?.close()}><X size={18}/></button>
    </header>
    {failed ? <div className="buyer-empty">
      <p role="alert">{ui("Could not load lead details.")}</p>
      <button className="buyer-utility" type="button" onClick={() => { setFailed(false); setAttempt(value => value + 1); }}>{ui("Try again")}</button>
    </div> : notes ? <>
      <section className="buyer-form-answers" aria-labelledby="buyer-form-title">
        <h3 id="buyer-form-title">{t('qualForm')}</h3>
        {notes.formComment && <div className="buyer-form-comment">
          <h4>{t('qualClient')}</h4>
          <p dir="auto">{notes.formComment}</p>
        </div>}
        {notes.questionnaire.length ? <dl>{notes.questionnaire.map(({ question, answers }, index) => <div key={index}>
          <dt dir="auto">{question}</dt>
          <dd>{!answers.length ? <span className="buyer-lead-muted">—</span> : answers.length === 1 ? <bdi>{answers[0]}</bdi> : <ul>
            {answers.map((answer, position) => <li key={position} dir="auto">{answer}</li>)}
          </ul>}</dd>
        </div>)}</dl> : !notes.formComment && <p className="buyer-empty">{t('qualFormEmpty')}</p>}
      </section>
      <section className="buyer-form-answers" aria-labelledby="buyer-qualification-title">
        <div className="buyer-qualification-heading"><h3 id="buyer-qualification-title">{t('qualSaved')}</h3><Badge value={notes.qualification.status}>{statusLabel(notes.qualification.status)}</Badge></div>
        {notes.qualification.answers.length ? <dl>{notes.qualification.answers.map(({ key, label, value }) => <div key={key}>
          <dt dir="auto">{ui(label)}</dt>
          <dd dir="auto">{typeof value==='boolean' ? value?ui('Yes'):ui('No') : key===aduAppointmentKey ? String(value).replace('T',' ') : value}</dd>
        </div>)}</dl> : <p className="buyer-empty">{t('qualNoData')}</p>}
        <h3 className="buyer-qualification-comments-title">{t('qualNotes')}</h3>
        <BuyerLeadComments comments={notes.qualification.comments} date={date} empty={t('qualNotesEmpty')}/>
      </section>
      <section className="buyer-form-answers" aria-labelledby="buyer-comments-title">
        <h3 id="buyer-comments-title">{t('qualLeadNotes')}</h3>
        <BuyerLeadComments comments={notes.comments} date={date} empty={t('qualLeadEmpty')}/>
      </section>
    </> : <p className="buyer-empty" role="status">{ui("Loading lead details…")}</p>}
  </dialog>;
}

function BuyerLeadComments({ comments, date, empty }: {comments: BuyingLeadComments['comments']; date: ReturnType<typeof localizedDate>; empty: string}) {
  if (!comments.length) return <p className="buyer-empty">{empty}</p>;
  return <ul className="buyer-lead-notes">{comments.map(comment => <li key={comment.id}>
    <header>
      {comment.authorName && <strong dir="auto">{comment.authorName}</strong>}
      {comment.status && <Badge value={comment.status}>{statusLabel(comment.status)}</Badge>}
      <time dateTime={comment.createdAt}>{date.format(new Date(comment.createdAt))}</time>
    </header>
    <p dir="auto">{comment.body}</p>
  </li>)}</ul>;
}
