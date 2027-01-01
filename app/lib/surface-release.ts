import {serverSeat,localSeat} from './server-seat'
import {release,edition} from './astra'
import {workspaceVersion} from './workspace-version.mjs'

// A web update does not replace the installed native client, alter the
// employee credential protocol, or change the game's progression format.
export const surfaceVersion=serverSeat||localSeat?workspaceVersion:release
export const surfaceEdition=serverSeat?'Cloud · '+surfaceVersion:localSeat?'Local · '+surfaceVersion:edition
export const surfaceTitle='bOS'+(localSeat||serverSeat?' ':' · ')+surfaceEdition
