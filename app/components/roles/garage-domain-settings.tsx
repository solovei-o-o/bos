'use client';

import { useEffect, useState, type FormEvent } from 'react';
import {ui} from '../i18n/interface';
import { jsonBody } from '../api';
import { adminBase } from '../leadgen/api';
import type { Api } from '../leadgen/types';

type Domain = { hostname:string; active:boolean; revision:number };
const path = adminBase + '/technical/garage-domains';

export function GarageDomainSettings({apiClient}: {apiClient:Api}) {
  const [domains,setDomains] = useState<Domain[]>();
  const [version,setVersion] = useState(0);
  const [host,setHost] = useState('');
  const [verified,setVerified] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    apiClient<{domains:Domain[]}>(path,{signal:controller.signal}).then(data => {
      if (!controller.signal.aborted) setDomains(data.domains);
    }).catch(() => { if (!controller.signal.aborted) setError('Не вдалося завантажити рекламні домени.'); });
    return () => controller.abort();
  },[apiClient,version]);
  async function save(hostname: string, active: boolean) {
    if (!domains || busy) return;
    setBusy(true); setError('');
    try {
      const existing = domains.find(d => d.hostname === hostname);
      const result = await apiClient<Domain>(path,{method:'POST',...jsonBody({hostname,active,revision:existing?.revision ?? 0,verified:active && verified})});
      setDomains([...domains.filter(d => d.hostname !== hostname),result].sort((a,b) => a.hostname.localeCompare(b.hostname)));
      setHost(''); setVerified(false);
    } catch(e) { setError(e instanceof Error ? e.message : 'Не вдалося оновити домен.'); }
    finally { setBusy(false); }
  }
  function activate(e: FormEvent) { e.preventDefault(); void save(host.trim().toLowerCase(),true); }
  return <section className="lux-panel">
    <h2>{ui('Рекламні домени Group A')}</h2>
    <form onSubmit={activate} className="lg-form-body">
      <label>{ui('Зареєстрований домен .click')}<input dir="ltr" required name="hostname" value={host} onChange={event => {setHost(event.target.value);setVerified(false);}} placeholder="your-domain.click" maxLength={253}/></label>
      <label className="lg-checkbox"><input required type="checkbox" checked={verified} onChange={e => setVerified(e.target.checked)}/>
        {ui('Я перевірив право власності, DNS та доступ через HTTPS до трьох сторінок Group A на цьому домені.')}</label>
      <button type="submit" className="lux-secondary" disabled={busy || !domains}>{ui('Активувати домен')}</button>
    </form>
    {error && <p role="alert">{ui(error)} <button className="lux-secondary" type="button" onClick={() => {setError('');setVersion(v => v+1);}}>{ui('Оновити')}</button></p>}
    {domains?.map(d => <article className="lux-row" key={d.hostname}><strong>{d.hostname}</strong><span>{ui(d.active?'Активний':'Неактивний')}</span>
      {d.active ? <button disabled={busy} className="lux-secondary" type="button" onClick={() => void save(d.hostname,false)}>{ui('Вимкнути домен')}</button>
      : <button disabled={busy} className="lux-secondary" type="button" onClick={() => {setHost(d.hostname);setVerified(false);}}>{ui('Вибрати для повторної активації')}</button>}
    </article>)}
  </section>;
}
