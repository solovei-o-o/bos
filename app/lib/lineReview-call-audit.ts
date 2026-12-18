export const lineReviewCallAuditPath='/api/leadgen/phone/lineReview-audit';
export const lineReviewUserId='member/00000000-0000-4000-8000-b38e913740aa';
export const phoneAuditAgents={
  lineReview:{userId:lineReviewUserId,name:'Operator A',voiceMom:'9700',extensions:['9700','9703','9704','9713','9714','9715']},
  earlyOperator:{userId:'member/00000000-0000-4000-8000-aa829bad8e3a',name:'Operator B',voiceMom:'9701',extensions:['9701','9705','9706','9707','9708']},
  lateOperator:{userId:'member/00000000-0000-4000-8000-c0db950d0923',name:'Operator C',voiceMom:'9702',extensions:['9702','9709','9710','9711','9712']},
} as const;
export type PhoneAuditAgent=keyof typeof phoneAuditAgents;
export const phoneAuditAgent=(scope:string)=> (Object.keys(phoneAuditAgents) as PhoneAuditAgent[])
  .find(agent=>scope===phoneAuditAgents[agent].userId||scope.endsWith('/'+phoneAuditAgents[agent].userId));
export const lineReviewAuditStart='1970-01-01T00:00:00.000Z';
export const lineReviewAuditEnd='1970-01-01T00:00:00.000Z';
export const lineReviewAuditOpen=(_at?:string)=>false;
export const lineReviewAuditClientSteps=['opened','pressed','sip_sent','blocked','fallback','browser_ready'] as const;
export type LineReviewAuditStep=typeof lineReviewAuditClientSteps[number];
export type LineReviewAuditEvent={id:string;step:LineReviewAuditStep|'crm_rejected';at:string;code:string|null};
export type LineReviewGatewayCall={id:string;at:string;extension:string;outcome:string;talkSeconds:number;providerLeg:boolean;direction?:'inbound'|'outbound';lineNumber?:string};
export type LineReviewAuditData={
  events:LineReviewAuditEvent[];
  telnyx:{id:string;extension:string;at:string;gatewayAt:string|null;outcome:string;endedAt:string|null}[];
  incoming?:{id:string;extension:string;at:string;outcome:string;endedAt:string|null;answeredAt:string|null;lineNumber:string;kind:string|null;forwardReason:string|null;forwardedFrom:string|null}[];
  voiceMom:{at:string;outcome:string}[];
  gateway:{observedAt:string;calls:LineReviewGatewayCall[]}|null;
};
