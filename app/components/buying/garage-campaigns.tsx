'use client';
import {record} from '../work-activity'

import Image from 'next/image'
import {usePrepared} from '../team/messenger-state'
import {WorkMenuButton} from '../work-menu/context'
import {useCopyText} from '../team/feedback'
import {openLink} from '../team/tools'
import {ChartNoAxesCombined,ClipboardPlus} from 'lucide-react'
import {ui} from '../i18n/interface'
import { localPreviews, previewNotice, linkForCampaign } from './preview-links';
import { ArrowUpRight, Check, Copy, Plus } from 'lucide-react';
import { useEffect, useEffectEvent, useState, type FormEvent } from 'react';
import { useBuyerChannel, useBuyerIsOwner, useBuyerPath } from './buyer-access';
import { MetaLeadDelivery } from './meta-lead-delivery';
import { api, jsonBody } from '../api';
import { variantNames, aduFunnelLength, chatgptPixelIdPattern, garageCampaignPath, garageGoogleAction, garageGoogleSource, type GarageCampaign, type GarageCampaignCatalog, type GarageVariant } from '../../lib/garage-campaigns';

export { variantNames } from '../../lib/garage-campaigns';

function domainsFor(catalog: GarageCampaignCatalog, variant: GarageVariant): string[] {
  if (variant === 'consultation') return catalog.consultationDomain ? [catalog.consultationDomain] : [];
  if (aduFunnelLength(variant)) return catalog.aduDomain ? [catalog.aduDomain] : [];
  return catalog.domains;
}

function conversionStatus(channel:string|undefined, campaign:GarageCampaign) {
  if (campaign.archivedAt || campaign.consultationDraft) return null;
  if (channel === 'chatgpt') return campaign.chatgptPixelId
    ? ui('ChatGPT Ads · Automatic lead tracking') : ui('Tracking off · Add a ChatGPT Ads pixel ID in Settings');
  if (channel === 'meta') {
    if (!campaign.metaPixelId) return ui('Tracking off · Add a Meta pixel ID in Settings');
    return campaign.hasMetaCredentials ? ui('Meta · Automatic leads via Conversions API') : ui('Meta · Check the Conversions API token in Settings');
  }
  if (channel === 'google') {
    const usesDefault = campaign.sourceId===garageGoogleSource && campaign.variant!=='consultation' && !aduFunnelLength(campaign.variant);
    return campaign.googleAdsDestination || usesDefault
      ? ui('Google Ads · Automatic submission tracking') : ui('Tracking off · Add a Google Ads action in Settings');
  }
  return null;
}

export function CampaignLink({ url, compact = false }: { url: string; compact?: boolean }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle');

  useEffect(() => {
    if (status !== 'copied') return;
    const id = window.setTimeout(() => setStatus('idle'), 2000);
    return () => window.clearTimeout(id);
  }, [status]);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      record('tracker.copied');
      setStatus('copied');
    } catch {
      setStatus('manual');
    }
  }

  return <div className="buyer-campaign-link">
    {!compact && <a href={url} target="_blank" rel="noopener noreferrer">{url}</a>}
    <button className="buyer-utility" type="button" aria-label={ui("Copy campaign link")} onClick={copyLink}>
      {status === 'copied' ? <Check size={15} aria-hidden="true"/> : <Copy size={15} aria-hidden="true"/>}
      {status === 'copied' ? ui('Copied') : ui('Copy')}
    </button>
    <span className="sr-only" role="status">{status === 'copied' ? ui('Campaign link copied.') : ''}</span>
    {status === 'manual' && <label>
      {ui("Copy this link manually")}
      <input readOnly dir="ltr" value={url} ref={input => { input?.focus(); input?.select(); }}/>
    </label>}
  </div>;
}

