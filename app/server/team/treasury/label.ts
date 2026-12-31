import {recordEnv} from '../private-records.ts'
import {seal,unpack} from '../sealed.ts'
import type {Team,TeamEnv} from '../access.ts'

const scope=(w:string,id:string)=>['treasury',w,id,'label']
export const labelFor=(env:TeamEnv,w:string,id:string,label:string)=>seal(env,scope(w,id),label)
export const readLabel=(t:Team,id:string,label:string)=>label.startsWith('ym1.')?unpack(recordEnv(t),scope(t.workspace,id),label):label
