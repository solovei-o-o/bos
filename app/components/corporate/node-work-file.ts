export type DraftFields = { id: string; revision: number; privateNote: string; teamUpdate: string };
export type DraftScope = { projectId: string; scopeKey: string };
type Archive = { format: 'core-work-1'; iv: string; data: string };
const format = 'core-work-1';
const text = new TextEncoder();
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const archiveLimit = 64 * 1024;
function encode(bytes: Uint8Array) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function decode(value: string) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('file');
  return Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
}
function validDraft(row: DraftFields) {
  return row && typeof row.id === 'string' && uuid.test(row.id) && Number.isSafeInteger(row.revision) && row.revision >= 0 &&
    typeof row.privateNote === 'string' && row.privateNote.length <= 4000 &&
    typeof row.teamUpdate === 'string' && row.teamUpdate.length <= 1200;
}
export async function sealDraft(scope: DraftScope, draft: DraftFields) {
  if (!validDraft(draft) || !scope.projectId || !scope.scopeKey) throw new Error('invalid');
  const key = await crypto.subtle.generateKey({name:'AES-GCM',length:256}, true, ['encrypt','decrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const payload = JSON.stringify({...scope,id:draft.id,revision:draft.revision,privateNote:draft.privateNote,teamUpdate:draft.teamUpdate});
  const encrypted = await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:text.encode(format)},key,text.encode(payload));
  const file: Archive = {format,iv:encode(iv),data:encode(new Uint8Array(encrypted))};
  return { file: JSON.stringify(file), key: encode(new Uint8Array(await crypto.subtle.exportKey('raw',key))) };
}
export async function openDraft(scope: DraftScope, raw: string, secret: string): Promise<DraftFields> {
  if (raw.length > archiveLimit || !/^[A-Za-z0-9_-]{43}$/.test(secret.trim())) throw new Error('file');
  // Imported HTML is inert text. Only its encrypted envelope is parsed in the office.
  const inside = raw.startsWith('<!doctype html>') ? raw.match(/<script id="core-envelope" type="application\/json">([^<]{1,50000})<\/script>/)?.[1] : raw;
  if (!inside) throw new Error('file');
  const file: Archive = JSON.parse(inside);
  if (!file || file.format !== format || typeof file.iv !== 'string' || file.iv.length !== 16) throw new Error('file');
  const key = await crypto.subtle.importKey('raw',decode(secret.trim()),'AES-GCM',false,['decrypt']);
  const bytes = await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(file.iv),additionalData:text.encode(format)},key,decode(file.data));
  const data = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  if (!validDraft(data)) throw new Error('file');
  if (data.projectId !== scope.projectId || data.scopeKey !== scope.scopeKey) throw new Error('scope');
  return {id:data.id,revision:data.revision,privateNote:data.privateNote,teamUpdate:data.teamUpdate};
}
