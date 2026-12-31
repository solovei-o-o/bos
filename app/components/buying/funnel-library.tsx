'use client';

import Image from 'next/image'
import {ui} from '../i18n/interface'
import { localPreviews, previewNotice } from './preview-links';
import { useEffect, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { api } from '../api';
import { useBuyerChannel, useBuyerPath } from './buyer-access';
import { aduFunnelLength, aduHostname, garageCampaignPath, garageVariants, type GarageCampaignCatalog, type GarageVariant } from '../../lib/garage-campaigns';

import {assistantPath} from '../../lib/assistant'
import {useLoad} from '../team/tools'
import {collections,previewSize,previewFor} from '../../lib/funnel-templates'
export function FunnelLibrary({onCreate}: {onCreate:(variant: GarageVariant)=>void}) {
  const channel = useBuyerChannel();
  const tools = useLoad<{studio:string[]}>(assistantPath+'?operation=tools');
  const path = useBuyerPath(garageCampaignPath);
  const [result, setResult] = useState<{path: string; catalog: GarageCampaignCatalog | null}>();
  const catalog = result?.path === path ? result.catalog : undefined;
  useEffect(() => {
    const controller = new AbortController();
    api<GarageCampaignCatalog>(path, {signal:controller.signal}).then(data => {
      if (!controller.signal.aborted) setResult({path, catalog: data});
    }).catch(() => { if (!controller.signal.aborted) setResult({path, catalog: null}); });
    return () => controller.abort();
  }, [path]);
  return <div className="buyer-library-collections">
    {catalog && localPreviews() && <p className="buyer-library-notice">{previewNotice}</p>}
    {catalog === null && <p role="alert">{ui("Could not load your advertising sources. Refresh the page to try again.")}</p>}
    {collections.map(({offer, title, funnels}) => {
      const domainAvailable = offer === 'adu' ? catalog?.aduDomain : catalog?.domains.length;
      const hasSource = catalog?.sources.some(source => (source.offer ?? 'garage') === offer);
      const consultationDomain = offer === 'garage' && channel?.id === 'google' ? catalog?.consultationDomain : null;
      return <section className="buyer-panel buyer-library" key={offer} aria-labelledby={'library-'+offer}>
        <header className="buyer-panel-heading"><h2 id={'library-'+offer}>{ui(title)}</h2></header>
        {catalog && (!hasSource || (!domainAvailable && !consultationDomain)) && <p className="buyer-library-notice">{ui('An active {0} traffic source and an advertising domain are required to create a campaign.',offer === 'adu' ? 'Group B' : 'Group A')}</p>}
        <div className="buyer-library-grid">{funnels.filter(funnel => funnel.variant !== 'consultation' || consultationDomain).map(({variant, title, description}) => {
          const length = aduFunnelLength(variant);
          const image = previewFor(variant);
          const preview = localPreviews() ? new URL(image, window.location.origin) : variant === 'consultation'
            ? new URL('/?preview=1', 'https://' + consultationDomain)
            : new URL(garageVariants[variant], 'https://' + (length ? aduHostname : 'workspace.invalid'));
          preview.searchParams.set('preview', '1');
          const canCreate = hasSource && (variant === 'consultation' ? consultationDomain : domainAvailable);
          return <article className="buyer-library-card" key={variant}>
            <a className="buyer-library-preview" href={preview.href} target="_blank" rel="noreferrer" aria-label={ui('Preview ')+ui(title)}>
              <Image unoptimized {...previewSize(variant)} src={image} alt={ui('Preview of ')+ui(title)} loading="lazy"/>
            </a>
            <div className="buyer-library-body"><h3>{ui(title)}</h3><p>{ui(description)}</p>
              <div className="buyer-library-actions"><a className="buyer-text-action" href={preview.href} target="_blank" rel="noreferrer">{ui("Open preview ")}<ArrowUpRight size={15} aria-hidden="true"/></a>
                {tools.data?.studio.includes(offer)&&<a className="buyer-text-action" href={'/crm?view=studio&project='+offer+'&template='+variant}>{ui('На основі цієї')}</a>}
                <button type="button" className="buyer-utility" disabled={!canCreate} onClick={()=>onCreate(variant)}>{ui("Create campaign")}</button></div>
              {variant === 'consultation' && <a className="buyer-text-action" href="/garage-funnel-previews/consultation-ad-copy.txt" download>{ui("Download Google ad copy")}</a>}
            </div>
          </article>;
        })}</div>
      </section>;
    })}
  </div>;
}
