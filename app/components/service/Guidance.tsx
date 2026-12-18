import {Check,Monitor,Smartphone} from 'lucide-react'
import type {GuideTopic,Mirror,Signal,Words} from './types'
import {useTerms} from './common'

const labels=(w:Words):Record<string,string>=>({
  upload:w('Додати файл','Добавить файл','Upload','העלאה'),
  'file-input':w('Вибір файла','Выбор файла','Choose file','בחירת קובץ'),
  watch:w('Зірочка','Звёздочка','Watch star','כוכב מעקב'),
  'chart-type':w('Тип графіка','Вид графика','Chart type','סוג הגרף'),
  books:w('Вибір рахунку','Выбор счёта','Account menu','תפריט חשבונות'),
  'book-terminal':w('До ринків','К рынкам','Go to markets','לשווקים'),
  'lab-play':w('Запуск вправи','Запуск задания','Play exercise','הפעלת תרגיל'),
  'find-symbol':w('Пошук активу','Поиск актива','Find instrument','חיפוש נכס')
})
const anchors=Object.keys(labels(s=>s))
export const buttonName=(w:Words,k:string)=>labels(w)[k]
export function locate(name:string,anchor?:string){
  const root=document.querySelector<HTMLElement>('.bs-guest .bs-room')
  if(!root)return
  const attr=anchor?'bs':'guide'
  return [...root.querySelectorAll<HTMLElement>('[data-'+attr+']')].find(el=>el.dataset[attr]===(anchor||name)&&el.getClientRects().length)
}
// Only navigation type and coarse layout. Never read content, form values,
// file metadata, account data, pixels or messages for a guidance preview.
export function visibleLayout(trade:boolean):Mirror|undefined{
  const panel=document.querySelector<HTMLElement>('.bs-guest .bs-room')
  if(!panel||document.hidden)return
  const base=panel.getBoundingClientRect()
  if(base.width<1||base.height<1)return
  const left=Math.max(base.left,0),top=Math.max(base.top,0)
  const width=Math.min(innerWidth,base.right)-left,height=Math.min(innerHeight,base.bottom)-top
  if(width<70||height<70)return
  const blocks:Mirror['blocks']=[],seen=new Set<string>()
  const routes=trade?['home','messages','documents','decisions','terminal','portfolio','orders','ledger','alerts','payments','activity','bonds','accounts','watchlist','lab']:['home','messages','documents','decisions']
  const safe=trade?anchors:['upload','file-input']
  for(const el of panel.querySelectorAll<HTMLElement>('[data-guide],[data-bs]')){
    const label=el.dataset.guide||el.dataset.bs||''
    if(!(el.dataset.guide?routes:safe).includes(label)||seen.has(label))continue
    const rect=el.getBoundingClientRect()
    const x=Math.max(0,Math.round((rect.left-left)*100/width)),y=Math.max(0,Math.round((rect.top-top)*100/height))
    const dx=Math.min(100,Math.round((rect.right-left)*100/width))-x,dy=Math.min(100,Math.round((rect.bottom-top)*100/height))-y
    if(dx<1||dy<1)continue
    const at=document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2)
    if(!at||!el.contains(at))continue
    seen.add(label);blocks.push([label,x,y,dx,dy])
    if(blocks.length===24)break
  }
  return {narrow:width<590,blocks}
}
export function GuideView({x,focus}:{x:Signal;focus:(target:GuideTopic,anchor?:string)=>void}){
  const {w,title}=useTerms()
  const preview=x.preview,here=x.surface
  const names:Record<string,string>={...title,...labels(w)}
  if(!preview||!here)return <small>{w('Очікуємо доступний розділ','Ожидаем открытый раздел','Waiting for a shareable view','המתנה לתצוגה משותפת')}</small>
  return <section className="bc-mirror" data-bs="guide-map">
    <div className="bc-mirror-screen" dir="ltr" data-phone={preview.narrow} aria-hidden="true">
      {preview.blocks.map(([k,x0,y0,dx,dy],index)=><i key={k} style={{top:y0+'%',left:x0+'%',width:dx+'%',height:dy+'%'}}
        data-lit={x.focus?.anchor===k||!x.focus?.anchor&&x.focus?.target===k}>{index+1}</i>)}
    </div>
    <div className="bs-compact">
      <b className="bs-row">{preview.narrow?<Smartphone size={14}/>:<Monitor size={14}/>}{title[here]}</b>
      <small>{w('Лише видимі кнопки. Вкажіть наступний крок.','Только видимые кнопки. Укажите следующий шаг.','Visible controls only. Point out the next step.','כפתורים גלויים בלבד. אפשר לסמן את הצעד הבא.')}</small>
      <div className="bs-row">
        {preview.blocks.map(([k],i)=><button type="button" key={k} data-bs={'hint-'+k}
          aria-pressed={(x.focus?.anchor??x.focus?.target)===k} onClick={()=>anchors.includes(k)?focus(here,k):focus(k as GuideTopic)}>
          {i+1} · {names[k]}</button>)}
      </div>
      {x.focus&&x.focus.id===x.followed&&<small className="bs-good bs-row" data-bs="followed">
        <Check size={14}/>{w('Підказку переглянуто','Подсказка просмотрена','Hint viewed','ההנחיה נצפתה')}</small>}
    </div>
  </section>
}
