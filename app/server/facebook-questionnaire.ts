import {z} from 'zod';

const formText=(size:number)=>z.string().transform(value=>value.replace(/\r\n?/g,'\n').trim())
  .pipe(z.string().min(1).max(size).refine(value=>Array.from(value).every(char=>char==='\n'||char==='\t'||
    (char.charCodeAt(0)>=32&&char.charCodeAt(0)!==127))));

export const facebookQuestionnaire=z.array(z.object({
  question:formText(512),
  answers:z.array(formText(4096)).max(64),
}).strict()).min(1).max(80);
export type FacebookQuestionnaire=z.infer<typeof facebookQuestionnaire>;
