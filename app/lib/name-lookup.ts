// Index only the list visible to the current viewer and render. As with
// Array.find, the first matching entry wins. Unknown ids remain readable.
export function nameLookup(rows?:readonly {id:string;name:string}[]){
  const names=new Map<string,string>()
  for(const {id,name} of rows??[])if(!names.has(id))names.set(id,name)
  return (id:string)=>names.get(id)||id
}
