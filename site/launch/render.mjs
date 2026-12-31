// The public distribution is portable. Render it only from verified release
// metadata, static product assets and the isolated synthetic browser build.
import {readFileSync,writeFileSync,lstatSync,mkdirSync,realpathSync,readdirSync} from 'node:fs'
import {join,resolve,dirname} from 'node:path'
import {strict as assert} from 'node:assert'
import {audit} from '../../tools/catalog.mjs'
import {guide} from '../guide/build.mjs'
import {docs,escape} from '../guide/library.mjs'
import {sceneBytes} from '../prepare.mjs'
import {demoFile} from '../src/worker.mjs'
import {fileURLToPath} from 'node:url'
const here=import.meta.dirname,web=resolve(here,'../public')
const read=p=>readFileSync(p,'utf8')
const languages=['uk','en','he','ru']
const prompts={
 uk:'Налаштуй bOS на моєму Mac. Звір SHA-256 пакета й збірку з окремою публікацією GitHub. Прочитай docs/START.md і правила проєкту, перевір код установника. Збережи наявні інсталяції та зміни. Використай чисту папку ~/Developer/bOS або нову поряд. Перевір запуск, покажи тестове демо або допоможи увійти у Workspace bOS. Зупинись для особистого входу, підключень і рішень щодо домену. Не читай секретів, не змінюй захист macOS і нічого не публікуй.',
 en:'Set up bOS on my Mac. Check the package SHA-256 and build against the separate GitHub release. Read docs/START.md and project rules. Review the installer. Preserve existing installs and changes. Use a clean ~/Developer/bOS or a new adjacent folder. Verify startup, show the synthetic demo or help me sign in to Workspace bOS. Pause for personal authentication, connections and domain choices. Never read secrets, weaken macOS security or publish anything.',
 he:'התקן את bOS ב־Mac שלי. השווה את SHA-256 ואת הגרסה מול פרסום נפרד ב־GitHub. קרא את docs/START.md ואת כללי הפרויקט ובדוק את קוד ההתקנה. שמור התקנות ושינויים קיימים. השתמש בתיקייה נקייה ~/Developer/bOS או בתיקייה חדשה לצדה. בדוק שהיישום פועל, הצג את ההדגמה או עזור לי להיכנס ל־Workspace bOS. עצור לכניסה אישית, לחיבורים ולבחירת דומיין. שמור על הגנות macOS, אל תקרא סודות ואל תפרסם דבר.',
 ru:'Установи bOS на моём Mac. Сверь SHA-256 пакета и сборку с отдельной публикацией на GitHub. Прочитай docs/START.md и правила проекта, проверь код установщика. Сохрани текущие установки и изменения. Используй чистую папку ~/Developer/bOS или новую рядом. Проверь запуск, покажи тестовое демо или помоги войти в Workspace bOS. Остановись для личного входа, подключений и выбора домена. Не читай секреты, не меняй защиту macOS и ничего не публикуй.'
}
const labels=Object.fromEntries(['home','install'].map(key=>[key,JSON.parse(read(join(here,key+'.json')))]))
const text=(page,vars,n)=>read(join(here,page+'.html')).replace(/\{\{([a-zA-Z0-9_]+)\}\}/g,(_,key)=>{
  const value=vars[key]??labels[page][key]?.[n]
  assert(typeof value==='string'||typeof value==='number','Unknown value '+key)
  return escape(String(value))
})
export async function render(directory,pin,origin){
  const root=realpathSync(directory)
  const slug=process.env.BOS_PUBLIC_REPOSITORY||(origin==='https://b10s.click'?'solovei-o-o/bos':'')
  assert(/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(slug),'Provide BOS_PUBLIC_REPOSITORY as GitHub organization/project')
  const repository='https://github.com/'+slug
  const parsed=new URL(origin)
  assert.equal(parsed.origin,origin)
  assert(parsed.protocol==='https:'&&!parsed.port)
  const write=(name,data)=>{
    const file=join(root,name)
    assert(file.startsWith(root+'/'))
    mkdirSync(dirname(file),{recursive:true})
    assert.equal(realpathSync(dirname(file)),dirname(file))
    writeFileSync(file,data,{flag:'wx'})
  }
  const copy=(dir,short)=>{
    const path=join(dir,short),stat=lstatSync(path)
    assert(stat.isFile()&&stat.nlink===1&&realpathSync(path)===path&&stat.size<25*1024*1024)
    write(short,readFileSync(path))
  }
  const dh=join(root,'download')
  audit(dh,pin)
  const {mac,downloads,release}=JSON.parse(read(join(dh,'manifest.json')))
  assert(mac.distribution==='preview'&&!mac.notarized)
  assert(release==='8.0.0'&&Number.isSafeInteger(mac.build))
  const {source,server}=downloads
  assert.equal(source.file,'bOS-8.0.0-source.bundle')
  assert(/^[a-f0-9]{64}$/.test(source.sha256))
  for(const name of ['styles.css','explore.css','explore.js','portal.js','logo.svg'])copy(web,name)
  for(const name of ['public.css','install.css','install.js'])copy(here,name)
  for(const dir of [web,here])for(const name of readdirSync(join(dir,'images'))){
    assert(/^[a-z0-9-]+\.(webp|png)$/.test(name))
    copy(dir,'images/'+name)
  }
  for(const name of readdirSync(join(here,'assets'))){
    assert(/^(?:heebo|manrope)-[a-z-]+\.(woff2|txt)$/.test(name))
    copy(here,'assets/'+name)
  }
  write('spatial.js',await sceneBytes())
  for(const entry of readdirSync(join(web,'demo'),{recursive:true})){
    const name='demo/'+entry
    if(lstatSync(join(web,name)).isDirectory())continue
    assert(demoFile('/'+name),'Unexpected demo asset '+name)
    copy(web,name)
  }
  const paths=[]
  for(const [i,lang] of languages.entries()){
    const base=lang==='uk'?'/':'/'+lang+'/'
    const releaseURL=repository+'/releases/tag/v'+release+'-build.'+mac.build
    const request=role=>[labels.install[role][i],prompts[lang],'macOS 14+ · Apple Silicon · Command Line Tools',
      'Git bundle · '+origin+'/download/'+source.file,'SHA-256 · '+source.sha256,
      releaseURL,
      'git clone --branch main · git fsck --full · bash tools/start-mac.sh office'].join('\n')
    const vars={origin,base,lang,repository,code:lang.toUpperCase(),dir:lang==='he'?'rtl':'ltr',
      ...Object.fromEntries(languages.map(l=>['selected_'+l,lang===l?' selected':''])),
      build:mac.build,file:mac.file,bytes:mac.bytes,size:(mac.bytes/1e6).toFixed(1),digest:mac.sha256,
      serverSize:(server.bytes/1048576).toFixed(1),serverDigest:server.sha256,serverPin:server.fingerprint,releaseURL,
      ownerURL:'codex://new?prompt='+encodeURIComponent(request('forOwner')),
      teamURL:'codex://new?prompt='+encodeURIComponent(request('forMember'))}
    write(base.slice(1)+'index.html',text('home',vars,i))
    write(base.slice(1)+'install/index.html',text('install',vars,i))
    for(const p of ['','install/','guide/',...docs.map(d=>'guide/'+d[0]+'/')])paths.push(origin+base+p)
  }
  write('sitemap.xml','<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+paths.map(p=>'<url><loc>'+escape(p)+'</loc></url>').join('\n')+'\n</urlset>\n')
  write('robots.txt','User-agent: *\nAllow: /\nSitemap: '+origin+'/sitemap.xml\n')
  guide(root,pin,origin)
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])){
  const [directory,pin,origin,...rest]=process.argv.slice(2)
  assert(directory&&pin&&origin&&!rest.length)
  await render(directory,pin,origin)
}
