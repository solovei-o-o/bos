import {createInterface} from 'node:readline/promises'
import {Writable} from 'node:stream'
import {check} from './instance.mjs'
export async function localInput(configure){
  const out=(...values)=>console.log(...values)
  check(process.stdin.isTTY&&process.stdout.isTTY,'Run setup in a private interactive terminal')
  let hidden=false
  const stream=new Writable({write(str,encoding,done){if(!hidden)process.stdout.write(str,encoding);done()}})
  const rl=createInterface({input:process.stdin,output:stream,terminal:true,historySize:0})
  const ask=async(label,secret=false)=>{
    process.stdout.write(label+'  ')
    try{hidden=secret;return await rl.question('')}finally{hidden=false;if(secret)out()}
  }
  try{
    out(configure?'bOS X  ·  Kubernetes':'Workspace bOS  ·  Локальне встановлення')
    const options=configure?await configure(ask):{}
    const company=await ask('Назва компанії')
    const email=await ask('Робоча пошта власника')
    const password=await ask('Пароль від 16 символів, введення приховано',true)
    check(password===await ask('Повторіть пароль',true),'Паролі відрізняються')
    return {...options,company,email,password}
  }finally{rl.close()}
}
