import { Buffer } from 'node:buffer';

export type KeyEnvironment = { CORP_VAULT_KEY_V1?: string; CORP_VAULT_ACTIVE_VERSION?: string };
export type CipherContext = { workspace: string; id: string; revision: number; version: number };
const encoder = new TextEncoder();

export function activeVersion(env: KeyEnvironment) {
  const version = env.CORP_VAULT_ACTIVE_VERSION ?? '1';
  if (!/^[1-9][0-9]{0,3}$/.test(version)) throw new Error('Vault key unavailable');
  return Number(version);
}

function additionalData(c: CipherContext, part: 'label'|'value') {
  return encoder.encode(JSON.stringify(['corp-vault-aes-gcm',1,c.workspace,c.id,c.revision,c.version,part]));
}

async function key(env: KeyEnvironment, version: number) {
  if (!Number.isInteger(version) || version < 1 || version > 9999) throw new Error('Vault key unavailable');
  const hex = (env as Record<string, unknown>)['CORP_VAULT_KEY_V'+version];
  if (typeof hex !== 'string' || !/^[0-9a-f]{64}$/.test(hex)) throw new Error('Vault key unavailable');
  return crypto.subtle.importKey('raw', Buffer.from(hex,'hex'), {name:'AES-GCM'}, false, ['encrypt','decrypt']);
}

export async function seal(env: KeyEnvironment, c: CipherContext, part: 'label'|'value', object: unknown) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    {name:'AES-GCM', iv, additionalData:additionalData(c,part), tagLength:128},
    await key(env,c.version), encoder.encode(JSON.stringify(object)),
  );
  return Buffer.concat([iv, new Uint8Array(encrypted)]).toString('base64');
}

export async function unseal(env: KeyEnvironment, c: CipherContext, part: 'label'|'value', box: string): Promise<unknown> {
  const bytes = Buffer.from(box,'base64');
  if (bytes.length < 29) throw new Error('Invalid vault record');
  const plaintext = await crypto.subtle.decrypt(
    {name:'AES-GCM', iv:bytes.subarray(0,12), additionalData:additionalData(c,part), tagLength:128},
    await key(env,c.version), bytes.subarray(12),
  );
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(plaintext));
}
