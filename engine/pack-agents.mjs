import {mkdirSync,cpSync,writeFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {clients} from './agents/run.mjs'

const guides={
  codex:'https://developers.openai.com/codex/mcp/',
  openclaw:'https://docs.openclaw.ai/tools/mcp',
  hermes:'https://github.com/NousResearch/hermes-agent/blob/main/apps/docs/content/en/reference/cli-commands.md',
  qwencode:'https://qwenlm.github.io/qwen-code-docs/en/developers/tools/mcp-server/'
}
function welcome(agent,release){
  const name=clients[agent]
  return [
    '# bOS '+release+' · '+name,
    '',
    'Набір для людини, яка керує своїм локальним агентом. Для звичайної роботи достатньо увійти в браузері. Запуск цього комплекту не надає доступу до компанії.',
    '',
    'Якщо отримали ZIP у своєму вебофісі, всередині вже є публічний файл connection.json. З теки поруч із ним виконайте `node '+agent+'/verify.mjs --pin "$BOS_RELEASE_PIN"`, потім `node '+agent+'/start.mjs up connection.json`. Для окремого архіву дотримуйтесь інструкції нижче.',
    '',
    '1. Звірте SHA-256 архіву та відбиток ключа через довірений канал. Використовуйте macOS або Linux та Node.js 24.24+ у гілці 24 або 26.15.1+. Встановіть ['+name+']('+guides[agent]+') окремо. Клієнт має бути в PATH.',
    '2. В окремому обліковому записі ОС, без доступу до файлів сервера, розпакуйте архів. Отримайте від адміністратора адресу компанії або connection.json та збережіть його за межами цього каталогу. Перевірте походження файла, домен та відбиток сертифіката. Адреса localhost працює лише на тому самому комп’ютері.',
    '3. Відкрийте каталог комплекту, встановіть BOS_RELEASE_PIN зі звіреним відбитком ключа релізу. Для прикладу нижче файл з’єднання лежить у домашній теці.',
    '',
    '```sh',
    'node verify.mjs --pin "$BOS_RELEASE_PIN"',
    'node start.mjs test "$HOME/connection.json"',
    'node start.mjs "$HOME/connection.json"',
    '```',
    '',
    'Команда створить профіль у ~/.bos-agents, зареєструє сервер bos та навичку bos-office, перевірить клієнт і відкриє його. Введіть потрібні дані входу тільки у відповідному застосунку. Для повністю локальної роботи оберіть локальну модель у налаштуваннях свого клієнта та перевірте його мережеві дозволи. Клієнт і модель не входять до комплекту.',
    '',
    'У треді самого bOS введіть `/flow`, щоб побачити доступні процеси. У браузері з WebMCP агент може показати один із них. Кожен крок підтверджує людина. Для окремого клієнта MCP порядок підключення нижче.',
    '',

    '4. Попросіть агента показати кількість ваших завдань. Він викличе bos_pair. Самостійно відкрийте MCP у вашому bOS, перевірте код у приватному вікні, надайте мінімальний потрібний доступ на 5 хвилин і поверніться до тієї ж інтерактивної сесії. У вебофісі можна відкликати дозвіл одразу. Новий процес потребує нового коду.',
    '',
    '5. Попросіть виконати bos_my_day. Відкрийте MCP. У рядку «Цей сеанс» звірте свіжий час отримання зведення саме цим дозволом. Після тесту відкличте його. Після перезапуску підтвердьте новий код.',
    '',
    ...(agent!=='codex'?[
      '## Локальна модель для зведення завдань',
      '',
      'Приклад для окремо встановленої моделі з викликами інструментів на http://127.0.0.1:8081/v1 у цьому ж обліковому записі. Вкажіть її власний ID і порт. Цей режим розраховано на захищений локальний сервер без ключа. Не надавайте до нього доступ іншим користувачам.',
      '',
      '\x60\x60\x60sh',
      'node start.mjs local-check "$HOME/connection.json" office-model 8081',
      'node start.mjs local "$HOME/connection.json" office-model 8081',
      '\x60\x60\x60',
      '',
      'Перша команда перевіряє підключення MCP до '+clients[agent]+'. Друга відкриває '+clients[agent]+' у профілі лише з bos_pair і bos_my_day. Після особистого дозволу запитайте кількість завдань. Відкрийте MCP у bOS і звірте час останнього читання. Перевіряйте результат моделі.',
      '',
      'Телеметрію й автоматичне оновлення в цьому профілі вимкнено. Для автономної роботи обмежте доступ до мережі в ОС. Оновлюйте клієнт окремо. Коли модель потребує ключа, налаштуйте захищену інтеграцію з боку адміністратора. Не вводьте секрети в команду.',
      ''
    ]:[]),
    'Для окремого кроку використовуйте `node start.mjs plan|test|install|check|start "$HOME/connection.json"`, вказавши одну дію. Можна замінити шлях на точну адресу https://office.example.org без шляху. Перевірка test тестує локальний обмін stdio. Перевірка check звіряє клієнт. Доступ до даних перевіряє сервер окремо.',
    '',
    'Не передавайте ключі, коди, профіль чи сесію колезі. У разі зміни компанії, ключа TLS на localhost або програмного модуля перевірте нові параметри. Відкличте попередні дозволи й закрийте старий агент. Профілі з різними параметрами зберігаються окремо.',
    ''
  ].join('\n')
}

export function packAgents({base,build,config,archive,kit}){
  const result=[]
  for(const [agent,title] of Object.entries(clients)){
    const id='bOS-'+config.version+'-'+agent
    const folder=join(base,id)
    rmSync(folder,{recursive:true,force:true})
    mkdirSync(folder)
    for(const f of ['verify.mjs','agents/run.mjs','agents/local-profile.mjs','agents/model-address.mjs','agents/frontier-mcp.mjs','agents/skills/bos-office'])
      cpSync(join(build,f),join(folder,f),{recursive:true})
    for(const f of ['LICENSE','NOTICE'])cpSync(join(import.meta.dirname,'..',f),join(folder,f))
    const {name,version,type,engines}=config
    writeFileSync(join(folder,'package.json'),JSON.stringify({name,version,type,engines,private:true,agent},null,2)+'\n')
    writeFileSync(join(folder,'START.md'),welcome(agent,version))
    const start=`import {inspect} from './verify.mjs'
try{
  inspect(process.env.BOS_RELEASE_PIN)
  const {main}=await import('./agents/run.mjs')
  process.umask(0o077)
  const args=process.argv.slice(2)
  if(!args.length||args[0]==='--help'){
    console.log("bOS · ${title}\\nnode start.mjs [up|plan|test|install|check|start] <connection.json|https://office.example>${agent!=='codex'?'\\\\nnode start.mjs local|local-check connection.json MODEL PORT':''}\\nSee START.md.")
  }else main(['${agent}',...(args.length===1?['up']:[]),...args])
}catch(e){
  console.error(e.show?e.message:'Check the signed release, profile permissions, CLI installation and connection file.')
  process.exitCode=1
}
`
    writeFileSync(join(folder,'start.mjs'),start)
    result.push({agent,title,...archive(folder,id+'.tar.gz')})
    kit(agent,folder)
  }
  writeFileSync(join(base,'agents.json'),JSON.stringify({version:config.version,files:result},null,2)+'\n')
  writeFileSync(join(base,'agents.sha256'),result.map(item=>item.sha256+'  '+item.file+'\n').join(''))
}
