import {servicePackages} from './package-catalog'
export const links:Record<string,string>={
  ...Object.fromEntries(servicePackages.map(p=>[p.id,p.name])),
  github:'GitHub',cloudflare:'Cloudflare · Workers · D1 · DNS',dynadot:'Dynadot',
  browser:'Custom URL',google:'Google Workspace',sharedMail:'Microsoft 365 · Outlook',slack:'Slack',apple:'Sign in with Apple',openai:'Sign in with ChatGPT',
  model:'OpenAI API',wallet:'WalletConnect',watch:'TronGrid',calls:'WebRTC · TURN',whatsapp:'WhatsApp Business',
  phone:'SIP · WebRTC',telnyx:'Telnyx',shift:'Shift routing',monitor:'Phone telemetry',recordings:'VoiceMOM',clickup:'ClickUp',
  conversions:'Meta & Google Ads',webhooks:'Webhooks',push:'Web Push',
}
