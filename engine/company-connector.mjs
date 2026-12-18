import {copyFileSync,constants} from 'node:fs'
import {isAbsolute} from 'node:path'
// The connector is vendored as editable source, with no upstream project required.
if(!isAbsolute(process.argv[2]||''))throw Error('Supply the absolute connector output path')
copyFileSync(new URL('../macOS/frontier-mcp.mjs',import.meta.url),process.argv[2],constants.COPYFILE_EXCL)