export function GarageCampaigns({ sourceIds, initialVariant, onInitialVariantConsumed }: { sourceIds: string[]; initialVariant?: GarageVariant; onInitialVariantConsumed?: () => void }) {
  const channel = useBuyerChannel();
  const copy=useCopyText();
  const owner = useBuyerIsOwner();
  const campaignPath = useBuyerPath(garageCampaignPath);
  const [catalog, setCatalog] = useState<GarageCampaignCatalog>();
  const [draft, setDraft] = useState<GarageCampaign>();
  const [version, setVersion] = useState(0);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'active' | 'archived' | 'all'>('active');
  const [sourceFilter, setSourceFilter] = useState('');
  const brief=usePrepared('campaigns')
  function createCampaign(catalog: GarageCampaignCatalog, name = '') {
    const source = catalog.sources.find(item => sourceIds.includes(item.id) && (item.offer === 'adu'
      ? !!catalog.aduDomain : !!catalog.domains.length || (channel?.id === 'google' && !!catalog.consultationDomain)));
    if (!source) { setMessage(ui('No active traffic source and advertising domain are available.')); return; }
    const variant = source.offer === 'adu' ? 'adu' : catalog.domains.length ? 'repair' : 'consultation';
    setDraft({id:crypto.randomUUID(), sourceId:source.id, name, hostname:domainsFor(catalog,variant)[0], variant,
      googleAdsDestination:null, metaPixelId:null, revision:0});
    setMessage('');
  }
  const openNewCampaign = useEffectEvent((data: GarageCampaignCatalog)=>createCampaign(data,brief?.title));
  const openLibraryVariant = useEffectEvent((catalog: GarageCampaignCatalog) => {
    if (!initialVariant) return;
    if (initialVariant === 'consultation' && channel?.id !== 'google') {
      setMessage(ui('Select Google Ads to create a Doorway Notes campaign.'));
      onInitialVariantConsumed?.();
      return;
    }
    const forAdu = !!aduFunnelLength(initialVariant);
    const first = catalog.sources.find(source => sourceIds.includes(source.id) && (source.offer === 'adu') === forAdu);
    const hostname = domainsFor(catalog, initialVariant)[0];
    if (first && hostname) {
      setDraft({id:crypto.randomUUID(),sourceId:first.id,name:'',hostname,variant:initialVariant,
        googleAdsDestination:null,metaPixelId:null,revision:0});
      setMessage('');
    } else setMessage(ui('No active {0} advertising source or domain is available.',forAdu?'Group B':'Group A'));
    onInitialVariantConsumed?.();
  });
  useEffect(() => {
    const controller = new AbortController();
    api<GarageCampaignCatalog>(campaignPath, {signal: controller.signal}).then(result => {
      if (controller.signal.aborted) return;
      setCatalog(result);
      const url = new URL(window.location.href);
      const requested = url.searchParams.get('editCampaign');
      if (requested && url.searchParams.get('view') === 'campaigns') {
        const campaign = result.campaigns.find(item => item.id === requested);
        url.searchParams.delete('editCampaign');
        window.history.replaceState(window.history.state, '', url);
        if (campaign && !(campaign.archivedAt && campaign.consultationDraft)) setDraft(campaign);
        else setMessage(ui('This campaign is unavailable for editing.'));
      } else if (url.searchParams.get('createCampaign') === '1') {
        url.searchParams.delete('createCampaign');
        window.history.replaceState(window.history.state, '', url);
        openNewCampaign(result);
      } else openLibraryVariant(result);
    }).catch(() => { if (!controller.signal.aborted) setMessage(ui('Could not load campaign settings.')); });
    return () => controller.abort();
  }, [version, campaignPath]);
  const sources = catalog?.sources.filter(source => sourceIds.includes(source.id)) ?? [];
  const campaigns = catalog?.campaigns.filter(campaign => sourceIds.includes(campaign.sourceId)) ?? [];
  const consultationAvailable = channel?.id === 'google' && !!catalog?.consultationDomain;
  const availableSources = sources.filter(source => source.offer === 'adu' ? catalog?.aduDomain : catalog?.domains.length || consultationAvailable);
  const visibleCampaigns = campaigns.filter(campaign => {
    const text = `${campaign.name} ${campaign.hostname} ${(campaign.landingVariants ?? [campaign.variant]).map(key => ui(variantNames[key])).join(' ')} ${sources.find(source => source.id === campaign.sourceId)?.name ?? ''}`.toLowerCase();
    return (status === 'all' || (status === 'archived') === !!campaign.archivedAt) &&
      (!sourceFilter || campaign.sourceId === sourceFilter) && text.includes(search.trim().toLowerCase());
  });
  const isAdu = !!draft && !!aduFunnelLength(draft.variant);
  const multipleAllowed = isAdu || channel?.id !== 'google';
  const isConsultation = draft?.variant === 'consultation';
  const selectedLandings = draft?.landingVariants ?? (draft ? [draft.variant] : []);
  const hasFormLander = selectedLandings.some(key => key !== 'chat');
  function toggleLanding(key: GarageVariant) {
    if (!draft) return;
    const selected = selectedLandings.includes(key)
      ? selectedLandings.filter(item => item !== key) : [...selectedLandings,key];
    if (selected.length) setDraft({...draft, variant:selected[0], landingVariants:selected});
  }
  const garageDefault = catalog?.domains.length ? 'repair' : 'consultation';
  function refresh() {
    setMessage(''); setDraft(undefined); setCatalog(undefined); setVersion(value => value + 1);
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || !catalog || busy) return;
    if (isConsultation && !consultationAvailable) {
      setMessage(ui('The Doorway Notes domain is unavailable. Refresh the campaign list.'));
      return;
    }
    const form = new FormData(event.currentTarget);
    const value = (field: string) => String(form.get(field) ?? '').trim();
    const googleId = value('googleConversionId');
    const googleLabel = value('googleConversionLabel');
    if (Boolean(googleId) !== Boolean(googleLabel)) {
      setMessage(ui('Enter both the Google Ads conversion ID and label, or leave both empty.')); return;
    }
    const googleAdsDestination = form.has('googleConversionId')
      ? (googleId ? googleId + '/' + googleLabel : null)
      : draft.googleAdsDestination;
    const googleInputs = ['customerId','actionId','clientId','clientSecret','refreshToken'] as const;
    const googleConfigured = googleInputs.some(field=>!!value(field)) || !!value('loginCustomerId');
    if (!isAdu && selectedLandings.length > 1 && (googleAdsDestination || googleConfigured)) {
      setMessage(ui('Choose one Group A landing page for a direct Google Ads final URL.')); return;
    }
    if (googleConfigured && (!googleAdsDestination || googleInputs.some(field=>!value(field)))) {
      setMessage(ui('Complete the Google Ads destination and all required offline fields.')); return;
    }
    if (value('metaAccessToken') && !value('metaPixelId')) {setMessage(ui('Enter the Meta pixel ID for this token.'));return;}
    const googleCredentials = googleConfigured ? {
      ...Object.fromEntries(googleInputs.map(field=>[field,value(field)])),loginCustomerId:value('loginCustomerId') || undefined,
    } : undefined;
    setBusy(true); setMessage('');
    try {
      const saved = await api<GarageCampaign>(campaignPath,{ method:'POST', ...jsonBody({
        id:draft.id,revision:draft.revision,googleCredentials,metaAccessToken:value('metaAccessToken') || undefined,sourceId: draft.revision ? draft.sourceId : value('sourceId'), name:value('name'), hostname:isConsultation ? catalog.consultationDomain : value('hostname'),
        ...(draft.consultationDraft ? {activateConsultation:true} : {}),
        variant:draft.variant, ...(multipleAllowed && !isConsultation ? {landingVariants:selectedLandings} : {}), googleAdsDestination,
        ...(form.has('chatgptPixelId') ? {chatgptPixelId:value('chatgptPixelId') || null} : {}),
        metaPixelId:isConsultation ? null : form.has('metaPixelId') ? value('metaPixelId') || null : draft.metaPixelId,
      }) });
      setCatalog({...catalog,campaigns:[...catalog.campaigns.filter(item => item.id !== saved.id),saved]});
      setDraft(undefined); setMessage(ui('Campaign saved.'));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : ui('Could not save campaign.'));
    } finally { setBusy(false); }
  }
  async function setArchived(campaign: GarageCampaign, archived: boolean) {
    if (!catalog || busy) return;
    setBusy(true); setMessage('');
    try {
      const saved = await api<GarageCampaign>(campaignPath, {method:'PATCH',...jsonBody({id:campaign.id,revision:campaign.revision,archived})});
      setCatalog({...catalog,campaigns:catalog.campaigns.map(item => item.id === saved.id ? saved : item)});
      setMessage(archived ? ui('Campaign archived.') : ui('Campaign restored.'));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : ui('Could not update campaign.'));
    } finally { setBusy(false); }
  }
  return <section className="buyer-panel buyer-garage" aria-labelledby="garage-title">
    <header className="buyer-panel-heading"><h2 id="garage-title">{ui("Advertising campaigns")}</h2>
      {!draft && !!availableSources.length && <button data-orbit="campaigns" type="button" className="buyer-utility buyer-primary-action" onClick={() => catalog && createCampaign(catalog)}><Plus size={16} aria-hidden="true"/>{ui("Create campaign")}</button>}
    </header>
    {catalog && localPreviews() && <p className="buyer-library-notice">{previewNotice}</p>}
    {message && <p role="status">{message} {message !== ui('Campaign saved.') && <button className="buyer-text-action" type="button" onClick={refresh}>{ui("Refresh list")}</button>}</p>}
    {!catalog && !message && <p role="status">{ui("Loading campaign settings…")}</p>}
    {catalog && !sources.length && <p>{ui("No active advertising source assigned in this project.")}</p>}
    {!!sources.length && !availableSources.length && <p>{ui("No advertising domains are connected yet.")}</p>}
    {draft && catalog && <form key={draft.id} onSubmit={save}><fieldset disabled={busy}>
      <legend>{draft.consultationDraft ? ui('Activate Doorway Notes campaign link') : draft.revision ? ui('Campaign settings') : ui('Create campaign')}</legend>
      <label>{ui("Campaign name")}<input name="name" defaultValue={draft.name} maxLength={120} required autoFocus/></label>
      <label>{ui("Traffic source")}<select aria-label={ui("Traffic source")} name="sourceId" value={draft.sourceId} disabled={!!draft.revision} onChange={event => {
        const source = availableSources.find(item => item.id === event.target.value);
        if (source) {
          const nextAdu = source.offer === 'adu';
          const variant = nextAdu === isAdu ? draft.variant : nextAdu ? 'adu' : garageDefault;
          setDraft({ ...draft, sourceId: source.id, hostname: domainsFor(catalog,variant)[0], variant, landingVariants:nextAdu === isAdu ? draft.landingVariants : [variant] });
        }
      }}>{(draft.revision ? sources : availableSources).map(s => <option value={s.id} key={s.id}>{s.name}</option>)}</select></label>
      {isConsultation ? <label>{ui("Doorway Notes domain")}<input name="hostname" readOnly value={catalog.consultationDomain ?? ''}/></label> :
      <label>{ui("Advertising domain")}<select aria-label={ui("Advertising domain")} name="hostname" value={domainsFor(catalog,draft.variant).includes(draft.hostname) ? draft.hostname : ''} required
        onChange={e => setDraft({ ...draft, hostname: e.target.value })}>
        <option value="" disabled>{ui("Select domain")}</option>{domainsFor(catalog,draft.variant).map(d => <option key={d}>{d}</option>)}</select></label>}
      {multipleAllowed && !isConsultation ? <fieldset className="buyer-lander-picker">
        <legend>{ui("Landing pages")}</legend>
        <p id="buyer-lander-hint">{ui("Choose one page for a direct link, or several to split new visitors evenly.")}</p>
        <div className="buyer-lander-options" aria-describedby="buyer-lander-hint">
          {(Object.keys(variantNames) as GarageVariant[]).filter(key => key !== 'consultation' && isAdu === !!aduFunnelLength(key)).map(key => {
            const checked = selectedLandings.includes(key);
            const length = aduFunnelLength(key);
            const preview = length ? '/adu-funnel-previews/' + length + '.jpg' : '/garage-funnel-previews/' + key + '.jpg';
            return <label className="buyer-lander-option" key={key}>
              <Image src={preview} alt="" width={360} height={160} loading="lazy" unoptimized/>
              <span>{ui(variantNames[key])}</span>
              <input type="checkbox" checked={checked} disabled={checked && selectedLandings.length === 1}
                onChange={() => toggleLanding(key)} aria-label={ui(variantNames[key])}/>
            </label>;
          })}
        </div>
      </fieldset> : <label>{ui("Landing page")}<select aria-label={ui("Landing page")} name="variant" value={draft.variant} onChange={e => {
        const variant = e.target.value as GarageVariant;
        const domains = domainsFor(catalog,variant);
        setDraft({ ...draft, variant, landingVariants: undefined, hostname: domains.includes(draft.hostname) ? draft.hostname : domains[0] });
      }}>
        {(Object.keys(variantNames) as GarageVariant[]).filter(key => {
          if (isConsultation && draft.revision) return key === 'consultation';
          if (key === 'consultation') return consultationAvailable && !isAdu && !draft.revision;
          if (!isAdu && !catalog.domains.length && !draft.revision) return false;
          return isAdu === !!aduFunnelLength(key);
        }).map(key =>
          <option key={key} value={key}>{ui(variantNames[key])}</option>)}</select></label>}
      {draft.consultationDraft && <p>{ui("Activate this draft to get its Doorway Notes advertising link.")}</p>}
      {selectedLandings.includes('chat') && channel && <p>{ui("Chat conversions require visitor consent and a service request accepted by Workspace bOS. Browser tags run when the visitor has the chat open or returns to it.")}</p>}
      {!isConsultation && channel?.id === 'chatgpt' && <>
        <label>{ui("ChatGPT Ads pixel ID (optional)")}<input name="chatgptPixelId" defaultValue={draft.chatgptPixelId ?? ''}
          autoComplete="off" spellCheck={false} pattern={chatgptPixelIdPattern.source} maxLength={128}/></label>
        <p>{ui("Copy the pixel ID from ChatGPT Ads Manager. A new lead sends a conversion after the visitor opts in to ad measurement.")}</p>
      </>}
      {(channel?.id === 'google' || (!channel && hasFormLander)) && <>
      <label>{ui("Google Ads conversion ID")}<input name="googleConversionId" defaultValue={draft.googleAdsDestination?.split('/')[0] ?? ''}
        placeholder="AW-000000000/template" pattern="AW-[0-9]{1,20}" maxLength={23} spellCheck={false}/></label>
      <label>{ui("Google Ads conversion label")}<input name="googleConversionLabel" defaultValue={draft.googleAdsDestination?.split('/')[1] ?? ''}
        placeholder="AbCdEf123" pattern={'[A-Za-z0-9_\\-]{1,100}'} maxLength={100} spellCheck={false}/></label>
      <p>{ui("We send one conversion to this Google Ads action when a new request is accepted with measurement consent.")}</p>
      </>}
      {!isConsultation && (channel?.id === 'google' || (!channel && hasFormLander)) && <>
      {!isAdu && draft.sourceId === garageGoogleSource &&
        <p>{ui("Group A Search uses ")}<code>{garageGoogleAction}</code>{ui(" by default. Enter another ID and label to use a different action for this campaign.")}</p>}
      <details><summary>{ui("Google Ads offline credentials")}{draft.hasGoogleCredentials ? ui(' · saved') : ''}</summary>
        <p>{ui("For server delivery, enter the submission action and OAuth credentials for this advertiser. Leave the fields empty to keep the saved credentials.")}</p>
        <label>{ui("Google Ads customer ID")}<input name="customerId" inputMode="numeric" pattern="[0-9]{10}" maxLength={10} placeholder={ui("10 digits")}/></label>
        <label>{ui("Offline conversion action ID")}<input name="actionId" inputMode="numeric" pattern="[0-9]{1,20}" maxLength={20}/></label>
        <label>{ui("Manager account ID (optional)")}<input name="loginCustomerId" inputMode="numeric" pattern="[0-9]{10}" maxLength={10}/></label>
        <label>{ui("OAuth client ID")}<input name="clientId" autoComplete="off" spellCheck={false} maxLength={4096}/></label>
        <label>{ui("OAuth client secret")}<input type="password" name="clientSecret" autoComplete="new-password" maxLength={4096}/></label>
        <label>{ui("OAuth refresh token")}<input type="password" name="refreshToken" autoComplete="new-password" maxLength={4096}/></label>
      </details></>}
      {!isConsultation && (channel?.id === 'meta' || (!channel && hasFormLander)) && <>
      <label>{ui("Meta pixel ID (optional)")}<input name="metaPixelId" defaultValue={draft.metaPixelId ?? ''}
        placeholder="000000000000000" inputMode="numeric" maxLength={20} pattern="[0-9]{5,20}"/></label>
      <label>{ui("Meta Conversions API token")}{draft.hasMetaCredentials ? ui(' · saved') : ''}<input name="metaAccessToken" type="password"
        autoComplete="new-password" maxLength={4096} placeholder={draft.hasMetaCredentials ? ui('Leave blank to keep the saved token') : ui('Token for this pixel')}/></label></>}
      <div className="buyer-garage-actions"><button className="buyer-utility" type="submit">{busy ? ui('Saving…') : draft.consultationDraft ? ui('Activate campaign link') : ui('Save campaign')}</button>
        <button className="buyer-utility" type="button" onClick={() => setDraft(undefined)}>{ui("Cancel")}</button></div>
    </fieldset></form>}
    {owner && channel?.id === 'meta' && draft?.revision && draft.metaPixelId && !isConsultation
      ? <MetaLeadDelivery key={draft.id + draft.metaPixelId} campaignId={draft.id} pixelId={draft.metaPixelId}/>
      : null}
    {!!campaigns.length && <div className="buyer-garage-filters">
      <label>{ui("Search campaigns")}<input value={search} onChange={event=>setSearch(event.target.value)} placeholder={ui("Name, domain or landing page")}/></label>
      <label>{ui("Status")}<select value={status} onChange={event=>setStatus(event.target.value as typeof status)}><option value="active">{campaigns.some(c => c.consultationDraft) ? ui('Unarchived') : ui('Active')}</option><option value="archived">{ui("Archived")}</option><option value="all">{ui("All")}</option></select></label>
      {sources.length > 1 && <label>{ui("Source")}<select value={sourceFilter} onChange={event=>setSourceFilter(event.target.value)}><option value="">{ui("All sources")}</option>{sources.map(source=><option key={source.id} value={source.id}>{source.name}</option>)}</select></label>}
    </div>}
    {!!campaigns.length && !visibleCampaigns.length && <p>{ui("No campaigns match these filters.")}</p>}
    {visibleCampaigns.map(campaign => {
      const settings = new URLSearchParams(window.location.search);
      settings.set('view', 'traffic'); settings.set('campaignId', campaign.id);
      settings.delete('createCampaign'); settings.delete('editCampaign');
      const landings = campaign.landingVariants ?? [campaign.variant];
      const url = catalog && domainsFor(catalog,campaign.variant).includes(campaign.hostname) ? linkForCampaign(campaign) : null;
      const tracking = url && conversionStatus(channel?.id,campaign);
      const insights=new URLSearchParams(settings);
      insights.set('view','insights');insights.delete('campaignId');insights.set('campaign',campaign.id);
      return <article key={campaign.id} data-work-record data-work-record-label={campaign.name}>
        <div className="buyer-campaign-identity"><strong>{campaign.name}</strong><p>{sources.find(s => s.id === campaign.sourceId)?.name}</p>
          <small>{landings.map(key => ui(variantNames[key])).join(' · ')}</small>
          {tracking && <p>{tracking}</p>}</div>
        {campaign.consultationDraft ? <span>{campaign.archivedAt ? ui('Archived draft') : ui('Draft · Ready to activate')}</span> :
          url ? <CampaignLink key={url} url={url}/> : <span>{ui("Domain offline · ")}{campaign.hostname}</span>}
        {!draft && <div className="buyer-garage-actions">
          <WorkMenuButton record name={campaign.name} items={[
            !campaign.consultationDraft&&{label:ui('Аналіз трафіку'),icon:ChartNoAxesCombined,run:()=>openLink('/buyer?'+insights)},
            {label:ui('Створити пов’язане завдання'),icon:ClipboardPlus,run:()=>openLink('/crm?view=plan&create=task&kind=campaign&record='+encodeURIComponent(campaign.id))},
            {label:ui('Скопіювати назву'),icon:Copy,run:()=>void copy(campaign.name)},
            url&&!campaign.consultationDraft&&!campaign.archivedAt?{label:ui('Скопіювати посилання'),icon:Copy,run:()=>void copy(url,()=>record('tracker.copied'))}:null,
          ]}/>
          {!campaign.consultationDraft && <a className="buyer-utility" href={'?'+settings}>{ui("Results ")}<ArrowUpRight size={15} aria-hidden="true"/></a>}{!(campaign.archivedAt && campaign.consultationDraft) && <button type="button" className="buyer-utility" disabled={busy} onClick={() => { setMessage(''); setDraft(campaign); }}>{campaign.consultationDraft ? ui('Review draft') : ui('Settings')}</button>}
          <button type="button" className="buyer-utility" disabled={busy} onClick={() => setArchived(campaign,!campaign.archivedAt)}>{campaign.archivedAt ? ui('Restore') : ui('Archive')}</button></div>}
      </article>;
    })}
  </section>;
}
