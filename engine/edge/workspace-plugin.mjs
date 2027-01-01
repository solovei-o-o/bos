import {createHash} from 'node:crypto'
import {desktopLinks} from '../../app/lib/workspace-entry.mjs'
import {cloudSkill,webGuide} from '../managed/cloud-skill.mjs'
import {installPlan} from '../../app/lib/openai-catalog.mjs'
import {workspaceVersion} from '../../app/lib/workspace-version.mjs'
const json=data=>JSON.stringify(data,null,2)+'\n'
const hash=s=>createHash('sha256').update(s).digest('hex')
const schema=name=>'https://agent-plugins.org/schemas/1.0.0/'+name+'.schema.json'
function setup(brand,origin){
  return [
    '---','name: bos-setup','description: Open and verify this member’s bOS workspace after installing its private ChatGPT plugin.','---','',
    '# Connect '+brand,'',
    'Use the current ChatGPT workspace and this member’s own session. Check that the selected company is '+brand+'. Never request a password, token, personal conversation export or invitation in chat.',
    '1. Open [the company’s private Cloud 3D workspace]('+origin+'/crm?view=space&mode=cloud) in the integrated browser if available, or give this link. Respect a closed tab. If sign-in or a role invitation is missing, let the person complete the official flow.',
    '2. Use the connected bOS plugin for this company. If asked, use its official OAuth connection flow and honor workspace policy. Report missing access separately from an empty queue.',
    '3. When the member requests verification, use bos_cloud_focus once or open [Dot]('+origin+'/crm?view=dot) and run /test. Confirm only observed results. Do not fetch question text or start work as part of setup.',
    '4. The owner can get the installation kit in [Team]('+origin+'/crm?view=workspace-team). Only administrators manage workspace defaults. Leave individual grants, invitation decisions and event subscriptions to the account holder.',
    '5. To see the current member’s activity, request bos_workspace_activity. A team view is only available to the owner. Never copy a different company’s data or configuration.',
    '6. The default focus:read grant is enough for progress and activity totals. Only if the member wants to send a selected question, explain the optional dot:assist consent in ChatGPT and bOS. Never approve on their behalf. Keep the bOS tab open during the handoff. A queued signal does not include the question.','',
    webGuide(origin),''
  ].join('\n')
}
// The CLI keeps one server namespace across installed plugins. Scope the
// server as well as the marketplace to the company's canonical public site.
export const pluginFor=origin=>'bos-cloud-'+hash(origin).slice(0,12)
export function workspaceKit(brand,origin,machine){
  const instructions=cloudSkill(brand,origin)
  if(typeof machine!=='string'||!/^https:\/\/[a-z][a-z0-9-]{2,57}\.[a-z0-9-]+\.workers\.dev$/.test(machine)||
     new URL(machine).origin!==machine||machine===origin)throw Error('Use the exact bound Worker')
  const tag=hash(origin).slice(0,12)
  const name=pluginFor(origin),market='bos-'+tag
  const files={},prefix='plugins/'+name+'/'
  const displayName=brand+' · bOS Cloud 3D'
  const launch=origin+'/crm?view=space&mode=cloud'
  const plugin={$schema:schema('plugin'),name,version:workspaceVersion,
    description:'Open this company’s private bOS Cloud 3D, check Dot progress and replay permitted activity.',
    author:{name:'bOS'},homepage:origin,keywords:['workspace','replay','dot','team'],
    extensions:{'com.openai':{onboardingSkill:'./skills/bos-setup/SKILL.md',
      interface:{displayName,developerName:'bOS',shortDescription:'Live Dot and team activity',brandColor:'#9682FF',
        category:'Productivity',websiteURL:origin,capabilities:['Read','Write'],
        defaultPrompt:['Open my private 3D workspace.','Show my priorities and Dot queue.','Replay the last hour of work.']}}}}
  // This is a private install, not a submission to the public directory.
  // Codex CLI 0.180 does not expose a server when it carries the optional
  // public submission auth overlay. OAuth discovery remains mandatory at
  // the server and is tested with the exact installed URL.
  const mcp={$schema:schema('mcp'),mcpServers:{[name]:{type:'streamable-http',url:machine+'/mcp'}}}
  files[prefix+'plugin.json']=json(plugin)
  files[prefix+'mcp.json']=json(mcp)
  files[prefix+'skills/bos-setup/SKILL.md']=setup(brand,origin)
  files[prefix+'skills/bos-workspace/SKILL.md']=instructions
  files['.agents/plugins/marketplace.json']=json({name:market,interface:{displayName},plugins:[
    {name,source:{source:'local',path:'./plugins/'+name},policy:{installation:'INSTALLED_BY_DEFAULT',authentication:'ON_INSTALL'},category:'Productivity'}
  ]})
  files['.codex/config.toml']='[plugins."'+name+'@'+market+'"]\nenabled = true\n'
  files['workspace/openai-plugins.json']=json(installPlan())
  files['workspace/launch.json']=json({version:workspaceVersion,workspace:brand,launch,desktop:desktopLinks(origin),dot:origin+'/crm?view=dot',team:origin+'/crm?view=workspace-team',
    issuer:machine,access:'focus:read',optionalAccess:['dot:assist'],activity:launch+'&panel=activity',name,market,officialPublisher:'OpenAI',onboarding:'skills/bos-setup/SKILL.md'})
  files['README.md']=[
    '# '+displayName,'','Open the [private workspace]('+launch+') and sign in with your own ChatGPT account.',
    'The existing office owns the data. This package contains configuration and instructions. It contains no staff profiles, keys or sessions.','',
    webGuide(origin),'',
    '## Workspace administrators','',
    '1. Check the name and domain. In the owner’s Cloud 3D panel open Dot and allow client registration for ten minutes when a new connection is required.',
    '2. Import the plugin directory under plugins into your private marketplace. Use the official OAuth flow. Publish it to your ChatGPT workspace and check the roles in Admin Console → Plugins. Reuse an existing connection to this same server when present.',
    '3. Set the workspace installation default. Keep the existing restrictions for each role. Confirm each publisher in the current Directory. The list in workspace/openai-plugins.json is an inventory for comparison, not a permission grant.',
    '4. Each employee needs a role in this office and an individual ChatGPT connection. The default focus:read grant permits status, counts and coarse activity. A separate dot:assist grant permits one selected question at a time and a private text reply. No team posting, payments or task approval.',
    '5. Test /test in the private chat, then request the activity report. An event subscription is optional and user-managed. No background job or billing is created by this package.','',
    '## Verify the connection','',
    'Open the [3D activity view]('+launch+'&panel=activity) and ask for the last hour of work. Compare the scope, time and counts. Member names stay in the role-checked office. ChatGPT sees aggregate counts and up to twelve redacted timeline points.',
    'After the optional consent, keep [your private Dot chat]('+origin+'/crm?view=dot) open. Select a non-sensitive test question. Ask ChatGPT to answer your selected bOS question. Only saved confirms a reply. Refresh the installed tool list if the workspace only shows the two older priority tools.',
    'For automatic signals the individual chooses bos.dot.queued in a supported ChatGPT cloud conversation or Dot. A notification contains a timestamp and queued state. It grants no access to the actual question.','',
    '## Trusted local Codex projects','',
    'Extract into an empty private folder. Review the sources. The plugin and marketplace use distinct ids for this company. Do not overwrite another project’s configuration.',
    'Use the desktop plugin directory for workspace publishing. Repository defaults apply only in clients that trust this folder. Each company has a separate server name.','',
    '### Optional read-only Codex device for the owner','',
    'After connecting your own ChatGPT account, open [Team]('+origin+'/crm?view=workspace-team) → ChatGPT Workspace → Codex. Allow a ten-minute registration only on your own computer. Confirm the company and device in the browser. The device reads progress and counts. Text, approvals and team access stay separate.','',
    '```sh','codex mcp login '+name+' --oauth-client-registration dcr --scopes focus:read','```','',
    'Revoke the device from the same Team screen. Removing the primary ChatGPT connection also removes its linked device.','',
    'See [OpenAI plugin packaging](https://developers.openai.com/plugins/build/plugins) and [admin controls](https://help.openai.com/en/articles/11509118-admin-controls-security-and-compliance-for-plugins-and-apps).',''
  ].join('\n')
  files['SHA256SUMS']=Object.keys(files).sort().map(k=>hash(files[k])+'  '+k+'\n').join('')
  return files
}
