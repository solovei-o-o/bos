'use client'

import {registerLanguages} from '../i18n/uk.ts'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Headphones, MicOff, RefreshCw, Square } from 'lucide-react'
import { jsonBody } from '../api'
import { useI18n } from '../i18n'
import { listenToBridge, type ListenRoute } from './live-browser-audio'
import { staffApi } from './api'
import type { Api } from './types'
import { date } from './ui'
import './live-call-monitor.css'

const path = '/api/leadgen/phone/live'
type Call = { id: string; extension: string; desk: string; operator: string | null; connected: boolean; phone: string | null; leadName: string | null }
type Directory = { available: boolean; calls: Call[] }
const copy = registerLanguages({
  en:{title:'Active calls', desk:'Desk', line:'Line', agent:'Agent', contact:'Calling', status:'Status', started:'Started', action:'Listen', connected:'In call', ringing:'Dialing',
    refresh:'Retry', automatic:'Auto-updating', loading:'Checking active calls…', empty:'No active browser calls.', unavailable:'Live calls are temporarily unavailable.',
    listen:'Listen live', stop:'Stop listening', connecting:'Connecting…', listening:'Listening · Microphone off',
    ended:'Listening ended.', failed:'Could not join this call. It may have ended.', play:'Play audio'},
  ru:{title:'Активные звонки', desk:'Деск', line:'Линия', agent:'Менеджер', contact:'Кому звонят', status:'Статус', started:'Начало', action:'Прослушивание', connected:'Разговор', ringing:'Дозвон',
    refresh:'Повторить', automatic:'Автообновление', loading:'Проверяем активные звонки…', empty:'В браузере сейчас нет активных звонков.', unavailable:'Активные звонки временно недоступны.',
    listen:'Слушать вживую', stop:'Остановить прослушивание', connecting:'Подключаемся…', listening:'Прослушивание · Микрофон выключен',
    ended:'Прослушивание завершено.', failed:'Подключение не удалось. Возможно, звонок уже завершился.', play:'Включить звук'},
  he:{title:'שיחות פעילות', desk:'דסק', line:'שלוחה', agent:'נציג', contact:'יעד השיחה', status:'מצב', started:'התחלה', action:'האזנה', connected:'בשיחה', ringing:'מחייג',
    refresh:'ניסיון חוזר', automatic:'עדכון אוטומטי', loading:'בודק שיחות פעילות…', empty:'אין שיחות פעילות בדפדפן.', unavailable:'שיחות פעילות אינן זמינות כרגע.',
    listen:'האזנה בזמן אמת', stop:'הפסקת האזנה', connecting:'מתחבר…', listening:'בהאזנה · המיקרופון כבוי',
    ended:'ההאזנה הסתיימה.', failed:'לא ניתן להצטרף לשיחה. ייתכן שהיא הסתיימה.', play:'השמעת שמע'},
})

