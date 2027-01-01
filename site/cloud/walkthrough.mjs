// Only the isolated, synthetic timeline is recorded. Keep all reviewed
// clips addressable, including the previous launch's deep links.
import {story} from './orbit/story.mjs'
const file='bOS-Cloud-8.3.0.mp4'
const digest='3d63df98e13e9f6b44a8c62970c0d22f100cfdfec76dd25e7f37197323dfca6c'
const size=19973468
const path='/cloud/'+file
export const previous=[{
 file:'bOS-Cloud-8.2.0.mp4',path:'/cloud/bOS-Cloud-8.2.0.mp4',size:19650223,
 digest:'f18ab24337feca4283c667c6a8fe472128a68e8ed2bba6c42adb51600bb00418'
},{
 file:'bOS-Cloud-8.1.1.mp4',path:'/cloud/bOS-Cloud-8.1.1.mp4',size:7295756,
 digest:'56a8dfb43505467deb58d7679589f17b223879b93b72aece1c48c11f9a141b37'
}]
const times=[0,3190,7250,11480,15470,19480,23850,27880,32540,36800]
const copy={
 uk:['Переглянути відео','Сцена Orbit на тестових даних'],
 en:['Watch the tour','Orbit walkthrough with sample data'],
 ru:['Посмотреть видео','Сцена Orbit на тестовых данных'],
 he:['צפייה בסרטון','הדגמת Orbit עם נתוני דוגמה']
}
const scenes=Object.fromEntries(Object.entries(story).map(([lang,s])=>
 [lang,[...copy[lang],...s.chapters.map(([,caption])=>caption)]]))
const languages={uk:'Українська',en:'English',ru:'Русский',he:'עברית'}
const time=n=>new Date(n).toISOString().slice(11,23)
export const movie={file,digest,size,path}
export function captions(lang){
 const rows=scenes[lang].slice(2)
 if(rows.length!==times.length-1||rows.some(l=>/[<>\\\n]/.test(l)))throw Error('Check caption cues')
 return 'WEBVTT\n\n'+rows.map((l,i)=>time(times[i])+' --> '+time(times[i+1])+'\n'+l+'\n').join('\n')
}
export function viewer(lang,t){
 const [watch,sample]=scenes[lang]
 const tracks=Object.entries(languages).map(([l,label])=>'<track kind="subtitles" srclang="'+l+'" label="'+label+'" src="/cloud/'+l+'.vtt"'+(lang!=='uk'&&l===lang?' default':'')+'>').join('')
 return '<figure><div class="cinema"><video playsinline controls preload="none" width="1440" height="1024" poster="/cloud/preview.png" aria-label="'+sample+'" src="'+path+'">'+tracks+
 '</video></div><figcaption><button type="button" class="play" hidden><span aria-hidden="true">▶</span> '+watch+' · 0:37</button><a href="/cloud/preview.png">'+t[7]+' ↗</a></figcaption><small>'+sample+'</small></figure>'
}
// Reuse the portal’s bounded byte range streaming code. Only these fixed files
// are served inline. The signed distribution and its download handler stay intact.
export function videoWorker(source){
 const marker="if(image&&path===image.path)return installer(req,env,image,headers)"
 const content="const h=new Headers(headers),suffix=file.split('.').pop()"

 if(!source.includes(marker)||!source.includes(content))throw Error('Portal source changed')
 let result=source
  .replace("  html:'text/html;", "  vtt:'text/vtt; charset=utf-8',html:'text/html;")
  .replace(content,content+'\n      if(suffix==="html"&&/^(?:\\/(?:en|ru|he))?\\/cloud\\/index\\.html$/.test(file))h.set("Content-Security-Policy",headers["Content-Security-Policy"]+"; media-src \'self\'")')
 for(const {file,path,digest,size} of [movie,...previous]){
  const target={file,path,bytes:size,segments:[{path,offset:0,length:size}],etag:'"'+digest+'"'}
  result=result.replace(marker,marker+'\n      if(path==='+JSON.stringify(path)+'){\n        const clip=installer(req,env,'+JSON.stringify(target)+',headers)\n        if(clip.ok){clip.headers.set("Content-Type","video/mp4");clip.headers.set("Content-Disposition","inline")}\n        return clip\n      }')
 }
 return result
}
