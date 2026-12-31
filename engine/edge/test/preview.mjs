import {preview} from '../../managed/test/preview.mjs'
export const office=({staff=true,port=0,central=false,dot=false,outboundService}={})=>preview({enter:true,assign:staff,port,central,dot,outboundService})
