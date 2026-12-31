// Publishing, handoff and the key screen advertise the same configured intake.
export function intakeURL(configured?:string) {
  if(!configured)return null
  try {
    const url=new URL(configured)
    if(url.protocol==='https:'&&!url.username&&!url.password&&!url.search&&!url.hash&&url.pathname==='/v1/leads')return url
  }catch{/* A missing or invalid URL cannot be offered to visitors. */}
  return null
}
export const publicPagesOrigin=(configured?:string)=>intakeURL(configured)?.origin??null
