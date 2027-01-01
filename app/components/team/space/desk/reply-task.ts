// Suggest plain text to the member's existing self-task form. This file
// never interprets commands, follows links, or assigns work to other people.
const marker=/^(?:[•‣*+–—-]|(?:\(\d{1,3}\)|\d{1,3}[.)]))\s+/u
const done=/^(?:\[[xX✓]\]|✅|☑️?)(?:\s|$)/u
const pending=/^\[ \]\s*/u
const fence=/^\s*(```|~~~)/u
function title(text:string){
  return text.replace(/\s+/gu,' ').trim().replace(/^#{1,6}\s+/,'')
    .replace(/^(\*\*|__|`)(.+)\1$/u,'$2').trim()
}

export function replyTask(answer:string,selected=''){
  const steps:string[]=[],plain:string[]=[]
  let inside=''
  for(const raw of answer.split(/\r?\n/)){
    const delimiter=raw.match(fence)?.[1]
    if(delimiter){
      if(!inside||inside===delimiter)inside=inside?'':delimiter
      continue
    }
    if(inside)continue
    const row=raw.trim()
    const content=row.replace(marker,'')
    if(done.test(content))continue
    const value=title(content.replace(pending,''))
    if(!value||/^[-_* ]+$/.test(value))continue
    if(content!==row||pending.test(content))steps.push(value)
    else plain.push(value)
  }
  const picked=selected.trim()
  const first=picked&&answer.includes(picked)?title(picked):''
  const lines=Array.from(new Set([first,...(steps.length?steps:plain)].filter(Boolean)))
  return {title:lines[0]??'',lines:lines.length>1?lines:undefined,keep:true as const}
}

// Browser selection may belong to another private message, a task or the
// composer. Both endpoints must resolve to this exact plain-text response.
export function selectedAnswer(button:HTMLButtonElement){
  const node=button.closest('.orb-response')?.querySelector('[data-reply-text]')
  const mark=button.ownerDocument.getSelection()
  return node&&mark&&!mark.isCollapsed&&mark.rangeCount===1&&node.contains(mark.anchorNode)&&node.contains(mark.focusNode)
    ?mark.toString():''
}
