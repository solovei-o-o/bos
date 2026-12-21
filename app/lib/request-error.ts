// The caller owns its namespace and fallback. Only short printable server
// messages with a matching code may appear in the workspace.
export function requestError(cause:unknown,code:RegExp){
  if(cause instanceof Error&&'code' in cause&&typeof cause.code==='string'&&code.test(cause.code)
    &&cause.message.length>0&&cause.message.length<=1000&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(cause.message))
    return cause.message
}
