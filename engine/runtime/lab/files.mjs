// A deliberately small working set. Only tracked, committed blobs from HEAD.
// No untracked files, paths from a prompt, hooks, login data, fixtures, .env,
// package scripts, or commands through a model. Add folders in reviewed code.
const team='app/components/team/'
export const catalogue=Object.freeze({
  chat:team+'space/intent.ts',
  agent:team+'agent-bar.tsx',
  layout:team+'agent-bar.css',
  space:team+'space/layout.ts',
  playback:team+'space/script.ts',
  liquidity:team+'ledger/Liquidity.tsx',
  payments:team+'ledger/Queue.tsx',
  reports:team+'ledger/Reports.tsx',
  core:team+'ledger/pulse.tsx',
  finance:'engine/runtime/finance/read.mjs',
  guide:'docs/DEVELOPMENT.md',
  provider:'app/lib/provider-profile.ts',
})
