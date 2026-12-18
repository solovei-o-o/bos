import { garageHours } from '../lib/garage-hours.ts';
export { garageInboundOrder, type GarageAgent } from '../lib/garage-hours.ts';

export const garagePhoneDesk = '00000000-0000-4000-8000-5783cbb445c4';
export const garageLandingDid = '+12025550198';
export const garageRetiredOutboundDid = '+12025550176';
export const garageAgents = {
  earlyOperator: { member: '00000000-0000-4000-8000-aa829bad8e3a', ...garageHours.earlyOperator,
    extensions: ['9705','9707','9708'] },
  lateOperator: { member: '00000000-0000-4000-8000-c0db950d0923', ...garageHours.lateOperator,
    extensions: ['9709','9710','9711','9712'] },
};
export const garageReserveLines = [
  {extension:'9708',number:'+12025550187'},
  {extension:'9709',number:'+12025550139'},
  {extension:'9710',number:'+12025550100'},
  {extension:'9711',number:'+12025550166'},
  {extension:'9712',number:'+12025550173'},
];

// The new-lead cursor belongs to the agent. The retry cursor belongs to the
// destination, so calling other leads in between cannot change the next retry.
export function selectDeskLine<T extends {extension:string;number:string}>(
  lines: readonly T[], history: {number:string;confirmed:boolean}|null, previousNewLeadExtension: string|null,
  canDial: (line:T)=>boolean,
) {
  if(history?.confirmed) return lines.find(line=>line.number===history.number && canDial(line));
  const last = lines.findIndex(line=>history ? line.number===history.number : line.extension===previousNewLeadExtension);
  for(let offset=1;offset<=lines.length;offset++){
    const line=lines[(last+offset)%lines.length];
    if(history && lines.length>1 && line.number===history.number)continue;
    if(canDial(line))return line;
  }
}
