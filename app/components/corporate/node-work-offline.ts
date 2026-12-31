import {registerLanguages} from '../i18n/uk.ts'
import type {Locale} from '../i18n/core';

const words=registerLanguages({
  en:{title:'Offline project draft',help:'Enter the recovery key you kept separately. This editor works on this device without an internet connection.',key:'Recovery key',open:'Open draft',notes:'Private notes',team:'Update for the team',save:'Download updated copy',lock:'Lock draft',sync:'To share an update, reopen your project in Core, restore the file and review the text for the team.',invalid:'Could not open the draft. Check the key and the file.',error:'Could not save the file. Leave this window open and try again.',saved:'Updated encrypted copy downloaded. Keep it and your recovery key.',leave:'Changes have not been downloaded. Close this draft?',unsupported:'Open this file in a browser with secure file encryption support.'},
  ru:{title:'Черновик без интернета',help:'Введите ключ, который вы сохранили отдельно. Редактор работает на этом устройстве без подключения к сети.',key:'Ключ восстановления',open:'Открыть черновик',notes:'Личные заметки',team:'Сообщение для команды',save:'Скачать обновлённую копию',lock:'Закрыть черновик',sync:'Чтобы поделиться результатом, снова откройте свой проект в Core, восстановите файл и проверьте сообщение для команды.',invalid:'Не удалось открыть черновик. Проверьте ключ и файл.',error:'Не удалось сохранить файл. Оставьте окно открытым и попробуйте ещё раз.',saved:'Обновлённая зашифрованная копия скачана. Сохраните её и ключ восстановления.',leave:'Изменения ещё не скачаны. Закрыть черновик?',unsupported:'Откройте файл в браузере с поддержкой шифрования.'},
  he:{title:'טיוטת פרויקט ללא חיבור',help:'יש להזין את מפתח השחזור שנשמר בנפרד. העורך פועל במכשיר הזה גם ללא חיבור לאינטרנט.',key:'מפתח שחזור',open:'פתיחת הטיוטה',notes:'הערות פרטיות',team:'עדכון לצוות',save:'הורדת עותק מעודכן',lock:'נעילת הטיוטה',sync:'כדי לשתף עדכון יש לפתוח שוב את הפרויקט ב־Core, לשחזר את הקובץ ולבדוק את הטקסט לצוות.',invalid:'פתיחת הטיוטה נכשלה. יש לבדוק את הקובץ ואת המפתח.',error:'שמירת הקובץ נכשלה. יש להשאיר את החלון פתוח ולנסות שוב.',saved:'עותק מוצפן מעודכן הורד. יש לשמור אותו ואת מפתח השחזור.',leave:'השינויים עדיין לא הורדו. האם לסגור את הטיוטה?',unsupported:'יש לפתוח את הקובץ בדפדפן שתומך בהצפנה.'}
});

