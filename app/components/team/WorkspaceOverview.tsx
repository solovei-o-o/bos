import {useEffect,useState} from 'react'
import {api} from '../api'
import {ui} from '../i18n/interface'

type Report={from:string;to:string;rows:Record<string,string|number>[]}
const fields:Record<string,string[]>={
  crm:['leads','valid'],traffic:['campaigns','visits'],projects:['sources'],team:['role'],cash:['incoming','outgoing','closing'],
}
const labels:Record<string,string>={
  leads:'Заявки',valid:'Валідні без дублів',campaigns:'Кампанії',visits:'Відвідування за період',
  sources:'Активні джерела',role:'Роль',incoming:'Надходження',outgoing:'Витрати',closing:'Залишок',
}

export default function WorkspaceOverview({view}:{view:string}){
  const [report,set]=useState<Report|null>()
  const [revision,reload]=useState(0)
  useEffect(()=>{
    const controller=new AbortController()
    set(undefined)
    api<Report>('/api/bos/workspace-overview?view='+view,{signal:controller.signal})
      .then(data=>{if(!controller.signal.aborted)set(data)},()=>{if(!controller.signal.aborted)set(null)})
    return ()=>controller.abort()
  },[view,revision])
  const format=new Intl.NumberFormat(undefined,{maximumFractionDigits:6})
  return <section data-workspace-overview={view} style={{padding:'1rem'}}>
    <button className="ym-btn" type="button" onClick={()=>reload(n=>n+1)}>{ui('Оновити')}</button>
    {!report?<p role="status">{report===null?ui('Дані недоступні'):ui('Завантаження…')}</p>:<>
      {['cash','crm','traffic'].includes(view)&&<p><bdi>{report.from} — {report.to} UTC</bdi></p>}
      {!report.rows.length&&<p>{ui('Немає даних')}</p>}
      <div style={{display:'grid',gap:12,gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,260px),1fr))'}}>
        {report.rows.map((row,i)=><article key={i} style={{padding:16,border:'1px solid currentColor',borderRadius:12,overflowWrap:'anywhere'}}>
          <strong dir="auto">{row.name}</strong>
          <dl>{fields[view].map(key=><div key={key} style={{display:'flex',justifyContent:'space-between',gap:8,flexWrap:'wrap'}}>
            <dt>{ui(labels[key])}</dt><dd style={{margin:0}}><bdi>{typeof row[key]==='number'?format.format(row[key]):row[key]}</bdi></dd>
          </div>)}</dl>
        </article>)}
      </div>
    </>}
  </section>
}
