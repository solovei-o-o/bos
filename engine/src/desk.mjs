// Both gateways serve the same projections, validation rules and mutation contract.
// The portable build resolves the business engine at runtime so there is one copy.
export {priorities} from '../edge/priorities.mjs'
export {summary} from '../edge/summary.mjs'
export {confirm} from '../managed/office.mjs'
export {seatRoles} from '../managed/seats.mjs'
export {words,Problem} from '../managed/secure.mjs'
export {rulebookVersion,playbook} from '../../app/lib/operating-model.mjs'
export {activityLog} from '../edge/workspace-activity.mjs'
export {zipSync} from 'fflate'