export function LiveCallMonitor({apiClient=staffApi,fallback,readOnly=false}:{apiClient?:Api;fallback?:ReactNode;readOnly?:boolean}) {
  const w = copy[useI18n().locale]
  const [directory,setDirectory] = useState<Directory>()
  const [refresh,setRefresh] = useState(0)
  const [unavailable,setUnavailable] = useState(false)
  const [joined,setJoined] = useState<{id:string;phase:'connecting'|'listening'}>()
  const [message,setMessage] = useState<'ended'|'failed'>()
  const [audioBlocked,setAudioBlocked] = useState(false)
  const audio = useRef<HTMLAudioElement>(null)
  const listener = useRef<{id:string;controller:AbortController} | undefined>(undefined)
  const failures = useRef(0)

  function stop(reason?:'ended'|'failed') {
    const current = listener.current
    listener.current = undefined
    current?.controller.abort()
    setJoined(undefined)
    setAudioBlocked(false)
    setMessage(reason)
  }

  useEffect(()=>{
    const controller = new AbortController()
    let timer:ReturnType<typeof setTimeout>
    let running = false
    let paused = false
    let configured = true
    async function read() {
      clearTimeout(timer)
      if (running || paused || controller.signal.aborted || (document.hidden && !listener.current)) return
      running = true
      try {
        const next = await apiClient<Directory>(path,{signal:controller.signal})
        if (controller.signal.aborted) return
        failures.current = 0
        configured = next.available
        setDirectory(next)
        setUnavailable(false)
        if (listener.current && !next.calls.some(call=>call.id===listener.current?.id && call.connected)) stop('ended')
      } catch (error) {
        if (controller.signal.aborted) return
        setUnavailable(true)
        failures.current++
        const status = (error as {status?:number}).status
        if (status===401 || status===403) {
          setDirectory(undefined)
          paused=true
        }
        if (listener.current && (paused || failures.current>=2)) stop('ended')
      } finally {
        running = false
        if (!paused && !controller.signal.aborted && (!document.hidden || listener.current)) {
          const interval = document.hidden ? 6000 : 3500
          timer = setTimeout(read, configured ? Math.min(30000, interval * 2**Math.min(4, failures.current)) : 60000)
        }
      }
    }
    function resume() { if (!document.hidden) void read() }
    document.addEventListener('visibilitychange',resume)
    void read()
    return ()=>{
      controller.abort()
      clearTimeout(timer)
      document.removeEventListener('visibilitychange',resume)
    }
  },[apiClient,refresh])

  useEffect(()=>()=>listener.current?.controller.abort(),[])

  async function start(call:Call) {
    if (readOnly || !audio.current || listener.current) return
    const controller = new AbortController()
    listener.current = { id:call.id, controller }
    setMessage(undefined)
    setJoined({id:call.id,phase:'connecting'})
    const media = audio.current
    try {
      const route = await apiClient<ListenRoute>(path,{method:'POST',...jsonBody({id:call.id}),signal:controller.signal})
      await listenToBridge(route,media,controller.signal,{
        connected:()=>setJoined({id:call.id,phase:'listening'}),
        stopped:failed=>stop(failed?'failed':'ended'),
        audioBlocked:()=>setAudioBlocked(true),
      })
    } catch { if (!controller.signal.aborted) stop('failed') }
  }

  if (directory?.available === false && !unavailable) return fallback ?? null
  return <section className="sv-records live-call-monitor" aria-label={w.title}>
    <header>
      <h2>{w.title}{directory && !unavailable && <span className="live-call-count">{directory.calls.length}</span>}</h2>
      {unavailable ? <button type="button" onClick={()=>setRefresh(value=>value+1)}>
        <RefreshCw size={15} aria-hidden="true"/>{w.refresh}
      </button> : <span className="live-call-auto">{w.automatic}</span>}
    </header>
    {unavailable ? <p className="live-call-state" role="alert">{w.unavailable}</p> : !directory ?
      <p className="live-call-state" role="status">{w.loading}</p> : directory.calls.length === 0 ?
      <p className="live-call-state">{w.empty}</p> : <div className="sv-scroll"><table>
        <thead><tr>{[w.desk,w.line,w.agent,w.contact,w.status,w.started,...(readOnly ? [] : [w.action])].map(label=><th scope="col" key={label}>{label}</th>)}</tr></thead>
        <tbody>{directory.calls.map(call=><tr key={call.id}>
          <td>{call.desk}</td><td>{call.extension}</td><td>{call.operator??'—'}</td>
          <td className="live-call-contact">{call.leadName && <strong><bdi>{call.leadName}</bdi></strong>}
            {call.phone ? <bdi dir="ltr" className={call.leadName ? 'sv-subline' : undefined}>{call.phone}</bdi> : '—'}</td>
          <td>{call.connected?w.connected:w.ringing}</td>
          <td>{date(new Date(Number(call.id.split('.')[0])*1000).toISOString())}</td>
          {!readOnly && <td>{call.connected && <button type="button" disabled={!!joined || unavailable} onClick={()=>void start(call)}>
            <Headphones size={15} aria-hidden="true"/>{w.listen}
          </button>}</td>}
        </tr>)}</tbody>
      </table></div>}
    {!readOnly && <audio ref={audio} autoPlay hidden/>}
    {joined && <footer><span role="status"><MicOff size={16} aria-hidden="true"/>{joined.phase==='listening'?w.listening:w.connecting}</span>
      {audioBlocked && <button type="button" onClick={()=>void audio.current?.play().then(()=>setAudioBlocked(false)).catch(()=>{})}>{w.play}</button>}
      <button type="button" onClick={()=>stop()}><Square size={13} aria-hidden="true"/>{w.stop}</button>
    </footer>}
    {message && <p className="live-call-state" role="status">{w[message]}</p>}
  </section>
}
