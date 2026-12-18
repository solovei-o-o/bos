import { offsetDateTime } from './date-time.ts';
import { z } from 'zod';

import {garageIssues, garageWindows, garageWallTimes, garageZone} from '../lib/garage-visit.ts';
import {fieldTimeUtc} from '../lib/field-order.ts';

const line = (max:number) => z.string().trim().max(max).refine(v => !/[\u0000-\u001f\u007f]/.test(v));
const garageInput = z.object({
  name:line(160),phone:line(40),date:z.string().regex(/^(?:\d{4}-\d{2}-\d{2})?$/),
  window:z.string().refine(v=>v===''||garageWindows.some(w=>w.start===v)),
  issues:z.array(z.enum(garageIssues)).max(garageIssues.length).refine(v=>new Set(v).size===v.length),
}).strict();

export const orderInput = z.object({
  garage:garageInput.optional(),company:line(160).refine(Boolean), pdl:line(80).default(''), workType:line(160).refine(Boolean),
  notes:z.string().trim().max(1500).refine(v=>!/[\u0000-\u0008\u000b-\u001f\u007f]/.test(v)).default(''),
  startsAt:offsetDateTime, endsAt:offsetDateTime,
  timeZone:z.string().trim().min(1).max(80).refine(zone=>{
    try { new Intl.DateTimeFormat('en',{timeZone:zone});return true; } catch { return false; }
  }),
}).strict().refine(v=>Date.parse(v.endsAt)>Date.parse(v.startsAt)).refine(v=>{
  if(!v.garage)return true;
  const wall=garageWallTimes(v.garage);
  return v.timeZone===garageZone && fieldTimeUtc(wall.start,garageZone)===new Date(v.startsAt).toJSON()
    && fieldTimeUtc(wall.end,garageZone)===new Date(v.endsAt).toJSON();
});

const wallTime=z.string().regex(/^(?:\d{4}-\d\d-\d\dT\d\d:\d\d)?$/);
export const visitDetailsInput=z.object({
  garage:garageInput.optional(),company:line(160),pdl:line(80),description:line(160),workType:line(160),
  address:z.string().trim().max(500).refine(v=>!/[\u0000-\u0008\u000b-\u001f\u007f]/.test(v)),
  notes:z.string().trim().max(1500).refine(v=>!/[\u0000-\u0008\u000b-\u001f\u007f]/.test(v)),
  start:wallTime,end:wallTime,timeZone:line(80).refine(v=>{
    try { new Intl.DateTimeFormat('en',{timeZone:v}); return true; } catch { return false; }
  }),
 }).strict().refine(v=>{
  if(!v.garage)return true;
  const wall=garageWallTimes(v.garage);
  return v.timeZone===garageZone && wall.start===v.start && wall.end===v.end;
});
