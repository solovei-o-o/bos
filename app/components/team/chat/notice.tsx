'use client'
import {useChatClock} from './clock'
import {useState} from 'react'
import {List,Pin,PinOff} from 'lucide-react'
import type {Highlight} from '../../../lib/messenger'
import {t} from '../astra-text'
import {Modal} from '../tools'
import {pretty,previewText} from './common'

type Props={items:Highlight[];busy:boolean;jump:(id:string)=>void;unpin?:(m:Highlight)=>Promise<unknown>}
export function Notice({items,busy,jump,unpin}:Props){
  const {stamp}=useChatClock()
  const [expanded,open]=useState(false)
  const first=items[0]
  const visit=(m:Highlight)=>{open(false);requestAnimationFrame(()=>jump(m.id))}
  return <>
    <div className="im-notice-bar">
      <button type="button" onClick={()=>jump(first.id)} title={t('imJump')}><Pin size={16}/>
        <span><b>{t('imNotice')}</b><span dir="auto">{previewText(first.body)}</span></span>
      </button>
      <button type="button" className="ym-icon" aria-label={t('imHighlights')} title={t('imHighlights')}
        onClick={()=>open(true)}><List size={18}/>{items.length}</button>
    </div>
    {expanded&&<Modal title={t('imHighlights')} busy={busy} onClose={()=>open(false)}>
      <section className="im-bulletins">
        {items.map(m=><div key={m.id}>
          <button type="button" className="im-hit" onClick={()=>visit(m)}>
            <strong><bdi>{pretty(m.author)}</bdi><time>{stamp(m.at)}</time></strong>
            <span dir="auto">{previewText(m.body)}</span>
          </button>
          {unpin&&<button type="button" className="ym-icon" title={t('imWithdraw')} aria-label={t('imWithdraw')}
            disabled={busy} onClick={()=>{open(false);void unpin(m)}}><PinOff size={17}/></button>}
        </div>)}
      </section>
    </Modal>}
  </>
}
