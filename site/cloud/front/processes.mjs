import {workflowCatalog} from '../../../app/lib/product-flows.ts'
import {prefix} from '../../install/logic.mjs'
import {products} from '../../../app/lib/product-suite.ts'
import {words} from '../../../app/lib/journey.ts'
import {escape as esc} from '../../guide/library.mjs'

const icons={Workspace:'PanelsTopLeft',CRM:'ContactRound',Tracker:'ChartNoAxesCombined',Finance:'Wallet',
 Team:'UsersRound',Operations:'ListChecks',Trading:'ChartCandlestick',Core:'Settings2'}

export function processes(lang,icon){
 const list=workflowCatalog(lang),w=words(lang)
 const title=w('Як працюють модулі','Как работают модули','How the modules work','איך המודולים עובדים')
 const intro=w('Виберіть процес і спробуйте пройти кроки. Це приклад. Позначки зникнуть після перезавантаження сторінки.',
   'Выберите процесс и пройдите шаги. Это пример. Отметки исчезнут после перезагрузки страницы.',
   'Choose a workflow and try the checklist. This is a preview. Your check marks clear on reload.',
   'בחרו תהליך ונסו את רשימת המשימות. זו תצוגה מקדימה. הסימונים יימחקו ברענון הדף.')
 const whole=w('Весь модуль','Весь модуль','Full module','כל המודול')
 const pick=w('Робочий процес','Рабочий процесс','Workflow','תהליך עבודה')
 const command=w('У треді bOS введіть команду, щоб переглянути процес. Доступ залежить від ролі.',
   'В треде bOS введите команду, чтобы открыть процесс. Доступ зависит от роли.',
   'Type this in a bOS thread to preview the workflow. Access depends on your role.',
   'הקלידו את הפקודה בשרשור bOS לתצוגה מקדימה. הגישה תלויה בתפקיד.')
 const prepare=w('Вибрати застосунки для процесу','Выбрать приложения для процесса','Choose apps for this workflow','בחירת יישומים לתהליך')
 const done=w('Пройдено','Пройдено','Complete','בוצע')
 const clear=w('Спочатку','Сначала','Reset','איפוס')
 const actions=products.map((group,i)=>{
   const n=list.filter(f=>f.product===group).length
   return '<button type="button" data-part="'+group+'" dir="ltr" aria-pressed="'+(i===0)+'" aria-controls="module-work">'+
      icon(icons[group],20)+'<span>'+group+'</span><small>'+n+'</small></button>'
 }).join('')
 const body=products.map((group,i)=>{
   const workflows=list.filter(f=>f.product===group)
   if(!workflows.length)throw Error('Missing product workflows')
   const option=workflows.length===1?'<h3>'+esc(workflows[0].name)+'</h3>':
     '<label><select aria-label="'+pick+'">'+workflows.map(f=>'<option value="'+f.id+'">'+esc(f.name)+'</option>').join('')+'</select>'+icon('ChevronDown',19)+'</label>'
   return '<div class="guide-flow" data-process="'+group+'"'+(i?' hidden':'')+'><div class="guide-label"><span><bdi>'+group+'</bdi> / '+pick+'</span>'+
     '<a data-whole="'+group+'" href="'+prefix+'#apps/'+lang+'/add/'+group+'">'+whole+icon('ArrowUpRight',15)+'</a></div>'+option+
    workflows.map((f,j)=>'<article data-walk="'+f.id+'"'+(j?' hidden':'')+'>'+
      '<div class="guide-track"><progress value="0" max="'+f.steps.length+'" aria-label="'+done+'"></progress><output dir="ltr" aria-live="polite">0 / '+f.steps.length+'</output>'+
      '<button data-restart type="button" aria-label="'+clear+'" title="'+clear+'">'+icon('RotateCcw',16)+'</button></div>'+
      '<ol>'+f.steps.map(({label})=>'<li><label><input autocomplete="off" type="checkbox"><span>'+esc(label)+'</span></label></li>').join('')+
      '</ol><div class="guide-command"><code dir="ltr" tabindex="0">/flow '+f.id+'</code><p>'+command+'</p></div>'+
      '<a class="package-flow" data-flow-link="'+f.id+'" href="'+prefix+'#apps/'+lang+'/flow/'+f.id+'">'+icon('PackagePlus',19)+'<span>'+prepare+'</span>'+icon('ArrowUpRight',18)+'</a></article>').join('')+'</div>'
 }).join('')
 return '<section id="workflows" aria-labelledby="process-title" hidden><div class="guide-pick"><h2 id="process-title">'+title+'</h2><p>'+intro+'</p>'+
    '<div class="guide-groups" role="group" aria-labelledby="process-title">'+actions+'</div></div><div id="module-work">'+body+'</div></section>'
}
