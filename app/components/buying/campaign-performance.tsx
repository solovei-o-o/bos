'use client';

import {ui,localizedNumber,localizedDate} from '../i18n/interface'
import { localPreviews, previewNotice, linkForCampaign } from './preview-links';

import { useEffect, useState } from 'react';
import { api } from '../api';
import { buyingPath } from '../../lib/buying';
import { ArrowUpRight, Plus, MousePointer2, Send, CircleCheck, BadgeCheck } from 'lucide-react';
import { garageCampaignPath, type GarageCampaignCatalog, type GarageVariant } from '../../lib/garage-campaigns';
import { CampaignLink, variantNames } from './garage-campaigns';
import { SalesFeedback } from './sales-feedback';
import { useBuyerChannel, useBuyerPath } from './buyer-access';

type Counts = { visits: number; submitted: number; confirmed: number; sold: number };
type Campaign = Counts & { id: string; name: string; soldFromSubmitted: number; confirmedFromSubmitted: number; confirmationRate: number | null };
const dimensions = { source: 'UTM source', medium: 'UTM medium', content: 'UTM content', device: 'Device' } as const;
type Dimension = keyof typeof dimensions;
type Report = {
  startDate: string; endDate: string; coverageStartedAt: string | null;
  campaigns: Campaign[];
  daily: (Counts & { date: string })[];
  landings?: (Counts & {campaignId: string; variant: GarageVariant | null; soldFromSubmitted: number; confirmedFromSubmitted: number; confirmationRate: number | null})[];
  breakdowns: Record<Dimension, { label: string; visits: number }[]>;
  recent: { leadId: string; campaignId: string; kind: 'submitted' | 'confirmed' | 'sold'; at: string }[];
};
const count = localizedNumber();
const percent = localizedNumber({ style: 'percent', maximumFractionDigits: 1 });
const day = localizedDate({ day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const timestamp = localizedDate({ day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
const dateLabel = (value: string) => day.format(new Date(value));

export function CampaignPerformance({onQuality}:{onQuality:()=>void}) {
  const channel = useBuyerChannel();
  const workspace = channel?.id === 'meta';
  const catalogPath = useBuyerPath(garageCampaignPath);
  const [loaded,setCatalog] = useState<{scope:string;catalog:GarageCampaignCatalog}>();
  const catalog=loaded?.scope===catalogPath?loaded.catalog:undefined;
  const [days, setDays] = useState(() => {
    const requested = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('days');
    return requested && (workspace ? ['1','7','14','30','90'] : ['7','30','90']).includes(requested) ? requested : workspace ? '7' : '30';
  });
  const [campaignId, setCampaignId] = useState(() => typeof window === 'undefined' ? '' : new URLSearchParams(window.location.search).get('campaignId') || '');
  useEffect(() => {
    const controller = new AbortController();
    api<GarageCampaignCatalog>(catalogPath, {signal:controller.signal}).then(data=>{
      if (!controller.signal.aborted) setCatalog({scope:catalogPath,catalog:data});
    }).catch(()=>{});
    return ()=>controller.abort();
  },[catalogPath]);
  function filter(nextDays: string, nextId:string) {
    setDays(nextDays); setCampaignId(nextId);
    const url = new URL(window.location.href);
    url.searchParams.set('view','traffic'); url.searchParams.set('days',nextDays);
    if (nextId) url.searchParams.set('campaignId',nextId); else url.searchParams.delete('campaignId');
    window.history.replaceState(window.history.state,'',url);
  }
  const [dimension, setDimension] = useState<Dimension>('source');
  const [choices, setChoices] = useState<Pick<Campaign, 'id' | 'name'>[]>([]);
  const [read, setRead] = useState<{ path: string; report?: Report }>();
  const [version, setVersion] = useState(0);
  const params = new URLSearchParams({ days });
  if (campaignId) params.set('campaignId', campaignId);
  const path = useBuyerPath(buyingPath + '/campaign-performance?' + params);
  useEffect(() => {
    const controller = new AbortController();
    api<Report>(path, { signal: controller.signal }).then(report => {
      if (controller.signal.aborted) return;
      if (!campaignId) setChoices(report.campaigns);
      setRead({ path, report });
    }).catch(() => { if (!controller.signal.aborted) setRead({ path }); });
    return () => controller.abort();
  }, [path, campaignId, version]);

  useEffect(() => {
    const refresh = () => { if (document.visibilityState === 'visible') setVersion(value => value + 1); };
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener('visibilitychange', refresh);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, []);

  const report = read?.path === path ? read.report : undefined;
  const rows = report?.campaigns.filter(item => !campaignId || item.id === campaignId) ?? [];
  const totals = rows.reduce((s, c) => ({
    visits: s.visits + c.visits, submitted: s.submitted + c.submitted, confirmed: s.confirmed + c.confirmed, sold: s.sold + c.sold,
  }), { visits: 0, submitted: 0, confirmed: 0, sold: 0 });
  const breakdown = report?.breakdowns[dimension] ?? [];
  const startOfCoverage = report?.coverageStartedAt?.slice(0, 10);
  const campaignNames = new Map([...choices, ...rows].map(item => [item.id, item.name]));
  const settingsQuery = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);
  settingsQuery.set('view', 'campaigns');
  settingsQuery.delete('editCampaign');
  const options = catalog?.campaigns ?? (choices.length ? choices : rows);
  const campaignLinks = new Map(catalog?.campaigns.filter(c => !c.consultationDraft && (
    catalog.domains.includes(c.hostname) || c.hostname === catalog.aduDomain || c.hostname === catalog.consultationDomain
  )).map(c => [c.id, linkForCampaign(c)]));
  const createQuery = new URLSearchParams(settingsQuery);
  createQuery.delete('campaignId'); createQuery.set('createCampaign','1');
  return <div className={'buyer-performance'+(workspace ? ' buyer-tracker' : '')}>
    {!!campaignLinks.size && catalog?.campaigns.some(c=>!c.target) && localPreviews() && <p className="buyer-library-notice">{previewNotice}</p>}
    <div className="buyer-report-filters">
      <label>{ui("Campaign")}<select data-orbit="traffic" aria-label={ui("Campaign")} value={campaignId} onChange={e => filter(days,e.target.value)}>
        <option value="">{ui("All campaigns")}</option>{options.map(c => <option value={c.id} key={c.id}>{c.name}</option>)}
      </select></label>
      {workspace ? <div className="buyer-date-presets" role="group" aria-label={ui("Reporting period")}>
        {['1','7','14','30','90'].map(dayCount=><button key={dayCount} type="button" aria-pressed={dayCount===days}
          onClick={()=>filter(dayCount,campaignId)}>{dayCount==='1' ? ui('Today') : ui('{0}d',dayCount)}</button>)}
      </div> : <label>{ui("Reporting period")}<select aria-label={ui("Reporting period")} value={days} onChange={e => filter(e.target.value,campaignId)}>
        <option value="7">{ui("Last 7 days")}</option><option value="30">{ui("Last 30 days")}</option><option value="90">{ui("Last 90 days")}</option>
      </select></label>}
      <div className="buyer-tracker-actions">{workspace && <a className="buyer-utility" href="#sales-feedback">{ui("Sales feedback")}</a>}
        <a className="buyer-utility buyer-primary-action" href={'?'+createQuery}><Plus size={16} aria-hidden="true"/>{ui("Create campaign")}</a></div>
    </div>
    {!report ? read?.path === path ? <div role="alert" className="buyer-empty">{ui("Could not load campaign traffic. ")}<button type="button" className="buyer-utility" onClick={() => { setRead(undefined); setVersion(v => v + 1); }}>{ui("Try again")}</button></div> :
      <p className="buyer-empty" role="status">{ui("Loading campaign traffic…")}</p> : <>
      <p className="buyer-report-period">{dateLabel(report.startDate)} – {dateLabel(report.endDate)} · UTC</p>
      <dl className="buyer-kpis buyer-report-kpis" aria-label={ui("Campaign activity totals")}>
        <div><dt>{workspace && <MousePointer2 size={16} aria-hidden="true"/>}{ui("Landing visits")}</dt><dd>{count.format(totals.visits)}<span>{ui("Recorded campaign arrivals")}</span></dd></div>
        <div><dt>{workspace && <Send size={16} aria-hidden="true"/>}{workspace ? ui("Landing leads") : ui("Submitted leads")}</dt><dd>{count.format(totals.submitted)}<span>{ui("Accepted by CRM in this period")}</span></dd></div>
        <div><dt>{workspace && <CircleCheck size={16} aria-hidden="true"/>}{workspace ? ui("Confirmed landing leads") : ui("Confirmed leads")}</dt><dd>{count.format(totals.confirmed)}<span>{ui("First confirmed by a manager in this period")}</span></dd></div>
        <div><dt>{workspace && <BadgeCheck size={16} aria-hidden="true"/>}{ui("Sold")}</dt><dd>{count.format(totals.sold)}<span>{ui("Landing sales closed in this period")}</span></dd></div>
      </dl>
      <p className="buyer-coverage">{report.coverageStartedAt
        ? ui('Campaign tracking began {0} UTC.',timestamp.format(new Date(report.coverageStartedAt)))
        : ui("Campaign activity is available from the start of tracking.")}
        {' '}<button type="button" className="buyer-text-action" onClick={onQuality}>{ui("Compare Sold across all sources and forms ")}<ArrowUpRight size={13} aria-hidden="true"/></button>
        {workspace && <> <a href="?channel=meta&view=leads">{ui("View all Meta leads, including Facebook forms")}</a></>}
      </p>
      <section className="buyer-panel"><header className="buyer-panel-heading"><div><h2>{ui("Campaign performance")}</h2><p>{ui("Sold counts sales closed in this period. Lead → Sold shows the share of leads submitted in this period that have since sold.")}</p></div></header>
        {rows.length ? <div className="buyer-table-scroll"><table className="buyer-table buyer-score-table"><thead><tr><th scope="col">{ui("Campaign")}</th><th scope="col">{ui("Visits")}</th><th scope="col">{ui("Submitted")}</th><th scope="col">{ui("Confirmed")}</th><th scope="col">{ui("Submission rate")}</th><th scope="col">{ui("Confirmation rate")}</th><th scope="col">{ui("Sold")}</th><th scope="col">{ui("Lead → Sold")}</th><th scope="col">{workspace ? ui("Campaign tools") : ui("Settings")}</th></tr></thead>
          <tbody>{rows.map(c => <tr key={c.id}><th scope="row"><button className="buyer-campaign-name" type="button" onClick={() => filter(days,c.id)}>{c.name}</button></th>
            <td data-label={ui("Visits")}>{count.format(c.visits)}</td><td data-label={ui("Submitted")}>{count.format(c.submitted)}</td><td data-label={ui("Confirmed")}>{count.format(c.confirmed)}</td>
            <td data-label={ui("Submission rate")}>{c.visits ? percent.format(c.submitted / c.visits) : '—'}</td><td data-label={ui("Confirmation rate")}>{c.confirmationRate === null ? '—' : percent.format(c.confirmationRate / 100)}<small>{count.format(c.confirmedFromSubmitted)} {ui("of ")}{count.format(c.submitted)} {ui("submitted")}</small></td>
            <td data-label={ui("Sold")}>{count.format(c.sold)}</td>
            <td data-label="Lead → Sold">{c.submitted ? percent.format(c.soldFromSubmitted/c.submitted) : '—'}<small>{count.format(c.soldFromSubmitted)} {ui("of ")}{count.format(c.submitted)} {ui("leads")}</small></td>
            <td><div className="buyer-report-tools">{campaignLinks.has(c.id) && <CampaignLink key={campaignLinks.get(c.id)} compact url={campaignLinks.get(c.id)!}/>}<a className="buyer-text-action" href={`?${settingsQuery}&editCampaign=${encodeURIComponent(c.id)}`} aria-label={`Settings for ${c.name}`}>{ui("Settings")}</a></div></td></tr>)}</tbody></table></div> :
          <p className="buyer-empty">{ui("No campaigns in this selection.")}</p>}
      </section>
      {workspace && <SalesFeedback params={params.toString()} version={version}/>}
      {workspace && !!report.landings?.length && <section className="buyer-panel buyer-landing-results">
        <header className="buyer-panel-heading"><div><h2>{ui("Landing page results")}</h2><p>{ui("Sales closed during this period and the conversion of leads received in this period, by page.")}</p></div></header>
        <div className="buyer-table-scroll"><table className="buyer-table"><thead><tr>
          <th scope="col">{ui("Landing page")}</th><th scope="col">{ui("Campaign")}</th><th scope="col">{ui("Visits")}</th><th scope="col">{ui("Leads")}</th><th scope="col">{ui("Confirmed")}</th><th scope="col">{ui("Confirmation rate")}</th><th scope="col">{ui("Sold")}</th><th scope="col">{ui("Lead → Sold")}</th>
        </tr></thead><tbody>{report.landings.map(row=><tr key={row.campaignId+':'+row.variant}>
          <th scope="row">{row.variant ? variantNames[row.variant]?ui(variantNames[row.variant]):ui('Landing page') : ui('Unattributed landing')}</th>
          <td><button type="button" className="buyer-campaign-name" onClick={()=>filter(days,row.campaignId)}>{campaignNames.get(row.campaignId) ?? row.campaignId} <ArrowUpRight size={12} aria-hidden="true"/></button></td>
          <td>{count.format(row.visits)}</td><td>{count.format(row.submitted)}</td><td>{count.format(row.confirmed)}</td>
          <td>{row.confirmationRate===null?'—':percent.format(row.confirmationRate/100)}</td>
          <td>{count.format(row.sold)}</td><td>{row.submitted ? percent.format(row.soldFromSubmitted/row.submitted) : '—'}<small>{count.format(row.soldFromSubmitted)} {ui("of ")}{count.format(row.submitted)} {ui("leads")}</small></td>
        </tr>)}</tbody></table></div>
      </section>}
      <div className="buyer-report-grid">
        <section className="buyer-panel"><header className="buyer-panel-heading"><h2>{ui("Daily activity")}</h2></header>
          {report.daily.length > 0 ? <div className="buyer-table-scroll buyer-report-daily" tabIndex={0} role="region" aria-label={ui("Daily counts by UTC date")}><table className="buyer-table">
            <thead><tr><th scope="col">{ui("Date (UTC)")}</th><th scope="col">{ui("Visits")}</th><th scope="col">{ui("Submitted")}</th><th scope="col">{ui("Confirmed")}</th><th scope="col">{ui("Sold")}</th></tr></thead>
            <tbody>{[...report.daily].sort((a, b) => b.date.localeCompare(a.date)).map(d => <tr key={d.date}><th scope="row">{dateLabel(d.date)}</th>
              <td>{d.visits === 0 && startOfCoverage && d.date.slice(0, 10) < startOfCoverage ? '—' : count.format(d.visits)}</td><td>{count.format(d.submitted)}</td><td>{count.format(d.confirmed)}</td><td>{count.format(d.sold)}</td></tr>)}</tbody>
          </table></div> : <p className="buyer-empty">{ui("No activity recorded in this period.")}</p>}
        </section>
        <section className="buyer-panel"><header className="buyer-panel-heading"><h2>{ui("Visit breakdown")}</h2>
          <select aria-label={ui("Break down visits by")} value={dimension} onChange={e => setDimension(e.target.value as Dimension)}>
            {(Object.keys(dimensions) as Dimension[]).map(k => <option value={k} key={k}>{ui(dimensions[k])}</option>)}
          </select></header>
          {breakdown.length > 0 ? <div className="buyer-table-scroll buyer-report-daily"><table className="buyer-table">
            <thead><tr><th scope="col">{ui(dimensions[dimension])}</th><th scope="col">{ui("Visits")}</th></tr></thead>
            <tbody>{breakdown.map(row => <tr key={row.label}><th scope="row">{row.label || ui('Unspecified')}</th><td>{count.format(row.visits)}</td></tr>)}</tbody></table></div> :
            <p className="buyer-empty">{ui("No visits recorded for this breakdown.")}</p>}
        </section>
      </div>
      <section className="buyer-panel"><header className="buyer-panel-heading"><h2>{workspace ? ui('Tracking events') : ui('Recent lead activity')}</h2>
        <button className="buyer-utility" type="button" onClick={() => { setRead(undefined); setVersion(v => v + 1); }}>{ui("Refresh")}</button></header>
        {report.recent.length > 0 ? <div className="buyer-table-scroll"><table className="buyer-table buyer-activity-table">
          <thead><tr><th scope="col">{ui("Time (UTC)")}</th><th scope="col">{ui("Event")}</th><th scope="col">{ui("Campaign")}</th><th scope="col">{ui("Lead ID")}</th></tr></thead>
          <tbody>{report.recent.map(event => <tr key={[event.campaignId, event.leadId, event.kind].join(':')}><th scope="row"><time dateTime={event.at}>{timestamp.format(new Date(event.at))}</time></th>
            <td><span className="buyer-status" data-state={event.kind === 'submitted' ? '' : 'Active'}>{event.kind === 'sold' ? ui('Sale closed') : event.kind === 'confirmed' ? ui('Manager confirmed') : ui('Lead submitted')}</span></td>
            <td>{campaignNames.get(event.campaignId) || event.campaignId}</td><td>{event.leadId}</td></tr>)}</tbody></table></div> :
          <p className="buyer-empty">{ui("No submissions, confirmations or sales in this selection.")}</p>}
      </section>
    </>}
  </div>;
}
