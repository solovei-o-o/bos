import { z } from 'zod';
import { RequestDenied } from './identity.ts';

const scope = {
  workspaceId: z.string().min(1), sourceId: z.string().min(1),
};
const accountId = z.string().regex(/^\d{10}$/);
const secret = z.string().trim().min(1).max(4096).regex(/^\S+$/);
export const routeSchema = z.discriminatedUnion('provider', [
  z.object({
    ...scope, provider: z.literal('google'), destination: z.string().regex(/^AW-\d{1,20}\/[\w-]{1,100}$/),
    customerId: accountId, loginCustomerId: accountId.optional(), actionId: z.string().regex(/^\d{1,20}$/),
    clientId: secret, clientSecret: secret, refreshToken: secret,
  }).strict(),
  z.object({
    ...scope, provider: z.literal('meta'), destination: z.string().regex(/^\d{5,20}$/),
    accessToken: secret,
  }).strict(),
]);
export type Route = z.infer<typeof routeSchema>;
export type GoogleRoute = Extract<Route, {provider:'google'}>;
export const buyerGoogleAuth = z.object({
  customerId:accountId, loginCustomerId:accountId.optional(), actionId:z.string().regex(/^\d{1,20}$/),
  clientId:secret,clientSecret:secret,refreshToken:secret,
}).strict();
export const buyerMetaToken = secret;
export type KeyEnv = {CORP_VAULT_KEY_V1?:string};
type CredentialScope = {workspaceId:string;campaignId:string;sourceId:string;provider:string;destination:string};
const utf8 = (value:string) => new TextEncoder().encode(value);
const base64 = (value:ArrayBuffer|Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(value as ArrayBuffer)));
const binary = (str:string) => Uint8Array.from(atob(str),char=>char.charCodeAt(0));
function additionalData(scope:CredentialScope) {
  return utf8(JSON.stringify([scope.workspaceId,scope.campaignId,scope.sourceId,scope.provider,scope.destination]));
}

async function key(env:KeyEnv) {
  const root=env.CORP_VAULT_KEY_V1;
  if (!root || !/^[a-f\d]{64}$/i.test(root)) throw new RequestDenied(503,'garage_encryption_unavailable','Secure credential storage is unavailable.');
  const material=await crypto.subtle.importKey('raw',Uint8Array.from(root.match(/../g)!,part=>parseInt(part,16)),'HKDF',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:utf8('bOS/Workspace'),info:utf8('garage-campaign-credentials/v1')},
    material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function sealGarageCredential(env:KeyEnv,campaignId:string,route:Route) {
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:additionalData({...route,campaignId})},
    await key(env),utf8(JSON.stringify(route)));
  return ['gc1',base64(iv),base64(ciphertext)].join('.');
}
export async function openGarageCredential(env:KeyEnv,scope:CredentialScope,ciphertext:string):Promise<Route|null> {
  try {
    const [v,iv,bytes]=ciphertext.split('.');
    if (v!=='gc1') return null;
    const result=await crypto.subtle.decrypt({name:'AES-GCM',iv:binary(iv),additionalData:additionalData(scope)},
      await key(env),binary(bytes));
    const route=routeSchema.parse(JSON.parse(new TextDecoder().decode(result)));
    return route.provider===scope.provider && route.destination===scope.destination && route.workspaceId===scope.workspaceId &&
      route.sourceId===scope.sourceId ? route : null;
  } catch { return null; }
}
