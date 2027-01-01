// An inference host can only return the display text of an issued request.
export const workerPath='/__bos/x/work'
export const hex=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)
export function displayReply(raw){
  const first=raw?.choices?.[0]
  const msg=first?.message,text=msg?.content
  if(raw?.error||raw?.choices?.length!==1||first?.finish_reason!=='stop'||msg?.role!=='assistant'||
    msg.refusal||msg.function_call||msg.tool_calls||typeof text!=='string'||!text.trim()||text.length>5400)
    throw Error('Incomplete reply')
  return {choices:[{finish_reason:'stop',message:{role:'assistant',content:text.trim()}}]}
}
