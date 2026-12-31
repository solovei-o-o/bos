import {practice} from './practice.mjs'
import {story} from './story.mjs'
const icon=d=>'<svg width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="'+d+'"/></svg>'
const art={
  sound:'M4 9h4l5-4v14l-5-4H4ZM16 9q3 3 0 6M19 6q6 6 0 12',
  mute:'M4 9h4l5-4v14l-5-4H4ZM17 10l5 5m0-5-5 5',
  apps:'M12 2l5 3v6l5 3v5l-5 3-5-3-5 3-5-3v-5l5-3V5zM7 5l5 3 5-3m-5 3v6l-5-3m5 3 5-3m-5 3v5m-10-5 5 3 5-3 5 3 5-3M7 17v5m10-5v5',
  thread:'M3 5q0-2 2-2h10q2 0 2 2v7q0 2-2 2H8l-5 4zm7 13h6l5 4V9',
  panorama:'M3 4q9 5 18 0v16q-9-5-18 0ZM6 13l4-3m8 2-2-2-5 5',
  suit:'M5 8h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5q-2 0-2-2v-8q0-2 2-2zM12 3v5m-2-5h4M8 13v2m8-2v2M1 12v4m22-4v4',
  angle:'M12 2l9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10',
  x:'M6 6l12 12M6 18 18 6',
  mark:'M3 4v11a6 6 0 1 0 6-6H6M17 3v6m-3-3h6M8 16h.1',
  sky:'M20 15a9 9 0 0 1-11-11 9 9 0 1 0 11 11M17 3v6m-3-3h6',
  focus:'M4 8V5q0-1 1-1h3m8 0h3q1 0 1 1v3m0 8v3q0 1-1 1h-3m-8 0H5q-1 0-1-1v-3m4-4a4 4 0 1 0 8 0 4 4 0 1 0-8 0',
  reset:'M17 12a5 5 0 1 0-10 0 5 5 0 1 0 10 0M3 12h4m10 0h4M12 3v4m0 10v4',
  play:'M8 5l11 7-11 7z',pause:'M8 5v14m8 0V5',again:'M3 11a9 9 0 1 1 2.4 7M3 4v7h7',
  back:'M15 5l-7 7 7 7',next:'M9 5l7 7-7 7',out:'M6 18 18 6M7 6h11v11'
}
const rooms=[
 'M11 3q0 8-8 9 8 1 8 9 1-8 9-9-8-1-9-9m7-1v5m-2.5-2.5h5',
 'M9 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3M9 3h6v4H9zM8 13l3 3 5-6',
 'M9 12a4 4 0 1 0 0-8 4 4 0 1 0 0 8M2 21q0-6 7-6t7 6m1-16a4 4 0 0 1 0 7m5 9q0-5-4-6',
 'M4 19v-5m5 5v-8m5 8v-4m5 4V8M3 10l6-6 5 6 6-7',
 'M3 13v6q0 1 1 1h16q1 0 1-1v-6l-4-9H7l-4 9h6a3 3 0 0 0 6 0h6',
 'M20 8H5a2 2 0 0 1 0-4h13v4m2 0v12H5q-2 0-2-2V6m17 6h-5v4h5',
 'M3 4q6-1 9 2 3-3 9-2v15q-6-1-9 2-3-3-9-2zM12 6v15'
]
export const tourPath=lang=>(lang==='uk'?'/':'/'+lang+'/')+'cloud/orbit/'
export function tourHTML(lang,js,css,video){
 const s=story[lang]
 return '<!doctype html><html lang="'+lang+'" dir="'+(lang==='he'?'rtl':'ltr')+'"><head>'+
 '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+
 '<meta name="theme-color" content="#080d20"><meta name="description" content="'+s.label+' · '+s.sample+'">'+
 '<title>bOS · Orbit · '+s.label+'</title><link rel="icon" href="/logo.svg">'+
 '<link rel="stylesheet" href="'+css+'"><script src="'+js+'" defer></script></head><body>'+
 sceneMarkup(lang,video)+'</body></html>\n'
}

