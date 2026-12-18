import {createHash,createPrivateKey,createPublicKey} from 'node:crypto'
import {verifyPages,verifyReceipt} from '../../instructions/check-receipt.mjs'

const digest=data=>createHash('sha256').update(data).digest('hex')
const valid=ok=>{if(!ok)throw Error('Document integrity check failed')}

function verifyFile(db,file){
  // Read one page at a time. Close both iterator and byte buffer on a
  // partial read or early failure. No image rendering or decoding is needed.
  function* pages(){
    const rows=db.prepare('SELECT page,content FROM bos_pages WHERE file=? ORDER BY page')
    let i=0
    for(const r of rows.iterate(file.id)){
      try{valid(r.page===++i);yield r.content}finally{r.content?.fill(0)}
    }
  }
  valid(verifyPages(pages(),file))
}
function verifyDocument(db,row,seal,pages){
  valid(['pending','superseded','returned','signed'].includes(row.status))
  valid((row.status==='signed')===(row.receipt!==null))
  valid(row.hash===digest(row.content))
  const content=JSON.parse(row.content)
  valid(content.document===row.id&&content.revision===row.revision&&content.issued===row.issued)
  if(content.attachment!==null){
    const a=content.attachment
    const file=db.prepare('SELECT id,title,bytes,pages,hash FROM bos_files WHERE room=? AND id=?').get(row.room,a.id)
    valid(file&&file.hash===a.hash&&file.title===a.title&&file.pages===a.pages)
    if(pages)verifyFile(db,file)
  }
  const receipt=row.receipt===null?null:JSON.parse(row.receipt)
  if(row.status==='signed')valid(seal&&verifyReceipt({content,receipt},digest(seal)))
  return {content,receipt}
}

export function readDocument(db,row){
  try{
    const seal=db.prepare('SELECT verify_key FROM bos_seal WHERE singleton=1').get()
    valid(seal)
    return verifyDocument(db,row,seal.verify_key,true)
  }catch{return null}
}

// Run only in the offline doctor, backup and restore paths. Rows remain
// local. Return aggregate counts, never customer metadata or key material.
export function auditDocuments(db){
  const report={verifiedFiles:0,verifiedPages:0,verifiedDocuments:0,verifiedReceipts:0}
  try{
    const seal=db.prepare('SELECT verify_key,signing_key FROM bos_seal WHERE singleton=1').get()
    if(seal){
      const publicKey=createPublicKey(createPrivateKey(seal.signing_key))
      valid(publicKey.asymmetricKeyType==='ml-dsa-65'&&publicKey.export({format:'pem',type:'spki'})===seal.verify_key)
    }
    for(const file of db.prepare('SELECT id,bytes,pages,hash FROM bos_files').iterate()){
      verifyFile(db,file)
      report.verifiedFiles++
      report.verifiedPages+=file.pages
    }
    for(const row of db.prepare('SELECT id,room,revision,issued,content,hash,status,receipt FROM bos_documents_issued').iterate()){
      valid(seal)
      const {receipt}=verifyDocument(db,row,seal.verify_key,false)
      report.verifiedDocuments++
      if(receipt)report.verifiedReceipts++
    }
    return report
  }catch{throw Error('Document integrity check failed')}
}
