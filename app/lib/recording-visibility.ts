/** Scope check for one lead. Playback always rechecks real, current permissions. */
export type RecordingVisibility =
  | {buyers:{id:string;name:string}[]}
  | {result:'test'|'desk'|'source'|'personal'|'meta'|'google'|'chatgpt'|'tiktok'}