export function sceneMarkup(lang,video){
 const s=story[lang],c=s.controls
 const a=practice[lang].actions
 const home=tourPath(lang).replace('orbit/','')
 const button=(name,key,inner=icon(art[name]))=>'<button id="'+name+'" type="button" aria-label="'+c[key]+'" title="'+c[key]+'">'+inner+'</button>'
 const roomsUI=s.rooms.map((label,i)=>'<button data-seat="'+i+'" aria-label="'+label+'" type="button">'+icon(rooms[i])+'<span>'+label+'</span></button>').join('')
 const tool=(id,bind,i,glyph,hide=false)=>'<button type="button" aria-label="'+a[i]+'" title="'+a[i]+(bind?' · '+bind:'')+'"'+(bind?' aria-keyshortcuts="'+bind+'"':'')+
    (hide?' data-console-pad="'+id+'" hidden':' id="'+id+'"')+'>'+icon(glyph)+(hide?'<span>'+a[i]+'</span>':'')+'</button>'
 const pads=[art.apps,rooms[3],art.thread].map((svg,i)=>tool(i+3,'GDT'[i],i,svg,true)).join('')
 const steps=s.chapters.map(([title],i)=>'<button data-cue="'+i+'" type="button" title="'+title+'" aria-label="'+title+'"><i></i></button>').join('')
 return '<main class="b3 cloud-world" aria-label="'+s.label+'" data-status="loading">'+
 '<section class="view" aria-label="'+s.info+'" tabindex="0">'+roomsUI+pads+'</section>'+
 '<header>'+(video?'<a class="brand" aria-label="'+c[9]+'" href="'+home+'">'+icon(art.mark)+'<bdi>bOS <span>Orbit</span></bdi></a>':'')+
 '<span class="sample">'+s.sample+'</span><nav aria-label="'+s.settings+'">'+tool('sound','M',5,art.sound)+button('sky',2)+button('reset',7)+button('focus',1)+
 (video?'<a class="open" href="'+home+'#start" aria-label="'+s.space+'"><span>'+s.space+'</span>'+icon(art.out)+'</a>':'')+'</nav></header>'+
 '<button id="rank" type="button" aria-label="'+a[4]+'"></button>'+
 '<div class="cue-tools" role="group" aria-label="'+a[11]+'">'+tool('apps','G',0,art.apps)+tool('stats','D',1,rooms[3])+tool('thread','T',2,art.thread)+
 tool('span','V',3,art.panorama)+tool('suit','L',4,art.suit)+'</div>'+
 '<section id="practice" hidden aria-labelledby="sample-title"><div class="sample-heading"><strong id="sample-title"></strong>'+
 tool('angle','V',6,art.angle)+tool('dismiss','Esc',8,art.x)+'</div><div id="field"></div><div id="controls"></div></section>'+
 '<div id="bay"></div>'+
 '<section class="bar" aria-label="'+s.label+'">'+
 '<div class="summary" aria-live="polite" aria-atomic="true"><div><bdi id="ordinal">01 / 09</bdi><strong id="moment">'+s.label+'</strong></div>'+
 '<p id="caption">'+s.info+'</p></div>'+
 '<div class="transport" dir="ltr">'+button('back',3)+button('toggle',5,icon(art.play)+icon(art.pause)+icon(art.again))+button('next',6)+'</div>'+
 '<div class="decision"><button type="button" id="revise">'+s.choice[0]+'</button><button type="button" id="approve">'+s.choice[1]+'</button></div>'+
 '<div class="reel" dir="ltr">'+steps+'</div></section>'+
 '<div class="waiting" aria-hidden="true">'+icon(art.mark)+'</div>'+
 (video?'<div class="fallback"><p>'+s.film+'</p><a href="'+video+'">'+c[8]+'</a></div>'+
 '<noscript><a class="video" href="'+video+'">'+c[8]+'</a></noscript>':'')+'</main>'
}
