// A name is just text until the sender selects a specific person in this room.
// Re-check word boundaries after edits. Never interpret email addresses or URLs.
export type Mention={handle:string;ref:string}
export type MentionChoice=Mention&{label:string}
export type MentionView={handle:string;mine:boolean;ref?:string}
export const mentionLimit=8

export function* namesIn(text:string){
  for(const m of text.matchAll(/(?:^|[\s([{„«“"'])@([\p{L}\p{M}\p{N}_]{1,48})(?![\p{L}\p{M}\p{N}_@])/gu)){
    const end=m.index+m[0].length
    yield {start:end-m[1].length-1,end,handle:m[1]}
  }
}
export function mentionsIn(text:string,entries?:Mention[]){
  if(!entries?.length)return
  const names=new Set(Array.from(namesIn(text),m=>m.handle))
  const found=entries.filter(person=>names.has(person.handle))
  if(found.length)return found
}
export function startingName(text:string,caret:number){
  const m=/(?:^|[\s([{„«“"'])@([\p{L}\p{M}\p{N}_]{0,48})$/u.exec(text.slice(0,caret))
  if(!m||/^[\p{L}\p{M}\p{N}_@]/u.test(text.slice(caret)))return
  return {start:caret-m[1].length-1,caret,query:m[1].toLowerCase()}
}
