import type {z} from 'zod'

// The route supplies the public error. Never expose validation details.
export function parser(failure:()=>Error){
  return <T>(schema:z.ZodType<T>,value:unknown):T=>{
    const result=schema.safeParse(value)
    if(!result.success)throw failure()
    return result.data
  }
}
