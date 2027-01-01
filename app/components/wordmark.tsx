import {surfaceEdition} from '../lib/surface-release'

export function Wordmark(){
  return <>
    <i aria-hidden="true"><svg viewBox="0 0 28 28"><path d="M7 4v10a8 8 0 1 0 8-6" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/></svg></i>
    <bdi><span style={{whiteSpace:"nowrap",fontSize:"16px"}}>Workspace <em>bOS</em></span><small className="ax-release" dir="ltr">{surfaceEdition}</small></bdi>
  </>
}
