import {words} from '../../lib/journey'
import type {Report} from '../../server/team/product-summary'
import {currentLocale} from '../i18n/core'

// Export only the selected aggregate report. No screen capture, chat or
// underlying records. A user chooses whether to save this local PNG.
export function notation(r:Report){
  const lang=currentLocale(),w=words(lang)
  const points=r.area==='sales'?r.days.map(d=>({day:d.day,value:d.total})):r.days.map(d=>({day:d.day,value:d.submitted}))
  const title=r.area==='sales'?w('Валідні заявки','Валидные заявки','Valid leads','פניות תקינות'):w('Заявки з кампаній','Заявки из кампаний','Campaign leads','פניות מקמפיינים')
  const confirmed=w('Підтверджено','Подтверждено','Confirmed','אושרו')
  const metrics:[string,number][]=r.area==='sales'?[
    [w('Нові','Новые','New','חדשות'),r.today.fresh],[w('Без відповіді','Без ответа','No answer','ללא מענה'),r.today.na],
    [w('Передзвони','Перезвоны','Callbacks','שיחות חוזרות'),r.today.callback],[confirmed,r.today.confirmed]
  ]:[
    [w('Візити','Визиты','Visits','ביקורים'),r.today.visits],[w('Прийнято','Принято','Accepted','התקבלו'),r.today.submitted],
    [confirmed,r.today.confirmed],[w('Учора','Вчера','Yesterday','אתמול'),r.previous.submitted]
  ]
  const module=r.area==='sales'?'bOS CRM':'bOS Tracker'
  const max=Math.max(1,...points.map(p=>p.value))
  const sync=new Intl.DateTimeFormat(({uk:'uk-UA',ru:'ru-RU',en:'en-GB',he:'he-IL'})[lang],{
    day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Europe/Kyiv'
  }).format(new Date(r.asOf))+' Kyiv'
  return {metrics,title,module,max,sync,points:points.toReversed(),delta:(r.delta>0?'+':'')+r.delta}
}
export async function snapshot(r:Report){
  const day=r.today,lang=currentLocale(),w=words(lang)
  const {metrics,title,module,max,sync,points,delta}=notation(r)
  const el=document.createElement('canvas')
  el.width=1200;el.height=740
  const ctx=el.getContext('2d')
  if(!ctx)throw Error('PNG')
  const rtl=lang==='he',x=(n:number)=>rtl?1200-n:n
  function label(s:string,left:number,y:number,size:number,color='#eeeefb',weight=500,max=1040){
    if(!ctx)return
    ctx.direction=rtl?'rtl':'ltr';ctx.textAlign='start'
    ctx.font=weight+' '+size+'px -apple-system,system-ui,sans-serif'
    ctx.fillStyle=color;ctx.fillText(s,x(left),y,max)
  }
  ctx.fillStyle='#10131e';ctx.fillRect(0,0,el.width,el.height)
  label(module+'    /    '+title,68,80,32,'#bdacff',650)
  label(sync+'   ·   '+w('Зміна за день','Суточное изменение','Change vs yesterday','שינוי מאתמול')+'   '+delta,68,138,27)
  const stats=(metrics:[string,number][],y:number)=>metrics.forEach(([name,n],idx)=>{
    label(name,68+idx*274,y,24,'#a9b2cc',500,251)
    label(n.toString(),68+idx*274,y+65,53,'#fff',650)
  })
  stats(metrics,238)
  label(title+'    ·    '+w('до тієї самої години','к тому же часу','same elapsed time','פרק זמן זהה'),68,386,26,'#bdacff')
  for(const [i,d] of points.entries()){
    const left=68+i*135,h=Math.max(3,135*d.value/max)
    ctx.fillStyle=i===7?'#b4a5ff':'#535d86'
    ctx.beginPath();ctx.roundRect(rtl?x(left+108):left,602-h,108,h,7);ctx.fill()
    label(String(d.value),left,589-h,22)
    label(d.day.slice(5),left,638,21,'#a9b2cc')
  }
  label(w('Для команди','Для команды','Internal','פנימי')+'   ·   bOS',68,el.height-25,17,'#949cb0')
  const blob=await new Promise<Blob|null>(resolve=>el.toBlob(resolve,'image/png'))
  if(!blob)throw Error('PNG')
  const url=URL.createObjectURL(blob),a=document.createElement('a')
  a.href=url;a.download='bOS-'+r.area+'-'+day.day+'.png';a.click()
  setTimeout(()=>URL.revokeObjectURL(url),10000)
}
