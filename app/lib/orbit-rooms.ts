// A room can have a private work thread within bOS. The optional native
// Codex link belongs to one owner and remembers only where to put the camera.
// Neither a room name nor a device bookmark authorizes any workspace action.
export const nativeRooms=['dot','team','plan','traffic','leads','finance','standards'] as const
export type NativeRoom=typeof nativeRooms[number]
export type Anchors=Partial<Record<NativeRoom,string>>
export const nativeRoom=(key:unknown)=>nativeRooms.find(room=>key===room)
export const pinnedRoom=(links:Anchors|undefined,fingerprint?:string)=>
  fingerprint?nativeRooms.find(room=>links?.[room]===fingerprint):undefined
