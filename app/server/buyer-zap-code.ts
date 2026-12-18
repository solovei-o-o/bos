
    import {defaultZapSettings} from '../lib/buyer-zapier.ts'
    export const expectedFormId=(_id:string):string|undefined=>undefined
    export const preset=(id:string,name:string)=>({id,name,settings:{...defaultZapSettings(),zip:false,questions:[]}})
