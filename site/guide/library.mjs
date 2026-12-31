import {posix} from 'node:path'
export const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
export const docs=[
  ['start','docs/START.md','en','First run on a Mac · Перший запуск'],
  ['infinity','docs/INFINITY.md','uk','8.0 Infinity · Перший день у команді'],
  ['managed','docs/MANAGED.md','uk','Приватний простір і запуск у Cloud'],
  ['principles','docs/PRINCIPLES.md','uk','Принципи bOS · Principles'],
  ['product','docs/PRODUCT.md','uk','Людина, її помічник і команда'],
  ['finance','engine/instructions/finance.md','uk','bOS Finance × Core'],
  ['installation','INSTALL-WITH-CHATGPT.md','uk','ChatGPT, домен і запрошення'],
  ['connections','engine/instructions/connectors.md','uk','Підключення інструментів'],
  ['customer','engine/instructions/cooperation.md','uk','Робота з клієнтом'],
  ['traffic','engine/instructions/traffic.md','uk','Трафік, кампанії та CPA'],
  ['playback','engine/instructions/playback.md','uk','Відтворення роботи в 3D'],
  ['security','docs/SECURITY.md','en','Security & post-quantum review'],
  ['agent','AGENTS.md','uk','Правила роботи для агента'],
  ['development','docs/DEVELOPMENT.md','uk','Збірка, розробка та відновлення'],
  ['test','engine/test/README.md','en','Synthetic test plan'],
  ['server','engine/DEPLOY-WITH-AGENT.md','uk','Власний сервер'],
  ['hosting','site/README.md','uk','Поширення та вебдемо'],
  ['openai','docs/OPENAI-ROADMAP.md','uk','OpenAI · напрямок розвитку'],
  ['about','README.md','uk','bOS · Огляд випуску'],
  ['license','LICENSE','en','Apache License 2.0'],
  ['notice','NOTICE','en','Copyright and notices']
]
export function markdown(file,text,root,catalog=docs){
  // Accept only the small document subset used by the release. Escape raw
  // HTML, inline source and link labels. Relative paths cannot escape the list.
  const inline=line=>{
    let out='',start=0
    for(const entry of line.matchAll(/\[([^\]\n]+)\]\(([^)\s]+)\)|`([^`\n]+)`|\*\*([^*\n]+)\*\*/g)){
      out+=escape(line.slice(start,entry.index))
      const [token,label,href,code,bold]=entry
      start=entry.index+token.length
      if(code)out+='<code dir="auto">'+escape(code)+'</code>'
      else if(bold)out+='<strong>'+escape(bold)+'</strong>'
      else if(/^https:\/\/[a-z0-9.-]+\//i.test(href))out+='<a rel="noopener noreferrer" href="'+escape(href)+'">'+escape(label)+'</a>'
      else{
        const target=posix.normalize(posix.join(posix.dirname(file),href.split('#')[0]))
        const found=catalog.find(([,name])=>name===target)
        out+=found?'<a href="'+root+found[0]+'/">'+escape(label)+'</a>':escape(label)+' <code dir="ltr">'+escape(target)+'</code>'
      }
    }
    return out+escape(line.slice(start))
  }
  const lines=text.split(/\r?\n/),out=[]
  const cells=l=>l.trim().slice(1,-1).split('|').map(s=>s.trim())
  for(let i=0;i<lines.length;i++){
    const l=lines[i].trim()
    if(!l)continue
    if(l.startsWith('```')){
      const data=[]
      while(++i<lines.length&&!lines[i].startsWith('```'))data.push(lines[i])
      out.push('<pre dir="ltr"><code>'+escape(data.join('\n'))+'</code></pre>')
    }else if(/^#{1,5} /.test(l)){
      const n=l.indexOf(' ')
      out.push('<h'+n+'>'+inline(l.slice(n+1))+'</h'+n+'>')
    }else if(l.startsWith('|')&&/^\|\s*:?--/.test(lines[i+1]??'')){
      const tr=(l,tag)=>'<tr>'+cells(l).map(c=>'<'+tag+'>'+inline(c)+'</'+tag+'>').join('')+'</tr>'
      out.push('<div tabindex="0" class="table"><table><thead>'+tr(l,'th')+'</thead><tbody>')
      i++
      while(lines[i+1]?.trim().startsWith('|'))out.push(tr(lines[++i],'td'))
      out.push('</tbody></table></div>')
    }else if(/^(?:- |\d+\. )/.test(l)){
      const tag=l.startsWith('- ')?'ul':'ol',re=tag==='ul'?/^- /:/^\d+\. /
      out.push('<'+tag+'>')
      do{out.push('<li>'+inline(lines[i].trim().replace(re,''))+'</li>')}while(re.test(lines[i+1]??'')&&++i)
      out.push('</'+tag+'>')
    }else out.push('<p>'+inline(l)+'</p>')
  }
  return out.join('\n')
}
