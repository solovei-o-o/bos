import {preview} from '../../managed/test/preview.mjs'
export const office=({staff=true,port=0}={})=>preview({enter:true,assign:staff,port})
