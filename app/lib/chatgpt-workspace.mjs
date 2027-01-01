// A Workspace-scoped plugin reference is public to its own members. Accept
// only the directory ID, never a URL, a redirect or an account identifier.
export const isWorkspacePlugin=id=>typeof id==='string'&&/^plugin_asdk_app_[0-9a-f]{32}$/.test(id)
export function connectionSettings(id){
  return isWorkspacePlugin(id)?'https://chatgpt.com/settings/plugins-settings/'+id:'https://chatgpt.com/plugins'
}
