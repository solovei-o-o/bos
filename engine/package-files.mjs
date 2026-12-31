// One canonical set of data-only package files for the local server and the website.
import {workspaceVersion} from '../app/lib/workspace-version.mjs'
import {createHash} from 'node:crypto'
import {strict as assert} from 'node:assert'
import {appPackages,languages,selectable,products,selection,resolveSelection,servicePackages,packagePresets,
  forFlow,foundations} from '../app/lib/package-catalog.ts'
import {workflowCatalog,productFlows} from '../app/lib/product-flows.ts'
const guidance=[
 'bOS X '+workspaceVersion+' · bos.pack/1',
 '',
 'Розпакуйте ZIP. Власник відкриває «Застосунки» → «Склад офісу» → «З файлу» у bOS X або під час активації. Виберіть один чи кілька файлів .bos.json, додайте їх до наявного набору й перевірте зміни. Заміна прибирає інші вибрані інструменти. Ключі задаються окремо на сервері компанії.',
 '',
 'Unzip first. In bOS X open Apps → Office setup → From file as owner, or use the same picker during activation. Select one or more .bos.json files. Add to your set and review the changes. Replace deselects other tools. Configure provider credentials separately on your own office server.',
 '',
 'Распакуйте ZIP. Как владелец, откройте «Приложения» → «Состав офиса» → «Из файла» в bOS X или воспользуйтесь выбором при активации. Выберите один или несколько файлов .bos.json, добавьте их и проверьте изменения. Замена снимает выбор остальных инструментов. Ключи задаются на сервере компании.',
 '',
 'חלצו את קובץ ZIP. בעלי המשרד יכולים לפתוח את יישומים ← הרכב המשרד ← מקובץ ב־bOS X או בעת ההפעלה. בחרו קובץ ‎.bos.json אחד או יותר, הוסיפו ובדקו את השינויים. החלפה תבטל את בחירת הכלים הנוספים. מגדירים מפתחות בנפרד בשרת החברה.',
 '',
 'Modules/     Choose a complete group including host dependencies.',
 'Apps/        Choose one optional bOS app. The core, home and profile remain available.',
 'Connectors/  Enable a read-only adapter for an existing account or installation.',
 'Workflows/   Add only the applications needed by a workflow and its planner.',
 'Presets/     Starter selections without any connected accounts.',
 '',
 'Offline setup inside the signed server directory (no provider request or activation):',
 'node launch.mjs packages instructions/Packages/Apps/bOS-plan.bos.json instructions/Packages/Connectors/bOS-asana.bos.json',
 'For a new office use setup --packages followed by the same files. In an existing office use the owner interface.',
 '',
 'The signed bOS X runtime 10.3.0 or later is required. The files are data only.',
 'No company settings, user information, access rights, vendor software, licenses or credentials are transferred.',
 'To recreate the exact selection of an existing office, use its Export button. A module manifest uses the set of apps in the receiving version.',
 'CATALOG.tsv lists the entries in four languages. SHA256SUMS covers this archive’s contents.',
]
const encode=s=>new TextEncoder().encode(s+'\n')
const same=s=>languages.map(()=>s)
export function collection(){
  const files={},rows=[['File',...languages]]
  const add=(folder,id,selection,names)=>{
    const file=folder+'/bOS-'+id+'.bos.json'
    assert.ok(/^[A-Za-z]+\/bOS-[a-zA-Z0-9-]+\.bos\.json$/.test(file))
    assert.ok(!Object.hasOwn(files,file))
    resolveSelection(selection)
    assert.ok(names.length===languages.length&&names.every(s=>typeof s==='string'&&!/[\r\n\t]|^[=+\-@]/.test(s)))
    files[file]=encode(JSON.stringify(selection,null,2))
    rows.push([file,...names])
  }
  for(const name of products)add('Modules',name,selection([name]),same(name))
  for(const [id,,...names] of appPackages)if(selectable.includes(id))add('Apps',id,selection([],[id]),names)
  for(const {id,name} of servicePackages)add('Connectors',id,selection([],[],[id]),same(name))
  const variations=languages.map(workflowCatalog)
  for(const flow of variations[0]){
    const item=forFlow(flow)
    const keys=[...foundations,...resolveSelection(item).apps]
    assert.ok(productFlows('en',keys).some(f=>f.id===flow.id))
    add('Workflows','flow-'+flow.id,item,variations.map(flows=>flows.find(f=>f.id===flow.id)?.name))
  }
  for(const [id,item] of Object.entries(packagePresets()))add('Presets',id,item,same(id))
  files['README.txt']=encode(guidance.join('\n'))
  files['CATALOG.tsv']=encode(rows.map(row=>row.join('\t')).join('\n'))
  files.SHA256SUMS=encode(Object.keys(files).sort().map(f=>createHash('sha256').update(files[f]).digest('hex')+'  '+f).join('\n'))
  return {files,rows:rows.slice(1)}
}
