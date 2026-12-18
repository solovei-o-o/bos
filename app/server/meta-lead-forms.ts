// Form grants are established by each company. Empty on installation.
type Form={id:string;sourceId:string;projectId:string;questionnaire:boolean}
export const danFormReplacements:readonly (Form & {previous:string})[]=[]
export const facebookReviewForms:readonly Form[]=[]
export const facebookFormName=(_id:string):string|null=>null
export const matchingFormIds=(_query:string):string[]=>[]
