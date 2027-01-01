'use client';
import {ui,localizedNumber,localizedDate} from '../i18n/interface'
import {useFinanceNavigation} from '../traffic/use-finance-form'
import {usePanel} from '../team/panel'

import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Webhook, CalendarDays, ChartNoAxesCombined, ChevronDown, CircleCheck, ClipboardList, Filter, LayoutDashboard, Megaphone, Search, Users, Wallet, X } from 'lucide-react';
import { api } from '../api';
import { Login } from '../auth/login';
import { AddAccountLink } from '../auth/sign-out';
import './buyer-workspace.css';
import { buyingPath, buyingPeriodLabels, buyingPeriods, type BuyingCampaign, type BuyingDesk, type BuyingLeadStatus, type BuyingPeriod } from '../../lib/buying';
import { BuyerAccess, BuyerFilters, useBuyerChannel, useBuyerIsOwner, useBuyerPath } from './buyer-access';
import { PrimaryTools } from '../integrations/primary-tools';
import { BuyerZapier } from './buyer-zapier';
import { PortableCampaigns } from './portable-campaigns';
import { FunnelLibrary } from './funnel-library';
import type { GarageVariant } from '../../lib/garage-campaigns';
import { TrafficInsights } from './traffic-insights';
import { CampaignPerformance } from './campaign-performance';
import { BuyerLeads } from './buyer-leads';
import { BuyerFinancePanel } from './buyer-finance';

