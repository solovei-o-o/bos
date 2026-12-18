import { aduPartnerDesk } from '../lib/adu-partner.ts';
import { lineReviewUserId } from '../lib/lineReview-call-audit.ts';

export const aduReserveLines = [
  {extension:'9713',number:'+12025550124'},
  {extension:'9714',number:'+12025550160'},
  {extension:'9715',number:'+12025550150'},
];
export const isLineReviewAdu = (projectId:string,userId:string|null) =>
  projectId===aduPartnerDesk && userId===lineReviewUserId;
