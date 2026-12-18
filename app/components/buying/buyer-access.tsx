'use client';

import {fullWorkspace} from '../../lib/team-roles'
import {ui} from '../i18n/interface'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { api, jsonBody } from '../api';
import { Login } from '../auth/login';
import { readSession } from '../leadgen/api';
import { openLink,refresh } from '../team/tools';
import { buyingPath } from '../../lib/buying';
import { startPasswordTabFromLocation } from '../../lib/tab-session';

type Channel = { id: string; name: string };
type BuyerOption = { id: string; name: string; channels: string[] };
type Directory = { history?: boolean; channels: Channel[]; tracker?: boolean; buyers?: BuyerOption[]; preferredChannel?: string; consolidationBuyerId?: string };
type Scope = Directory & { personal?:boolean; buyerId: string; channel: string; libraryRequested?: boolean };
const BuyerScope = createContext<Scope>({ buyerId: '', channel: '', channels: [] });

function scopeParams(buyerId: string, channel: string) {
  const params = new URLSearchParams();
  if (buyerId) params.set('buyerId', buyerId);
  if (channel) params.set('channel', channel);
  return params.toString();
}
export function useBuyerPath(path: string) {
  const { buyerId, channel } = useContext(BuyerScope);
  const params = scopeParams(buyerId, channel);
  return params ? path + (path.includes('?') ? '&' : '?') + params : path;
}
export function useBuyerHistory() {
  const {history,channel,buyerId}=useContext(BuyerScope);
  return !!history && channel==='meta' && !buyerId;
}
export function useBuyerChannel() {
  const { channels, channel } = useContext(BuyerScope);
  return channels.find(item => item.id === channel);
}
export function useBuyerIsOwner() {
  return useContext(BuyerScope).buyers !== undefined;
}
export function BuyerFilters() {
  const { buyerId, buyers, channel, channels, personal } = useContext(BuyerScope)
  function change(value:string){
    const params=new URLSearchParams()
    params.set('view',new URLSearchParams(location.search).get('view')||'insights')
    if(value.startsWith('member/'))params.set('buyerId',value.slice(7))
    else if(value)params.set('channel',value)
    else params.set('personal','1')
    openLink('/buyer?'+params)
  }
  return <div className="buyer-filters">
    <label className="buyer-select"><select aria-label={ui("Channel or buyer")} value={buyerId?'member/'+buyerId:channel} onChange={e=>change(e.target.value)}>
      {channels.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
      {buyers?buyers.map(m=><option key={m.id} value={'member/'+m.id}>{m.name}</option>):personal&&<option value="">{ui("My sources")}</option>}
    </select><ChevronDown size={15}/></label>
  </div>
}

function ChannelGrants({ scope, onChange }: { scope: Scope; onChange: (scope: Scope) => void }) {
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  async function assign(buyer: BuyerOption, channel: Channel, assigned: boolean) {
    if (saving) return;
    setSaving(true); setMessage('');
    try {
      await api(buyingPath + '/channels/' + encodeURIComponent(channel.id) + '/members/' + encodeURIComponent(buyer.id), {
        method: 'PUT', ...jsonBody({ assigned }),
      });
      onChange({ ...scope, buyers: scope.buyers?.map(item => item.id !== buyer.id ? item : {
        ...item, channels: assigned ? [...item.channels, channel.id] : item.channels.filter(id => id !== channel.id),
      }) });
      setMessage(buyer.name + (assigned ? ui(' now has access to ') : ui(' was removed from ')) + channel.name + '.');
    } catch { setMessage(ui('Could not update this assignment. Refresh the page and try again.')); }
    finally { setSaving(false); }
  }
  async function consolidate() {
    if (saving || !scope.consolidationBuyerId) return;
    setSaving(true); setMessage('');
    try {
      await api(buyingPath + '/channels/meta/members/' + encodeURIComponent(scope.consolidationBuyerId), {
        method: 'PUT', ...jsonBody({action:'consolidate-legacy-meta-cabinets'}),
      });
      const directory=await api<Directory>(buyingPath+'/channels');
      onChange({...scope,...directory,consolidationBuyerId:directory.consolidationBuyerId});
      setMessage(ui('the channel lead now has the consolidated Meta workspace. Both former sign-ins are closed.'));
    } catch { setMessage(ui('Consolidation could not be verified. Refresh the directory before trying again.')); }
    finally { setSaving(false); }
  }
  return <main className="buyer-workspace buyer-directory" data-buyer-theme="dark">
    {!!scope.buyers?.length && !!scope.channels.length && <section className="buyer-assignments">
      <div className="buyer-table-scroll"><table className="buyer-table"><thead><tr><th scope="col">{ui("Buyer")}</th>{scope.channels.map(c => <th scope="col" key={c.id}>{c.name}</th>)}</tr></thead>
      <tbody>{scope.buyers.map(buyer => <tr key={buyer.id}><th scope="row">{buyer.name}</th>{scope.channels.map(c => <td key={c.id}>
        <input aria-label={buyer.name + ui(' access to ') + c.name} type="checkbox" checked={buyer.channels.includes(c.id)} disabled={saving}
          onChange={event => void assign(buyer, c, event.target.checked)}/>
      </td>)}</tr>)}</tbody></table></div>
      {scope.consolidationBuyerId && <details><summary>{ui("Consolidate the channel lead’s Meta workspace")}</summary>
        <p>{ui("Share the channel lead’s verified Facebook leads in Meta Ads and close the In-house Buying and Local Buying Head sign-ins. Their original CRM records stay available to the owner.")}</p>
        <button type="button" disabled={saving} onClick={()=>void consolidate()}>{ui("Apply Meta consolidation")}</button>
      </details>}
      {message && <p role="status">{message}</p>}
    </section>}
  </main>;
}

export function BuyerAccess({ children,personal }: { children: ReactNode; personal:boolean }) {
  const [attempt, setAttempt] = useState(0);
  const [scope, setScope] = useState<Scope>();
  const [error, setError] = useState(0);
  function retry() { setScope(undefined); setError(0); setAttempt(value => value + 1); }
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => { if (event.persisted) retry(); };
    window.addEventListener('pageshow', restore);
    return () => window.removeEventListener('pageshow', restore);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    startPasswordTabFromLocation();
    const params = new URLSearchParams(window.location.search);
    async function open() {
      const session = await readSession(signal);
      if (signal.aborted) return;
      if (fullWorkspace(session) && params.get('view')!=='channels') {
        await api(buyingPath + '/channels/provision', { signal, method: 'POST', ...jsonBody({}) });
      }
      const directory = await api<Directory>(buyingPath + '/channels', { signal });
      if (signal.aborted) return;
      let channel = params.get('channel') || '';
      const buyerId = params.get('buyerId') || '';
      if(!channel&&!buyerId&&(!personal||params.get('personal')!=='1')&&params.get('view')!=='channels'){
        channel=directory.channels.find(c=>c.id===directory.preferredChannel)?.id || directory.channels[0]?.id || ''
        if(channel){
          const url=new URL(location.href)
          url.searchParams.delete('personal')
          url.searchParams.set('channel',channel)
          history.replaceState(history.state,'',url)
        }
      }
      setScope({ personal,history:directory.history, channels: directory.channels, tracker: directory.tracker, consolidationBuyerId: session.appRole === 'owner' ? directory.consolidationBuyerId : undefined, buyers: fullWorkspace(session) ? directory.buyers : undefined,
        buyerId, channel, libraryRequested: params.get('view') === 'library' });
    }
    open().catch(cause => { if (!signal.aborted) setError(Number(cause?.status) || 503); });
    return () => controller.abort();
  }, [attempt,personal]);

  if (error === 401 || error === 403) return <Login denied={error === 403} unavailable={false} onRetry={retry} onSuccess={retry}/>;
  if (!scope) return <main className="buyer-workspace buyer-loading" data-buyer-theme="dark">
    {error ? <><p role="alert">{ui("Could not open this section.")}</p><button className="buyer-utility" onClick={retry}>{ui("Try again")}</button>
      <a className="buyer-utility" href="/crm">{ui("My day")}</a></> : <p role="status">{ui("Loading data…")}</p>}
  </main>;
  const invalidChannel = !!scope.channel && !scope.channels.some(item => item.id === scope.channel);
  const invalidBuyer = !!scope.buyerId && (!!scope.channel || !scope.buyers?.some(buyer => buyer.id === scope.buyerId));
  if(scope.buyers && new URLSearchParams(location.search).get('view')==='channels'){
    return <ChannelGrants scope={scope} onChange={next=>{setScope(next);refresh()}}/>
  }
  if(invalidChannel||invalidBuyer||(!scope.buyerId&&!scope.channel&&!personal)){
    return <section className="buyer-workspace buyer-loading" role="alert">
      <p>{ui("Channel unavailable.")}</p><a href="/buyer?view=insights&resetSource=1">{ui("Return to traffic")}</a>
    </section>
  }
  return <BuyerScope.Provider value={scope}>{children}</BuyerScope.Provider>;
}
