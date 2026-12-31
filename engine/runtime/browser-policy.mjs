import {publicPages} from './review-sites.mjs'
import {socketOrigins} from './connectors.mjs'

export const policy="default-src 'none'; script-src 'self'; manifest-src 'self'; base-uri 'none'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self'; frame-src 'self' blob:; form-action 'self'; worker-src 'self' blob:; object-src 'none'; frame-ancestors 'none'"
// Permit a wallet pairing only in installations whose administrator has
// configured their own relay project. No wallet SDK runs during login.
export function applicationPolicy(env,staffPage=false){
  const sockets=socketOrigins(env)
  const result=sockets.length?policy.replace("connect-src 'self'","connect-src 'self' "+sockets.join(' ')):policy
  const pages=[...(publicPages(env.BOS_CUSTOM_URLS)??[])]
  if(staffPage&&!env.BOS_LOCAL_REHEARSAL)pages.push('https://app.aio.tech','https://cloud.adspower.com/dashboard/')
  const embed=pages.length?result.replace("frame-src 'self' blob:","frame-src 'self' blob: "+pages.join(' ')):result
  if(!env.TEAM_REOWN_PROJECT_ID)return embed
  const verify=' https://verify.walletconnect.com https://verify.walletconnect.org'
  return embed.replace("connect-src 'self'","connect-src 'self' wss://relay.walletconnect.org wss://relay.walletconnect.com https://rpc.walletconnect.org"+verify)
    .replace("frame-src 'self' blob:","frame-src 'self' blob:"+verify)
}