// The downloaded file contains this fixed, hash-pinned script and one ciphertext envelope.
// Its on-disk template is captured before the user types. Saving replaces only the old envelope.
const program=String.raw`(() => {
  'use strict';
  const id = name => document.getElementById(name);
  const strings = JSON.parse(id('labels').textContent);
  const envelope = id('core-envelope').textContent;
  const original = '<!doctype html>\n' + document.documentElement.outerHTML;
  const format = 'core-work-1', utf8 = new TextEncoder(), utf8read = new TextDecoder('utf-8',{fatal:true});
  let activeEnvelope = envelope, doc = null, key = null, busy = false, changed = false;
  function encode(bytes) {
    return btoa(Array.from(bytes, n => String.fromCharCode(n)).join('')).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  }
  function decode(value) {
    if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) throw Error('invalid');
    return Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')), c => c.charCodeAt(0));
  }
  function setBusy(value) {
    busy=value; id('login').disabled=value; id('editing').disabled=value;
  }
  function message(value) { id('status').textContent=value; }
  function lock() {
    doc=null;key=null;changed=false;
    id('key').value='';id('notes').value='';id('team').value='';
    id('editor').hidden=true;id('unlock').hidden=false;message('');id('key').focus();
  }
  document.querySelectorAll('[data-label]').forEach(e=>e.textContent=strings[e.dataset.label]);
  id('unlock').addEventListener('submit',async e=>{
    e.preventDefault(); if(busy)return;setBusy(true);message('');
    try {
      const input=id('key').value.trim();
      if(!/^[A-Za-z0-9_-]{43}$/.test(input))throw Error('key');
      const sealed=JSON.parse(activeEnvelope);
      if(sealed.format!==format||sealed.iv.length!==16)throw Error('file');
      const entered=await crypto.subtle.importKey('raw',decode(input),'AES-GCM',false,['encrypt','decrypt']);
      const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(sealed.iv),additionalData:utf8.encode(format)},entered,decode(sealed.data));
      const record=JSON.parse(utf8read.decode(clear));
      if(typeof record.privateNote!=='string'||typeof record.teamUpdate!=='string'||record.privateNote.length>4000||record.teamUpdate.length>1200)throw Error('file');
      doc=record;key=entered;id('key').value='';id('notes').value=doc.privateNote;id('team').value=doc.teamUpdate;
      id('unlock').hidden=true;id('editor').hidden=false;
    } catch {message(strings.invalid);} finally {setBusy(false);if(doc)id('notes').focus();}
  });
  id('editor').addEventListener('input',()=>{changed=true;message('');});
  id('editor').addEventListener('submit',async e=>{
    e.preventDefault();if(busy||!doc||!key)return;setBusy(true);
    try {
      const updated={...doc,privateNote:id('notes').value,teamUpdate:id('team').value};
      const iv=crypto.getRandomValues(new Uint8Array(12));
      const bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:utf8.encode(format)},key,utf8.encode(JSON.stringify(updated)));
      const contents=JSON.stringify({format,iv:encode(iv),data:encode(new Uint8Array(bytes))});
      const url=URL.createObjectURL(new Blob([original.replace(envelope,contents)],{type:'text/html;charset=utf-8'}));
      const a=document.createElement('a');a.href=url;a.download='Core-draft.corework.html';a.click();setTimeout(()=>URL.revokeObjectURL(url),1200);
      activeEnvelope=contents;doc=updated;changed=false;message(strings.saved);
    } catch {message(strings.error);} finally {setBusy(false);}
  });
  id('lock').addEventListener('click',()=>{if(!busy&&(!changed||window.confirm(strings.leave)))lock();});
  window.addEventListener('beforeunload',event=>{if(changed){event.preventDefault();event.returnValue='';}});
  window.addEventListener('pageshow',event=>{if(event.persisted)lock();});
  if(!window.crypto?.subtle){message(strings.unsupported);id('login').disabled=true;}
})();`;
const css=`*{box-sizing:border-box}html{color-scheme:dark;background:#101010;color:#f5f1ea;font:16px/1.5 system-ui,-apple-system,sans-serif}body{margin:0}main{max-width:44rem;margin:auto;padding:clamp(1rem,5vw,3rem)}h1{font-size:clamp(1.7rem,5vw,2.6rem);line-height:1.1;margin:1.5rem 0}p{color:#d3cdc1}fieldset{margin:0;padding:0;border:0}label{display:grid;gap:.45rem;margin:1.1rem 0;font-weight:600}input,textarea{color:inherit;background:#1a1917;border:1px solid #675f4f;border-radius:.75rem;padding:.72rem;width:100%;font:inherit}textarea{resize:vertical}button{font:inherit;font-weight:600;padding:.62rem .95rem;min-height:44px;border-radius:.75rem;border:1px solid #504a3f;background:#24211b;color:inherit;cursor:pointer}button[type=submit]{background:#e8c688;color:#261e11;border-color:transparent}button:focus-visible,textarea:focus-visible,input:focus-visible{outline:2px solid #f3d99d;outline-offset:3px}.buttons{display:flex;flex-wrap:wrap;gap:.65rem}#status{color:#f1d59e}form[hidden]{display:none}`;
function safeJson(value:unknown){return JSON.stringify(value).replace(/</g,'\\u003c');}

export async function offlineDocument(file:string, locale:Locale) {
  const envelope=JSON.parse(file) as {format:string;iv:string;data:string};
  if(envelope?.format!=='core-work-1'||!/^[A-Za-z0-9_-]{16}$/.test(envelope.iv)||!/^[A-Za-z0-9_-]+$/.test(envelope.data))throw Error('file');
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(program));
  const pin=btoa(String.fromCharCode(...new Uint8Array(hash)));
  const labels=words[locale];
  return '<!doctype html><html lang="'+locale+'" dir="'+(locale==='he'?'rtl':'ltr')+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'sha256-'+pin+'\'; style-src \'unsafe-inline\'; connect-src \'none\'; form-action \'none\'; base-uri \'none\'; object-src \'none\'">'+
    '<title>'+labels.title+'</title><style>'+css+'</style></head><body><main><h1>'+labels.title+'</h1>'+
    '<form id="unlock" autocomplete="off"><p data-label="help"></p><fieldset id="login"><label><span data-label="key"></span><input id="key" type="password" dir="ltr" required maxlength="64" autocomplete="off"></label><button type="submit" data-label="open"></button></fieldset></form>'+
    '<form id="editor" hidden autocomplete="off"><fieldset id="editing"><label><span data-label="notes"></span><textarea id="notes" rows="7" maxlength="4000" dir="auto" spellcheck="false"></textarea></label>'+
    '<label><span data-label="team"></span><textarea id="team" rows="4" maxlength="1200" dir="auto" spellcheck="false"></textarea></label>'+
    '<div class="buttons"><button type="submit" data-label="save"></button><button type="button" id="lock" data-label="lock"></button></div></fieldset><p data-label="sync"></p></form><p role="status" id="status"></p></main>'+
    '<script id="labels" type="application/json">'+safeJson(labels)+'</script><script id="core-envelope" type="application/json">'+safeJson({format:envelope.format,iv:envelope.iv,data:envelope.data})+'</script><script>'+program+'</script></body></html>';
}

