import {assistantPath} from '../../lib/assistant'
import {api, jsonBody} from '../api';
import type {Locale} from '../i18n/core';

export type DotIntent = 'focus' | 'tasks' | 'updates' | 'inbox' | 'payments' | 'profit';
export type DotBalanceDraft = {
  kind:'ad_credit'|'ad_debit'; amountMinor?:number; currency?:string; buyer?:string; nodeId?:string;
  channels:{id:string;title:string}[]; bookedOn:string; reference?:string;
  possibleEntries?:{buyer:string;nodeId:string;channel:string;amountMinor:number;currency:string;bookedOn:string;reference:string}[];
};
export type DotMessage = {
  balanceDraft?:DotBalanceDraft|null;
  balanceDecision?:{id:string;state:string;reviewPath:string}|null;
  id: string; prompt: string; reply: string | null; createdAt: string; answeredAt: string | null;
  context: string | null; source: 'crm' | 'chatgpt' | 'aios' | null; automation?:'queued'|'processing'|'answered'|'cancelled'|'expired'|null; intent?: DotIntent | 'ad_balance' | 'ad_balance_review' | null;
};

// Only section identifiers go to Dot. Search terms, fragments and record IDs stay on the page.
const desks = new Set(['core','manager','operations','owner','tech','admin','access']);
export function sectionContext(rendered: string | undefined, pathname: string) {
  const route = /^\/(core|manager|operations|owner|tech|admin)\?tab=[a-z][a-z0-9-]{0,32}$/.exec(rendered ?? '');
  if (route) return route[0];
  const section = pathname.replace(/^\/|\/$/g, '');
  return desks.has(section) ? '/' + section : '/core';
}
export function dotPageContext() {
  const desk = document.querySelector<HTMLElement>('[data-dot-context]');
  return sectionContext(desk?.dataset.dotContext, location.pathname);
}
export function primaryDotIntent(context: string): DotIntent {
  if (context === '/core?tab=finance') return 'payments';
  if (context === '/core?tab=goals' || context === '/core?tab=today' || context === '/core?tab=onboarding') return 'focus';
  if (context === '/core?tab=planning' || context.endsWith('?tab=dot')) return 'tasks';
  if (['/core?tab=updates','/core?tab=audit','/core?tab=messenger','/core?tab=mail'].includes(context)) return 'updates';
  return 'inbox';
}

export function sendDotRequest(id:string, text:string, context:string, locale:Locale, intent?:DotIntent, automate=false) {
  return api<{message:DotMessage}>(assistantPath+'?operation=record', {
    method:'POST', ...jsonBody({id, text, context, locale, ...(automate?{automate:true}:{}), ...(intent ? {intent} : {})}),
  });
}

export function ownerReviewPath(reply:string){
  const match=reply.match(/\/core\?tab=chat&decision=([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})(?![a-z0-9-])/i);
  return match?'/core?tab=chat&decision='+match[1]:null;
}
