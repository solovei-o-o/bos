import assert from 'node:assert/strict'
import {kitCopy as copy,version} from './kits.mjs'
import {messages} from './messages.mjs'
import {escape as esc} from '../guide/library.mjs'

// Installation on a new company server, joining an existing team and
// self-hosting all have different prerequisites. The Mac app is optional.
const welcome={
  uk:{
    caption:'Вебофіс · bOS X',mac:'Окремий застосунок для Mac · 8.0.0',join:'Пройти перший день',own:'Підготувати свій сервер',launch:'Запустити вебофіс',
    team:['Відкрий у браузері запрошення від власника команди.','Перевір адресу офісу й свою роль. Увійди з особистим обліковим записом.','Відкрий кімнату, вибери завдання й напиши в тред. Для тренування є окрема демонстрація.'],
    start:["Введи ключ BitLaunch. Майстер підбере сервер для офісу й покаже ціну.","Підтвердь оренду. bOS налаштує HTTPS та відкриє твій сервер для підключення Vast.ai.","Введи ключ Vast.ai, заповни профіль власника й підтвердь ціну GPU. bOS запустить Qwen."],
    server:['Підготуй чистий сервер з Ubuntu 24.04, публічною IPv4 та відкритими портами 80 і 443.','Вибери модель та запусти команду з майстра на сервері. Окремий домен за бажанням.','Відкрий одноразове посилання і створи профіль власника. Колегам достатньо браузера.']
  },
  en:{
    caption:'Web office · bOS X',mac:'Standalone Mac app · 8.0.0',join:'Try the first day',own:'Prepare my server',launch:'Set up a web office',
    team:['Open the invitation from your team owner in a browser.','Check the office address and your role. Sign in with your own account.','Enter a room, choose a task and write in the thread. You can practice in the separate demo.'],
    start:["Enter your BitLaunch key to see the recommended server and price.","Confirm the rental. bOS sets up HTTPS and opens your server for the Vast.ai connection.","Enter your Vast.ai key, complete your owner profile and approve the GPU rate. bOS starts Qwen."],
    server:['Prepare a clean Ubuntu 24.04 server with a public IPv4 address and ports 80 and 443 open.','Choose a model and run the installer command on your server. A domain is optional.','Open your one-time link and create the owner profile. Your team only needs a browser.']
  },
  ru:{
    caption:'Веб-офис · bOS X',mac:'Отдельное приложение для Mac · 8.0.0',join:'Пройти первый день',own:'Подготовить свой сервер',launch:'Запустить веб-офис',
    team:['Открой в браузере приглашение от владельца команды.','Проверь адрес офиса и свою роль. Войди со своей учётной записью.','Открой комнату, выбери задачу и напиши в тред. Для тренировки есть отдельная демонстрация.'],
    start:["Введи ключ BitLaunch. Мастер подберёт сервер для офиса и покажет цену.","Подтверди аренду. bOS настроит HTTPS и откроет твой сервер для подключения Vast.ai.","Введи ключ Vast.ai, заполни профиль владельца и подтверди цену GPU. bOS запустит Qwen."],
    server:['Подготовь чистый сервер с Ubuntu 24.04, публичным IPv4 и открытыми портами 80 и 443.','Выбери модель и запусти команду из мастера на сервере. Домен можно добавить по желанию.','Открой одноразовую ссылку и создай профиль владельца. Коллегам достаточно браузера.']
  },
  he:{
    caption:'משרד בדפדפן · bOS X',mac:'יישום נפרד ל־Mac · 8.0.0',join:'התנסות ביום הראשון',own:'הכנת שרת קיים',launch:'הקמת משרד בדפדפן',
    team:['פתחו בדפדפן את ההזמנה מבעלי המשרד.','בדקו את כתובת המשרד ואת התפקיד והתחברו עם החשבון שלכם.','היכנסו לחדר, בחרו משימה וכתבו בשרשור. אפשר להתאמן בהדגמה נפרדת.'],
    start:["מזינים את המפתח של BitLaunch כדי לראות שרת מומלץ למשרד ואת מחירו.","מאשרים את שכירת השרת. bOS מגדיר HTTPS ופותח את השרת שלכם לחיבור עם Vast.ai.","מזינים את מפתח Vast.ai, משלימים פרופיל בעלים ומאשרים את תעריף המעבד הגרפי. bOS מפעיל את Qwen."],
    server:['הכינו שרת Ubuntu 24.04 נקי עם כתובת IPv4 ציבורית ויציאות 80 ו־443 פתוחות.','בחרו מודל והריצו בשרת את הפקודה מהאשף. שם דומיין הוא אפשרות נוספת.','פתחו את הקישור החד־פעמי וצרו חשבון בעלים. לצוות מספיק דפדפן.']
  }
}
const pages={
  uk:['Офіс і дані зберігаються на BitLaunch. Qwen працює на GPU Vast.ai і отримує лише запити, які ти підтвердиш. Команді достатньо браузера.','Демо 3D','Попередній випуск','Код і документація'],
  en:['Your office and data live on BitLaunch. Qwen runs on a Vast.ai GPU and receives only requests you approve. Your team just needs a browser.','3D demo','Previous release','Source and guides'],
  ru:['Офис и данные хранятся на BitLaunch. Qwen работает на GPU Vast.ai и получает только подтверждённые тобой запросы. Команде хватит браузера.','3D-демо','Предыдущий выпуск','Код и документация'],
  he:['המשרד והנתונים נשמרים ב־BitLaunch. מודל Qwen פועל על מעבד גרפי ב־Vast.ai ומקבל רק בקשות שאישרתם. לצוות מספיק דפדפן.','הדגמה בתלת־ממד','גרסה קודמת','קוד ומדריכים']
}
const start={uk:'Встановити bOS X',en:'Install bOS X',ru:'Установить bOS X',he:'התקנת bOS X'}
export const setupLink=lang=>'/install/x/'+(lang==='uk'?'':'#'+lang)
const roomDetail={
  uk:'Відкрий тред кімнати, постав завдання і стеж за ходом роботи на 3D-сцені. Натисни об’єкт, щоб побачити деталі й перевірити результат.',
  en:'Give a task in a room thread. Follow it through the 3D office and select an object to inspect the result.',
  ru:'Поставь задачу в чате комнаты и следи за ходом работы в 3D. Выбери объект, чтобы посмотреть детали и проверить результат.',
  he:'כתבו משימה בשרשור החדר ועקבו אחר ההתקדמות במשרד התלת־ממדי. בחרו אובייקט כדי לבדוק את התוצאה.'
}
export const portalLabels=Object.fromEntries(Object.keys(pages).map(lang=>[
  lang,{welcome:welcome[lang],intro:pages[lang][0],cloud:messages[lang][0],orbit:messages[lang][32],
    local:start[lang],setup:setupLink(lang),base:lang==='uk'?'/':'/'+lang+'/',description:messages[lang][8],detail:roomDetail[lang]}
]))
function swap(html,needle,replacement){
  const next=html.replace(needle,replacement)
  assert.notEqual(next,html,'Previous installer entry point changed: '+needle)
  return next
}
export function portalPage(html,page,lang,kits,cube){
  const {base,intro,orbit,local,cloud,description}=portalLabels[lang],dest=base+'cloud/'
  const anchor='<a class="cloud-release" href="'+dest+'"><span>'+esc(cloud)+'</span><bdi>'+version+' ↗</bdi></a>'
  const office='<a class="local-entry" href="'+setupLink(lang)+'"><span>'+esc(local)+'</span> <b aria-hidden="true">↗</b></a>'
  const explore='<a class="orbit-entry" href="'+dest+'orbit/">'+cube+'<span>'+esc(orbit)+'</span></a>'
  const patch=swap(html,'</head>','<link rel="stylesheet" href="/cloud/link.css"><script defer src="/cloud/link.js"></script></head>')
  if(page==='index.html'){
    const original=patch.match(/<button type="button" id="open3d"[^]+?<\/button>/)?.[0]
    assert(original)
    // Keep the existing desktop demo, all six modules and all Mac routes.
    // The first interaction takes visitors to the live, synthetic Orbit scene.
    let entry=swap(patch,original,'')
    entry=swap(entry,'<bdi>8.0 Infinity</bdi>',anchor)
    entry=swap(entry,/<p data-t="intro">[^<]+<\/p>/,'<p class="web-intro">'+esc(intro)+'</p><div class="cloud-entry">'+office+explore+'</div>')
    entry=swap(entry,'<div class="actions">','<div class="actions classic"><bdi>8.0</bdi>'+original)
    entry=swap(entry,'<div class="frame">','<div class="frame orbit-frame" data-overview="orbit">')
    entry=swap(entry,'<button class="zoom" type="button" data-full="main"','<a class="orbit-preview" href="'+dest+'orbit/"><img src="/cloud/preview.png" width="1384" height="924" alt="'+esc(description)+'" fetchpriority="high"><span>'+cube+' Orbit ↗</span></a><button class="zoom" type="button" data-full="main"')
    entry=swap(entry,'<button type="button" data-product="suite" aria-pressed="true">','<button type="button" class="pick-orbit" aria-pressed="true">Orbit</button><button type="button" data-product="suite" aria-pressed="false">')
    const x=welcome[lang]
    entry=swap(entry,/<a data-hub href="[^"]+" data-t="setup">/,'<a class="install-here" href="'+setupLink(lang)+'" data-t="setup">')
    entry=swap(entry,/<ol id="instructions"[^]+?<\/ol>/,
      '<ol id="instructions" aria-live="polite">'+x.start.map(line=>'<li>'+esc(line)+'</li>').join('')+'</ol>')
    const follow=entry.match(/<a class="btn dark" data-hub data-follow [^]+?<\/a>/)?.[0]
    assert(follow)
    entry=swap(entry,follow,'<a class="btn dark begin-here" href="'+setupLink(lang)+'">'+esc(x.launch)+'</a>')
    entry=swap(entry,'<div id="release"','<details class="native-only"><summary>'+esc(x.mac)+'</summary>'+follow+'<div id="release"')
    entry=swap(entry,/<\/div>\s*<\/div>\s*<figure class="first-window">[^]+?<\/figure>/,
      '</div></details></div><figure class="first-window web-office"><picture><source srcset="/cloud/office-x.webp" type="image/webp">'+
      '<img id="first" loading="lazy" src="/cloud/office-x.webp" width="1024" height="1024" alt=""></picture><figcaption>'+esc(x.caption)+'</figcaption></figure>')
    return entry.replace('id="program">01</b> / 06','id="program">01</b> / 07')
      .replace('<bdi id="preview-name">bOS Core</bdi>','<bdi id="preview-name">bOS Core</bdi><bdi class="orbit-caption">bOS Orbit · '+version+'</bdi>')
  }
  const server=kits.list[0],root='/cloud/files/'
  assert.equal(server.agent,'server')
  let next=swap(patch,'<nav aria-label=','<div class="cloud-entry">'+office+anchor+'</div><nav aria-label=')
  next=swap(next,'<span>8.0 Infinity</span>','<span class="mac-edition">Mac · 8.0.0</span><span class="server-edition">Web · '+version+'</span>')
  const section=next.match(/<section id="server"[^]+?<\/section>/)?.[0]
  assert(section)
  const article=section.replace(/<p class="intro">[^]+?<\/p>/,'<p class="intro">'+esc(copy[lang].intro)+'</p>')
    .replace('/download/Workspace-bOS-8.0.0-server.tar.gz',root+server.file)
    .replace('/download/DEPLOY-WITH-AGENT.md',root+'manual/engine/DEPLOY-WITH-AGENT.md')
    .replace('bOS Server 8.0.0 · 12.1 MiB','bOS Server '+version+' · '+(server.bytes/1048576).toFixed(1)+' MiB')
    .replace('f358bb7b07c57c3b01fe851372a11c1133500e7eb7fcbcc39eabac5eb4bb9f93',server.sha256)
    .replace('29de3bc9e488d65b3c4a3e2f1a86d2ba534a156663f24b8ae2f4dc8f4bba7161',kits.pin)
    .replace('/download/SHA256SUMS.txt',root+'SHA256SUMS.txt')
    .replace('</section>','<p class="note"><a class="under" href="'+base+'guide/local/">'+esc(copy[lang].readme)+' · UK ↗</a></p>'+
      '<details class="help"><summary>'+esc(pages[lang][2])+' · 8.0.0</summary><a class="under" href="/download/Workspace-bOS-8.0.0-server.tar.gz" download>Server 8.0.0</a> · <a class="under" href="/download/SHA256SUMS.txt" download>SHA-256</a></details></section>')
  for(const key of [server.sha256,kits.pin,server.file,root+'SHA256SUMS.txt'])assert(article.includes(key))
  next=swap(next,section,()=>article)
  return swap(next,'/download/bOS-8.0.0-source.bundle',root+'bOS-'+version+'.bundle')
    .replace('Git bundle <small>8.0.0 · 8000','Git bundle <small>'+version)
    .replace('bOS Server <small>8.0.0','bOS Server <small>'+version)
    .replace('Workspace bOS · 8.0.0 (8000)','Mac · 8.0.0 (8000) &nbsp; · &nbsp; Web · '+version)
    .replace(/<a href="https:\/\/github.com\/solovei-o-o\/bos\/generate"[^]+?<\/a>/,
      '<a href="'+dest+'#files">'+esc(pages[lang][3])+' <small>bOS '+version+' ↗</small></a>')
}