type View = 'insights' | 'library' | 'traffic' | 'overview' | 'campaigns' | 'quality' | 'leads' | 'finance' | 'tasks' | 'zapier';
const defaultPeriod: BuyingPeriod = 'all';
const allViews = [
  { id: 'overview', label: ui('Overview'), icon: LayoutDashboard },
  { id: 'traffic', label: ui('Campaign traffic'), icon: ChartNoAxesCombined },
  { id: 'insights', label: ui('Traffic analysis'), icon: Filter },
  { id: 'campaigns', label: ui('Campaigns'), icon: Megaphone },
  { id: 'library', label: ui('Funnel Library'), icon: LayoutDashboard },
  { id: 'quality', label: ui('Lead quality'), icon: ChartNoAxesCombined },
  { id: 'leads', label: ui('Leads'), icon: Users },
  { id: 'finance', label: ui('Finance'), icon: Wallet },
  { id: 'tasks', label: ui('Tasks'), icon: ClipboardList },
  { id: 'zapier', label: ui('Zapier'), icon: Webhook },
] as const;
const dollars = localizedNumber({ style: 'currency', currency: 'USD' });
const count = localizedNumber();
const dateLabel = localizedDate({ month: 'short', day: 'numeric', timeZone: 'UTC' });
const rangeLabel = localizedDate({ year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
const costPerLead = (spend: number | null, leads: number) => spend !== null && leads > 0 ? dollars.format(spend / leads) : '—';
const rate = (n: number, total: number) => total > 0 ? `${Math.round(100 * n / total)}%` : '—';
const humanStatus = (value: string) => ui(({done:'Completed',planned:'Planned',active:'In progress',blocked:'Blocked',in_progress:'In progress'} as Record<string,string>)[value]??value.replaceAll('_',' ')).replace(/^./, letter => letter.toUpperCase());
const saleRate=(n:number,total:number)=>n>0&&n/total<0.0001?'<0.01%':rate(n,total);
const formatDate = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : dateLabel.format(date);
};

export function BuyerWorkspace({personal,primaryDesk}:{personal:boolean;primaryDesk?:string}) {
  return <BuyerAccess personal={personal}><BuyerDashboard primaryDesk={primaryDesk}/></BuyerAccess>;
}

function BuyerDashboard({primaryDesk}:{primaryDesk?:string}) {
  const finance = useFinanceNavigation();
  const channel = useBuyerChannel();
  const owner = useBuyerIsOwner();
  const canLink = !owner && (!channel || channel.id === 'meta');
  const navigation = allViews.filter(item => canLink || item.id !== 'zapier');
  const [view, setView] = useState<View>(() => {
    const requested = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('view');
    return navigation.find(item => item.id === requested)?.id ?? 'insights';
  });
  function navigate(next: View) {
    if (view === 'finance' && next !== view && !finance.canLeave()) return;
    setView(next);
    const url = new URL(window.location.href);
    url.searchParams.set('view', next);
    url.hash = '';
    url.searchParams.delete('editCampaign');
    url.searchParams.delete('createCampaign');
    window.history.replaceState(window.history.state, '', url);
    if (next === 'overview') setPages({ leads: 1, tasks: 1 });
  }
  const [timeZone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
  const [period, setPeriod] = useState<BuyingPeriod>(defaultPeriod);
  const [project, setProject] = useState('');
  const [libraryVariant, setLibraryVariant] = useState<GarageVariant>();
  const [funnel, setFunnel] = useState('');
  const [source,setSource]=useState('');
  const [leadDates, setLeadDates] = useState({ from: '', to: '' });
  const [leadGeo, setLeadGeo] = useState('');
  const [area,setArea]=useState(''),[zipSort,setZipSort]=useState('')
  const [leadStatus, setLeadStatus] = useState<BuyingLeadStatus | ''>('');
  const [activeOnly, setActiveOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<BuyingCampaign>();
  const [pages, setPages] = useState({ leads: 1, tasks: 1 });
  const [loadVersion, setLoadVersion] = useState(0);
  const [data, setData] = useState<BuyingDesk>();
  const [read, setRead] = useState<{ query: string; status: number; today?: string }>();
  const dialog = useRef<HTMLDialogElement>(null);
  const params = new URLSearchParams({ period, project, timeZone, leadPage: String(pages.leads), taskPage: String(pages.tasks) });
  if (view === 'leads') {
    for (const [name, value] of Object.entries({ source, funnel, ...leadDates, area, zipSort, geo: leadGeo, status: leadStatus })) {
      if (value) params.set(name, value);
    }
  }
  const query = params.toString();
  const scopedPath = useBuyerPath(buyingPath + '?' + query);
  const requestKey = `${loadVersion}:${query}`;

  function firstLeadPage() {
    setPages(old => old.leads === 1 ? old : { ...old, leads: 1 });
  }

  function changeProject(value: string) {
    setProject(value);
    setSource('');
    setFunnel('');
    setLeadGeo('');setArea('');setZipSort('');
    setLeadStatus('');
    firstLeadPage();
  }

  function changePeriod(value: BuyingPeriod, clearLeadDates = false) {
    setPeriod(value);
    if (clearLeadDates) setLeadDates({ from: '', to: '' });
    else if (leadDates.from || leadDates.to) return;
    setFunnel('');
    firstLeadPage();
  }

  function clearLeadFilters() {
    changeProject('');
    changePeriod(defaultPeriod, true);
  }

  usePanel(view,()=>setLoadVersion(value=>value+1),finance.locked)

  function viewSales(sourceId:string,projectId:string,form=''){
    setSelected(undefined)
    changeProject(projectId)
    setLeadDates({from:'',to:''})
    setSource(sourceId)
    setFunnel(form)
    setLeadStatus('sold')
    navigate('leads')
  }


  useEffect(() => {
    const controller = new AbortController();
    api<BuyingDesk>(scopedPath, { signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return;
      const today = new Intl.DateTimeFormat('sv-SE', {
        timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
      }).format(new Date());
      setData(result);
      setRead({ query: requestKey, status: 200, today });
    }).catch(error => {
      if (controller.signal.aborted) return;
      const status = Number(error?.status) || 503;
      if (status === 401 || status === 403) setData(undefined);
      setRead({ query: requestKey, status });
    });
    return () => controller.abort();
  }, [scopedPath, requestKey, timeZone]);

  useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) {
        setData(undefined);
        setSelected(undefined);
        setLoadVersion(value => value + 1);
      }
    };
    window.addEventListener('pageshow', restore);
    return () => window.removeEventListener('pageshow', restore);
  }, []);

  useEffect(() => {
    if (selected && dialog.current && !dialog.current.open) dialog.current.showModal();
    if (!selected && dialog.current?.open) dialog.current.close();
  }, [selected]);

  const current = read?.query === requestKey;
  if (!data) {
    if (!current) return <main className="buyer-workspace buyer-loading" data-buyer-theme="dark" role="status">{ui("Loading data…")}</main>;
    if (read?.status === 401) return <Login denied={false} unavailable={false} onRetry={() => setLoadVersion(value => value + 1)} onSuccess={() => window.location.reload()}/>;
    return <main className="buyer-workspace buyer-loading" data-buyer-theme="dark">
      <p role="alert">{read?.status === 403 ? ui('This account does not have access to the buying workspace.') : ui('Could not load the buying workspace.')}</p>
      {read?.status !== 403 && <button className="buyer-utility" type="button" onClick={() => setLoadVersion(value => value + 1)}>{ui("Try again")}</button>}
      {read?.status === 403 && <AddAccountLink/>}
      {read?.status === 403 && <a className="buyer-utility" href="/buyer">{ui("Return to traffic")}</a>}

    </main>;
  }

  const scoped = data.campaigns;
  const visible = scoped.filter(campaign => (!activeOnly || campaign.status === 'Active') &&
    campaign.name.toLowerCase().includes(search.trim().toLowerCase()));
  const followUps = data.tasks.filter(task => task.status !== 'done').slice(0, 3);
  const dateRange = data.range.start === null ? ui('All time')
    : rangeLabel.formatRange(new Date(data.range.start), new Date(data.range.end));
  const totals = scoped.reduce((total, campaign) => {
    const metrics = campaign.metrics;
    return {
      spend: total.spend + (metrics.spend ?? 0),
      leads: total.leads + metrics.leads,
      valid: total.valid + metrics.valid,
      confirmed: total.confirmed + metrics.confirmed,
      sold: total.sold + metrics.sold,
    };
  }, { spend: 0, leads: 0, valid: 0, confirmed: 0, sold: 0 });
  const reportsSpend = scoped.some(campaign => campaign.metrics.spend !== null);
  const spendLeads = scoped.reduce((leads, campaign) => leads + (campaign.metrics.spend === null ? 0 : campaign.metrics.leads), 0);
  const metrics = [
    { label: ui('Spend'), value: reportsSpend ? dollars.format(totals.spend) : '—', detail: reportsSpend ? 'USD' : ui('No spend reported') },
    { label: ui('Leads'), value: count.format(totals.leads), detail: ui('Received by CRM') },
    { label: ui('Cost per lead'), value: costPerLead(reportsSpend ? totals.spend : null, spendLeads), detail: ui(reportsSpend ? 'Campaigns reporting spend' : 'Spend required') },
    { label: ui('Sold'), value: count.format(totals.sold), detail: totals.leads?ui('{0} of received leads',saleRate(totals.sold,totals.leads)):ui('No leads in period') },
    { label: ui('Confirmed'), value: count.format(totals.confirmed), detail: ui('{0} of leads',rate(totals.confirmed, totals.leads)) },
  ];
  const stages = [
    { label: ui('Received'), total: totals.leads },
    { label: ui('Valid'), total: totals.valid },
    { label: ui('Confirmed'), total: totals.confirmed },
    { label: ui('Sold'), total: totals.sold },
  ];

  return <div className="buyer-workspace" data-buyer-channel={channel?.id} data-buyer-theme="dark" data-buyer-accent="lavender">
    <div className="buyer-layout">
      <main className="buyer-main" id="buyer-main">
        <div className="buyer-heading">
          <BuyerFilters/>
          {view !== 'zapier' && view !== 'insights' && view !== 'traffic' && view !== 'tasks' && view !== 'leads' && view !== 'finance' && view !== 'library' && <div className="buyer-filters">
            <div className="buyer-select">
              <select aria-label={ui("Project")} value={project} onChange={event => changeProject(event.target.value)}>
                <option value="">{ui("All projects")}</option>{data.projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
              <ChevronDown size={15} aria-hidden="true"/>
            </div>
            <div className="buyer-select buyer-select-date">
              <CalendarDays size={16} aria-hidden="true"/>
              <select aria-label={ui("Reporting period")} value={period} onChange={event => changePeriod(event.target.value as BuyingPeriod)}>
                {buyingPeriods.map(value => <option key={value} value={value}>{ui(buyingPeriodLabels[value])}</option>)}
              </select>
              <ChevronDown size={15} aria-hidden="true"/>
            </div>
          </div>}
        </div>

        {view === 'zapier' && canLink ? (primaryDesk?<PrimaryTools origin={primaryDesk} mode="buyer"/>:<BuyerZapier/>) : view === 'finance' ? <BuyerFinancePanel deviceZone={timeZone} onFormState={finance.setState} onSpendChanged={() => setLoadVersion(value => value + 1)}/>
        : view === 'library' ? <FunnelLibrary onCreate={variant => { changeProject(''); setLibraryVariant(variant); navigate('campaigns'); }}/>
        : view === 'insights' ? <TrafficInsights/>
        : view === 'traffic' ? <CampaignPerformance onQuality={()=>{clearLeadFilters();navigate('quality')}}/> : view === 'leads' ? <section className="buyer-panel" aria-labelledby="buyer-lead-register">
          <header className="buyer-panel-heading"><h2 id="buyer-lead-register">{ui("Received leads")}</h2></header>
          <BuyerLeads
            desk={data}
            timeZone={timeZone}
            project={project}
            onProjectChange={changeProject}
            period={period}
            onPeriodChange={value => changePeriod(value, true)}
            dates={leadDates}
            onDatesChange={dates => { setLeadDates(dates); setFunnel(''); firstLeadPage(); }}
            source={source}
            onSourceChange={value=>{setSource(value);setFunnel('');firstLeadPage()}}
            funnel={funnel}
            onFunnelChange={value => { setFunnel(value); firstLeadPage(); }}
            area={area} zipSort={zipSort}
            onAreaChange={value=>{setArea(value);setLeadGeo('');firstLeadPage()}}
            onZipSort={value=>{setZipSort(value);firstLeadPage()}}
            geo={leadGeo}
            onGeoChange={value => { setLeadGeo(value); firstLeadPage(); }}
            status={leadStatus}
            onStatusChange={value => { setLeadStatus(value); firstLeadPage(); }}
            onReset={clearLeadFilters}
            loading={!current}
            failed={current && read?.status !== 200}
            retry={() => setLoadVersion(value => value + 1)}
            pagination={<BuyerPagination page={data.page.leads} more={data.page.moreLeads} move={page => setPages(old => ({ ...old, leads: page }))}/>}
          />
        </section> : !current ? <p className="buyer-empty" role="status">{ui("Updating workspace…")}</p>
        : read?.status !== 200 ? <div className="buyer-empty">
          <p role="alert">{ui("Could not load the buying workspace.")}</p>
          <button type="button" className="buyer-utility" onClick={() => setLoadVersion(value => value + 1)}>{ui("Try again")}</button>
        </div> : <>
        {view !== 'tasks' && <dl className="buyer-kpis buyer-acquisition" aria-label={ui("Campaign totals")}>
          {metrics.map(metric => <div key={metric.label}>
            <dt>{metric.label}</dt><dd>{metric.value}<span>{metric.detail}</span></dd>
          </div>)}
        </dl>}

        <div className="buyer-content" data-view={view}>
          {view === 'campaigns' && <PortableCampaigns key={project} sourceIds={scoped.map(source=>source.id)} filtered={!!(project||source||funnel)}/>}
          {(view === 'overview' || view === 'campaigns') && <section className="buyer-panel buyer-register" aria-labelledby="buyer-campaigns">
            <header className="buyer-panel-heading">
              <div><h2 id="buyer-campaigns">{ui("Traffic sources")}</h2>
                <p>{ui('Sources · {0}',visible.length)}</p></div>
              {view === 'overview' && <button type="button" className="buyer-text-action" onClick={() => navigate('campaigns')}>{ui("View all ")}<ArrowUpRight size={15} aria-hidden="true"/></button>}
            </header>
            <div className="buyer-register-tools">
              <label className="buyer-search"><Search size={16} aria-hidden="true"/>
                <input aria-label={ui("Search sources")} placeholder={ui("Search sources")} value={search} onChange={event => setSearch(event.target.value)}/>
              </label>
              <button type="button" className="buyer-utility" aria-pressed={activeOnly} onClick={() => setActiveOnly(!activeOnly)}>
                <Filter size={15} aria-hidden="true"/>{ui(" Active only")}
              </button>
            </div>
            {visible.length ? <div className="buyer-table-scroll"><table className="buyer-table">
              <thead><tr><th scope="col">{ui("Source")}</th><th scope="col">{ui("Status")}</th><th scope="col">{ui("Leads")}</th><th scope="col">{ui("Confirmed")}</th><th scope="col">{ui("Sold")}</th><th scope="col">{ui("Lead → Sold")}</th><th scope="col">{ui("CPL")}</th></tr></thead>
              <tbody>{visible.map(campaign => {
                const { spend, leads, confirmed, sold } = campaign.metrics;
                return <tr key={campaign.id}>
                  <th scope="row"><button className="buyer-campaign-name" type="button" onClick={() => setSelected(campaign)}>{campaign.name}</button>
                    <small>{campaign.project}</small></th>
                  <td><span className="buyer-status" data-state={campaign.status}>{campaign.status}</span></td>
                  <td>{count.format(leads)}</td><td>{count.format(confirmed)}</td>
                  <td>{sold?<button type="button" className="buyer-sold-link" aria-label={ui('Sold leads for {0}',campaign.name+' · '+campaign.project)}
                    onClick={()=>viewSales(campaign.id,campaign.projectId)}>{count.format(sold)} <ArrowUpRight size={13} aria-hidden="true"/></button>:0}</td>
                  <td>{saleRate(sold,leads)}</td><td>{costPerLead(spend, leads)}</td>
                </tr>;
              })}</tbody>
            </table></div> : <p className="buyer-empty" role="status">{ui("No traffic sources match these filters.")}</p>}
          </section>}

          {view==='quality'&&<section className="buyer-panel buyer-origin-report" aria-labelledby="origin-title">
            <header className="buyer-panel-heading"><div><h2 id="origin-title">{ui("Sold by source and funnel")}</h2>
              <p>{ui("Leads received in this period, including sales closed later. Select a Sold count to open those leads.")}</p></div></header>
            {data.origins.length?<div className="buyer-table-scroll"><table className="buyer-table">
              <thead><tr>{['Source / desk','Funnel','Leads','Valid','Confirmed','Sold','Lead → Sold'].map(text=><th key={text} scope="col">{ui(text)}</th>)}</tr></thead>
              <tbody>{data.origins.map(r=><tr key={JSON.stringify([r.projectId,r.sourceId,r.id])}>
                <th scope="row">{r.source}<small>{r.project}</small></th>
                <td>{r.label}{r.id.startsWith('form:')&&r.label!=='Form '+r.id.slice(5)&&<small>{ui("Form ")}{r.id.slice(5)}</small>}</td>
                <td>{count.format(r.total)}</td><td>{count.format(r.valid)}</td><td>{count.format(r.confirmed)}</td>
                <td>{r.sold?<button type="button" className="buyer-sold-link" onClick={()=>viewSales(r.sourceId,r.projectId,r.id)}
                  aria-label={`Sold leads for ${r.source} · ${r.project} · ${r.label}`}>{count.format(r.sold)} <ArrowUpRight size={13} aria-hidden="true"/></button>:0}</td>
                <td><strong>{saleRate(r.sold,r.total)}</strong></td>
              </tr>)}</tbody>
            </table></div>:<p className="buyer-empty">{ui("No leads in this period.")}</p>}
          </section>}

          {(view === 'overview' || view === 'quality') && <section className="buyer-panel buyer-quality" aria-labelledby="buyer-funnel-title">
            <header className="buyer-panel-heading"><div><h2 id="buyer-funnel-title">{ui("Lead funnel")}</h2><p>{ui("Share of all received leads")}</p></div><CircleCheck size={20} aria-hidden="true"/></header>
            <div className="buyer-funnel">{stages.map((stage, index) => <div className="buyer-funnel-stage" key={stage.label}>
              <span>{stage.label}</span><span className="buyer-track" aria-hidden="true"><span style={{ width: totals.leads ? rate(stage.total, totals.leads) : '0%' }} data-stage={index}/></span>
              <strong>{count.format(stage.total)}</strong><span>{rate(stage.total, totals.leads)}</span>
            </div>)}</div>
          </section>}

          {(view === 'overview' || view === 'quality') && <aside className="buyer-panel buyer-followups" aria-labelledby="buyer-followups">
            <header className="buyer-panel-heading"><h2 id="buyer-followups">{ui("Follow-ups")}</h2>
              <button type="button" className="buyer-text-action" onClick={() => navigate('tasks')}>{ui("All tasks")}</button></header>
            {followUps.length ? <ul>{followUps.map(task => <li key={task.id}>
              <span className="buyer-due" data-today={task.due === read?.today}>{formatDate(task.due)}</span>
              <strong>{task.title}</strong><p>{task.detail}</p>
            </li>)}</ul> : <p className="buyer-empty">{ui("No open follow-ups.")}</p>}
          </aside>}

          {view === 'tasks' && <section className="buyer-panel" aria-labelledby="buyer-task-register">
            <header className="buyer-panel-heading"><h2 id="buyer-task-register">{ui("Assigned tasks")}</h2></header>
            {data.tasks.length ? <div className="buyer-table-scroll"><table className="buyer-table buyer-records">
              <thead><tr><th scope="col">{ui("Task")}</th><th scope="col">{ui("Team")}</th><th scope="col">{ui("Due")}</th><th scope="col">{ui("Status")}</th></tr></thead>
              <tbody>{data.tasks.map(task => <tr key={task.id}>
                <th scope="row">{task.title}<small>{task.detail}</small></th><td>{task.channel}</td>
                <td>{formatDate(task.due)}</td><td>{humanStatus(task.status)}</td>
              </tr>)}</tbody>
            </table></div> : <p className="buyer-empty">{ui("No tasks assigned in this scope.")}</p>}
            <BuyerPagination page={data.page.tasks} more={data.page.moreTasks} move={page => setPages(old => ({ ...old, tasks: page }))}/>
          </section>}
        </div>
        {view !== 'tasks' && <footer className="buyer-footer"><span>{dateRange}</span>{data.range.start !== null && <span>{ui("Local time")}</span>}</footer>}
        </>}
      </main>
    </div>

    <dialog className="buyer-dialog" ref={dialog} aria-labelledby="buyer-detail" onClose={() => setSelected(undefined)}>
      {selected && <>
        <header className="buyer-panel-heading"><div><p>{selected.project}</p><h2 id="buyer-detail">{selected.name}</h2></div>
          <button type="button" className="buyer-icon" aria-label={ui("Close campaign")} onClick={() => dialog.current?.close()}><X size={18}/></button>
        </header>
        <dl className="buyer-details">
          <div><dt>{ui("Status")}</dt><dd><span className="buyer-status" data-state={selected.status}>{selected.status}</span></dd></div>
          <div><dt>{ui("Team")}</dt><dd>{selected.channel}</dd></div>
          <div><dt>{ui("Leads received")}</dt><dd>{count.format(selected.metrics.leads)}</dd></div>
          <div><dt>{ui("Valid leads")}</dt><dd>{count.format(selected.metrics.valid)}</dd></div>
          <div><dt>{ui("Confirmed leads")}</dt><dd>{count.format(selected.metrics.confirmed)}</dd></div>
          <div><dt>{ui("Sold")}</dt><dd>{count.format(selected.metrics.sold)} · {saleRate(selected.metrics.sold,selected.metrics.leads)}</dd></div>
          <div><dt>{ui("Cost per lead")}</dt><dd>{costPerLead(selected.metrics.spend, selected.metrics.leads)}</dd></div>
        </dl>
      </>}
    </dialog>
  </div>;
}

function BuyerPagination({ page, more, move }: { page: number; more: boolean; move: (page: number) => void }) {
  if (page === 1 && !more) return null;
  return <nav className="buyer-pager" aria-label={ui("Results pages")}>
    <button className="buyer-utility" type="button" disabled={page <= 1} onClick={() => move(page - 1)}>{ui("Previous")}</button>
    <span>{ui("Page ")}{page}</span>
    <button className="buyer-utility" type="button" disabled={!more} onClick={() => move(page + 1)}>{ui("Next")}</button>
  </nav>;
}
