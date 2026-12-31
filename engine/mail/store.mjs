import {randomUUID} from 'node:crypto'
import {address,local,localAddress,mid,tag,seal,open,uid,hex,brief} from './message.mjs'

const fail=(error=400,code='invalid_mail')=>({error,code})
const roles=new Set(['owner','buyer','finance','assistant'])
const partSize=96*1024
export class MailStore{
  constructor(storage,config,provider){
    this.storage=storage
    this.c=config
    this.provider=provider
    const db=storage.sql
    this.rows=(s,...a)=>db.exec(s,...a).toArray()
    db.exec('CREATE TABLE IF NOT EXISTS addresses (id TEXT PRIMARY KEY, active INTEGER NOT NULL, owner TEXT NOT NULL, box TEXT NOT NULL)')
    db.exec('CREATE TABLE IF NOT EXISTS letters (id TEXT PRIMARY KEY, addr TEXT NOT NULL, dedupe TEXT UNIQUE NOT NULL, sent INTEGER NOT NULL, unread INTEGER NOT NULL, archived INTEGER NOT NULL, state TEXT NOT NULL, at INTEGER NOT NULL, preview TEXT NOT NULL)')
    db.exec('CREATE INDEX IF NOT EXISTS folder ON letters(addr,archived,sent,at DESC)')
    db.exec('CREATE TABLE IF NOT EXISTS payloads (id TEXT NOT NULL, part INTEGER NOT NULL, ord INTEGER NOT NULL, content TEXT NOT NULL, PRIMARY KEY (id,part,ord))')
    db.exec('CREATE TABLE IF NOT EXISTS log (at INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL)')
    const admin='admin@'+config.domain
    this.root=tag(config,'addr',admin)
    if(!this.row(this.root))this.add(admin,'owner','system')
  }
  log(actor,action,target){
    this.rows('INSERT INTO log VALUES (?,?,?,?)',Date.now(),actor,action,target)
  }
  row(id){return this.rows('SELECT * FROM addresses WHERE id=?',id)[0]}
  add(email,actor,by){
    const id=tag(this.c,'addr',email)
    this.rows('INSERT INTO addresses VALUES(?,1,?,?)',id,actor,seal(this.c,'address/'+id,email))
    this.log(by,'create',id)
    return id
  }
  accepts(email){
    const match=localAddress(this.c,email)
    return Boolean(match&&this.row(tag(this.c,'addr',match))?.active)
  }
  chunk(id,part,data){
    for(let i=0,n=0;i<Math.max(1,data.length);i+=partSize,n++){
      this.rows('INSERT INTO payloads VALUES(?,?,?,?)',id,part,n,seal(this.c,['part',id,part,n].join('/'),data.slice(i,i+partSize)))
    }
  }
  read(id,part){
    const data=this.rows('SELECT ord,content FROM payloads WHERE id=? AND part=? ORDER BY ord',id,part)
    return data.map(({ord,content})=>open(this.c,['part',id,part,ord].join('/'),content)).join('')
  }
  put(dst,hash,message,sent){
    const {meta,text,files}=message,id=randomUUID()
    const preview={...meta,excerpt:brief(text),files:files.map(({name,size})=>({name,size}))}
    const inserted=this.rows('INSERT OR IGNORE INTO letters VALUES (?,?,?,?,?,0,?,?,?) RETURNING id',id,dst,hash,+sent,+!sent,sent?'pending':'received',Date.now(),seal(this.c,'summary/'+id,preview))
    if(!inserted.length)return
    this.chunk(id,0,text)
    files.forEach(({data},i)=>this.chunk(id,i+1,data))
    return id
  }
  async inbound(message){
    const dst=tag(this.c,'addr',message.meta.to)
    if(!this.row(dst)?.active)return false
    this.storage.transactionSync(()=>{
      const id=this.put(dst,message.fingerprint,message,false)
      if(id)this.log('mail','inbound',id)
    })
    await this.storage.sync()
    return true
  }
  async run(auth,b){
    if(!auth||!hex(auth.actor)||!roles.has(auth.role)||!b||typeof b.action!=='string')return fail(403,'not_available')
    const {actor,role}=auth,admin=role==='owner',c=this.c
    const roster=admin?auth.roster:[]
    if(admin&&(!Array.isArray(roster)||roster.length>32||!roster.some(x=>x.key===actor&&x.role==='owner')))return fail(403,'not_available')
    const boxes=this.rows('SELECT id,active,owner,box FROM addresses ORDER BY rowid')
      .filter(x=>admin||x.active&&x.owner===actor)
      .map(x=>({id:x.id,email:open(c,'address/'+x.id,x.box),active:!!x.active,root:x.id===this.root,member:x.owner==='owner'?'owner':x.owner}))
    if(b.action==='create'||b.action==='toggle'){
      if(!admin)return fail(403,'not_available')
      if(b.action==='create'){
        if(!local(b.local)||boxes.length>=128||!(b.member==='owner'||hex(b.member)&&roster.some(x=>x.key===b.member&&x.role!=='owner')))return fail()
        const email=b.local+'@'+c.domain
        if(!address(email))return fail()
        if(this.row(tag(c,'addr',email)))return fail(409,'existing_address')
        const id=this.storage.transactionSync(()=>this.add(email,b.member,actor))
        return {ok:true,id}
      }
      if(b.id===this.root||typeof b.enable!=='boolean'||!boxes.some(x=>x.id===b.id))return fail()
      this.storage.transactionSync(()=>{
        this.rows('UPDATE addresses SET active=? WHERE id=?',+b.enable,b.id)
        this.log(actor,b.enable?'enable':'disable',b.id)
      })
      return {ok:true}
    }
    if(b.action==='list'){
      if(!['inbox','sent','archive'].includes(b.folder)||!Number.isInteger(b.page)||b.page<0||b.page>50000)return fail()
      const filter=b.address?boxes.filter(x=>x.id===b.address):boxes
      if(b.address&&!filter.length)return fail(403,'not_available')
      const placeholders=filter.map(()=>'?').join(','),ids=filter.map(x=>x.id)
      const where=b.folder==='archive'?'archived=1':b.folder==='sent'?'archived=0 AND sent=1':'archived=0 AND sent=0'
      const rows=filter.length?this.rows('SELECT * FROM letters WHERE addr IN ('+placeholders+') AND '+where+' ORDER BY at DESC,rowid DESC LIMIT 21 OFFSET ?',...ids,b.page*20):[]
      const unread=filter.length?this.rows('SELECT COUNT(*) n FROM letters WHERE addr IN ('+placeholders+') AND archived=0 AND unread=1',...ids)[0].n:0
      return {domain:c.domain,admin,boxes,unread,canSend:!!this.provider,
        roster:admin?roster.filter(x=>x.role!=='owner').map(({name,key,role})=>({name,key,role})):[],
        rows:rows.slice(0,20).map(r=>this.summary(r)),more:rows.length>20}
    }
    if(b.action==='send')return this.outbound(actor,boxes,b)
    if(!uid(b.id))return fail()
    const row=this.rows('SELECT * FROM letters WHERE id=?',b.id)[0]
    if(!row||!boxes.some(x=>x.id===row.addr))return fail(404,'not_available')
    if(b.action==='open'){
      this.rows('UPDATE letters SET unread=0 WHERE id=?',row.id)
      this.log(actor,'open',row.id)
      return {...this.summary(row),unread:false,text:this.read(row.id,0)}
    }
    if(b.action==='file'){
      const f=Number.isInteger(b.index)&&b.index>=0&&this.summary(row).files[b.index]
      if(!f)return fail()
      this.log(actor,'file',row.id)
      return {...f,base64:this.read(row.id,b.index+1)}
    }
    if(b.action==='mark'&&typeof b.value==='boolean'&&['archived','unread'].includes(b.flag)){
      if(b.flag==='unread'&&row.sent)return fail()
      this.rows('UPDATE letters SET '+b.flag+'=? WHERE id=?',+b.value,row.id)
      this.log(actor,b.flag+(b.value?'.on':'.off'),row.id)
      return {ok:true}
    }
    return fail()
  }
  summary(r){
    const m=open(this.c,'summary/'+r.id,r.preview)
    return {id:r.id,box:r.addr,state:r.state,sent:!!r.sent,unread:!!r.unread,archived:!!r.archived,at:r.at,
      from:m.from,name:m.name,to:m.to,subject:m.subject,reply:m.reply,files:m.files,excerpt:m.excerpt}
  }
  async outbound(actor,boxes,b){
    const from=boxes.find(x=>x.id===b.address&&x.active)
    if(!from||!this.provider)return fail(403,'not_available')
    if(!uid(b.nonce)||!address(b.to)||b.confirm!==true||typeof b.subject!=='string'||!b.subject.trim()||
       b.subject.length>210||/[\p{Cc}\u202A-\u202E\u2066-\u2069]/u.test(b.subject)||
       typeof b.text!=='string'||!b.text.trim()||b.text.length>24000||b.text.includes('\0'))return fail()
    const headers={}
    if(b.replyTo){
      if(!uid(b.replyTo))return fail()
      const r=this.rows('SELECT * FROM letters WHERE id=? AND addr=? AND sent=0',b.replyTo,from.id)[0]
      if(!r)return fail(404,'not_available')
      const msg=open(this.c,'summary/'+r.id,r.preview)
      if(msg.reply!==b.to)return fail()
      if(mid(msg.messageId)){
        headers['In-Reply-To']=msg.messageId
        headers['References']=msg.messageId
      }
    }
    const meta={from:from.email,to:address(b.to),subject:b.subject.trim(),reply:'',name:'',messageId:''}
    const dedupe=tag(this.c,'send',actor+'/'+b.nonce)
    const previous=this.rows('SELECT id,state FROM letters WHERE dedupe=?',dedupe)[0]
    if(previous)return fail(409,'already_submitted')
    if(this.rows('SELECT COUNT(*) n FROM log WHERE actor=? AND action=? AND at>?',actor,'submit',Date.now()-60000)[0].n>=12)return fail(429,'mail_limit')
    const id=this.storage.transactionSync(()=>{
      const id=this.put(from.id,dedupe,{meta,text:b.text,files:[]},true)
      if(id)this.log(actor,'submit',id)
      return id
    })
    if(!id)return fail(409,'already_submitted')
    // A provider timeout is ambiguous. Persist the reservation first and
    // never submit again from a browser retry, a reload, or a duplicate RPC.
    await this.storage.sync()
    let state='review',code='delivery_unknown'
    if(!this.row(from.id)?.active)state='blocked'
    else try{
      const result=await this.provider.send({from:from.email,to:meta.to,subject:meta.subject,text:b.text,
        ...(Object.keys(headers).length?{headers}:{})})
      if(result&&typeof result.messageId==='string'&&result.messageId){
        state='accepted';code='accepted'
        const receipt=seal(this.c,'summary/'+id,{...meta,messageId:result.messageId,excerpt:brief(b.text),files:[]})
        this.rows('UPDATE letters SET preview=? WHERE id=?',receipt,id)
      }
    }catch(e){
      if(['E_RECIPIENT_NOT_ALLOWED','E_SENDER_NOT_VERIFIED','E_ADDRESS_SUPPRESSED','E_INVALID_EMAIL','E_TOO_MANY_REQUESTS','E_QUOTA_EXCEEDED'].includes(e?.code)){
        state='blocked';code='sending_restricted'
      }
    }
    this.rows('UPDATE letters SET state=? WHERE id=?',state,id)
    this.log(actor,state,id)
    await this.storage.sync()
    return {id,state,code}
  }
}
