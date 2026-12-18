'use client';

import { ExternalLink, Maximize2, Minimize2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {useBrowser} from '../use-browser'
import { aioTrackerApi, type AioTrackerSections } from '../../lib/aio-tracker';
import { startPasswordTabFromLocation } from '../../lib/tab-session';
import { api } from '../api';
import { Login } from '../auth/login';
import { useI18n } from '../i18n';
import './aio-tracker.css';

const copy = {
  uk:{back:'Трафік',dashboard:'Огляд',campaigns:'Кампанії',sources:'Джерела',destinations:'Призначення',navigation:'Розділи трекера',
    open:'Відкрити у новій вкладці',expand:'На весь екран',restore:'Вийти з повноекранного режиму',loading:'Відкриваємо трекер…',
    denied:'Доступ до цього трекера закрито.',error:'Не вдалося відкрити трекер.',retry:'Повторити'},
  en: { back: 'Traffic', dashboard: 'Dashboard', campaigns: 'Campaigns', sources: 'Sources', destinations: 'Destinations',
    navigation: 'Tracker sections', open: 'Open in new tab', expand: 'Full screen', restore: 'Exit full screen', loading: 'Opening tracker…',
    denied: 'You don’t have access to this tracker.', error: 'Could not open the tracker.', retry: 'Try again' },
  ru: { back: 'Трафик', dashboard: 'Обзор', campaigns: 'Кампании', sources: 'Источники', destinations: 'Назначения',
    navigation: 'Разделы трекера', open: 'Открыть в новой вкладке', expand: 'На весь экран', restore: 'Выйти из полного экрана', loading: 'Открываем трекер…',
    denied: 'У вас нет доступа к этому трекеру.', error: 'Не удалось открыть трекер.', retry: 'Повторить' },
  he: { back: 'תנועה', dashboard: 'סקירה', campaigns: 'קמפיינים', sources: 'מקורות', destinations: 'יעדים',
    navigation: 'מדורי הטראקר', open: 'פתיחה בכרטיסייה חדשה', expand: 'מסך מלא', restore: 'יציאה ממסך מלא', loading: 'פותח את הטראקר…',
    denied: 'אין לך גישה לטראקר הזה.', error: 'לא ניתן לפתוח את הטראקר.', retry: 'ניסיון חוזר' },
} as const;

export function BuyerTracker() {
  const { locale } = useI18n();
  const text = copy[locale];
  const [sections, setSections] = useState<AioTrackerSections>();
  const [error, setError] = useState(0);
  const [attempt, setAttempt] = useState(0);
  function refresh() { setSections(undefined); setError(0); setAttempt(value => value + 1); }
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => { if (event.persisted) refresh(); };
    window.addEventListener('pageshow', restore);
    return () => window.removeEventListener('pageshow', restore);
  }, []);
  useEffect(() => {
    startPasswordTabFromLocation();
    const controller = new AbortController();
    api<{sections: AioTrackerSections}>(aioTrackerApi, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setSections(result.sections); })
      .catch(cause => { if (!controller.signal.aborted) setError(Number(cause?.status) || 503); });
    return () => controller.abort();
  }, [attempt]);
  if (error === 401) return <Login denied={false} unavailable={false} onRetry={refresh} onSuccess={refresh}/>;
  return <main className="buyer-workspace aio-workspace" data-buyer-theme="dark">

    {sections ? <TrackerPanel sections={sections}/> : <div className="aio-message">
      {error ? <><p role="alert">{error === 403 ? text.denied : text.error}</p>
        {error !== 403 && <button type="button" className="buyer-utility" onClick={refresh}>{text.retry}</button>}</>
        : <p role="status">{text.loading}</p>}
    </div>}
  </main>;
}

function TrackerPanel({ sections }: { sections: AioTrackerSections }) {
  const text = copy[useI18n().locale];
  const [selected, setSelected] = useState<keyof AioTrackerSections>('dashboard');
  const panel = useRef<HTMLElement>(null);
  const [blocked,blockExpansion]=useState(false);
  const canExpand=useBrowser()&&document.fullscreenEnabled&&!blocked;
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    const changed = () => setExpanded(document.fullscreenElement === panel.current);
    document.addEventListener('fullscreenchange', changed);
    return () => document.removeEventListener('fullscreenchange', changed);
  }, []);
  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement === panel.current) await document.exitFullscreen();
      else await panel.current?.requestFullscreen();
    } catch { blockExpansion(true); }
  }
  return <section className="aio-panel" ref={panel} aria-label={text.navigation}>
    <div className="aio-tools">
      <nav aria-label={text.navigation}>{(Object.keys(sections) as (keyof AioTrackerSections)[]).map(key =>
        <button type="button" key={key} aria-current={selected === key ? 'page' : undefined} onClick={() => setSelected(key)}>{text[key]}</button>)}</nav>
      {canExpand && <button className="buyer-utility" type="button" onClick={toggleFullscreen}>
        {expanded ? <Minimize2 size={15} aria-hidden="true"/> : <Maximize2 size={15} aria-hidden="true"/>}{expanded ? text.restore : text.expand}
      </button>}
      <a className="buyer-utility" href={sections[selected]} target="_blank" rel="noopener noreferrer">{text.open}<ExternalLink size={15} aria-hidden="true"/></a>
    </div>
    <iframe title={text.navigation+' · '+text[selected]} src={sections[selected]} referrerPolicy="no-referrer"
      sandbox="allow-forms allow-scripts allow-same-origin" allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'"/>
  </section>;
}
