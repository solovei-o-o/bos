import { redeemDevice } from './team/devices.ts';
import { onPlannerSaved } from './team/journey.ts';
import { context as teamContext } from './team/access.ts';
import { handleTeam, redeemWindow } from './team/index.ts';
import { loginEntry } from './team/login.ts';
import type { TeamEnv } from './team/access.ts';
import { telnyxPhonePath,telnyxPoolPath,telnyxProviderPath } from '../lib/telnyx.ts';
import { handleTelnyxPhone,handleTelnyxProvider,type TelnyxEnvironment } from './telnyx.ts';
import {handleAduTerritories} from './adu-territories.ts';
import {telegramSetup,telegramSalesPath} from './sales-telegram.ts';
import {territoryPath} from '../lib/adu-territories.ts';
import {handleShiftReview} from './shift-review.ts';
import {attemptSignalPath,shiftReviewPath} from '../lib/shift-review.ts';
import {saveAttemptSignal} from './phone-attempt-signals.ts';
import {handleLineReviewCallAudit,recordLineReviewRejection} from './lineReview-call-audit.ts';
import {lineReviewAuditOpen,lineReviewCallAuditPath,phoneAuditAgent} from '../lib/lineReview-call-audit.ts';
import { garageCampaignPath } from '../lib/garage-campaigns.ts';
import { handleGarageCampaigns } from './garage-campaigns.ts';
import { handleMetaCampaignSubmissions, metaCampaignSubmissionsPath } from './meta-campaign-submissions.ts';
import { readMobilePairing, trustedMobileOrigin, type MobileEnvironment } from './mobile-grants.ts';
import { assistantAdapter } from '../lib/assistant-adapters.ts';
import {deviceSecret} from './team/private-cache.ts';
import { teamGatewayEnabled } from './retired-assistant.ts';
import {phoneConsole,phoneMonitorPath,receivePhoneSnapshot,type PhoneEnvironment} from './phone-console.ts';
import {answerRunnerPath,handleAnswerRunner,type AnswerRunnerEnvironment} from './aios-runner.ts';
import {handleLeadPhone,type SipEnvironment} from './lead-phone.ts';
import {handleLiveListen,liveListenPath} from './live-listen.ts';
import {handleOwnerDecision,type DecisionEnvironment} from './owner-decisions.ts';
import { handleNodeWork } from './core-node-work.ts';
import { authorizeMutation, boundMutationBody, deniedResponse, privateHeaders, RequestDenied } from './identity.ts';
import { handlePasswordEntry, handlePasswordAdmin } from './password-auth.ts';
import { handleLeadgenRequest } from './leadgen.ts';
import { aioTrackerApi } from '../lib/aio-tracker.ts';
import { readAioTracker } from './aio-tracker.ts';
import { handleBuyerChannels } from './buyer-channels.ts';
import { listBuyerCabinets } from './buyer-cabinets.ts';
import { buyerZaps, reviewZaps, zapEndpoint } from './buyer-zapier.ts';
import { buyingPath, handleBuying } from './buying.ts';
import { buyerFinanceHistory } from './buyer-finance-history.ts';
import { buyerFinanceHistoryPath } from '../lib/buyer-finance-history.ts';
import { buyerFinancePath } from '../lib/buyer-finance.ts';
import {readOwnerTraffic,readTrafficIntake} from './traffic-overview.ts';
import {ownerOverviewPath,trafficIntakePath,trafficReportsPath,trafficReviewPath} from '../lib/traffic-reports.ts';
import {handleTrafficReports} from './traffic-reports.ts';
import { handleBuyerFinance } from './buyer-finance.ts';
import { resolveSiteActor, handleAccountRequest } from './accounts.ts';
import { handleVoiceMomRecordings } from './voicemom-recordings.ts';
import { handleShifts } from './shifts.ts';
import {readConfig as shiftPhoneConfig} from './telnyx-gateway.ts';
import { handleShiftOutbound } from './shift-outbound.ts';
import { handleShiftProvider, shiftProviderPrefix, type ShiftProviderEnvironment } from './shift-provider.ts';
import { handleSupervisor, supervisorLeadsPath } from './supervisor.ts';
import { handleTechnicalRequest } from './technical.ts';
import { handleDotRequest } from './dot.ts';
import { handleTeamDotRequest } from './team-dot.ts';
import { beginCommand,endCommand,describeMutation,handleAudit } from './core-audit.ts';
import {handleDirection} from './company-direction.ts';
import {handleSymbiotic} from './symbiotic-monitor.ts';
import { handleFocus } from './core-supervision.ts';
import { handleOnboarding } from './core-onboarding.ts';
import { handleCoreGoals } from './core-goals.ts';
import { handleCoreBudgetRequest } from './core-budget.ts';
import { handleCoreHandoffs } from './core-handoffs.ts';
import {handleAiosJob} from './aios-tools.ts';
import {assistantRoute,handleAssistant} from './team/assistant.ts';
import { handleCoreComms,readCommsUnread } from './core-comms.ts';
import { handleSharedMail, type SharedMailEnvironment } from './core-external-mail.ts';
import { handleCoreInbox } from './core-inbox.ts';
import {handleAdminDesk} from './admin-desk.ts';
import {handleGrowth} from './core-growth.ts';
import {productionRelease,releasePath} from '../lib/production-release.ts';
import {handleManagerDesk} from './manager-desk.ts';
import {handleWorkerHandoff} from './worker-handoff.ts';
import type {WhatsAppEnvironment} from './order-whatsapp.ts';
import {handleClientHandoff,serveClientPortal,clientPortalPath} from './client-handoff.ts';
import {handleCommunity} from './core-community.ts';
import {campaignPerformance} from './campaign-performance.ts';
import {readSalesFeedback} from './buyer-sales-feedback.ts';
import {handlePublishing,publicPagePrefix,servePublishedPage} from './core-publishing.ts';
import { handleCoreModules } from './core-modules.ts';
import { handleCoreDesk } from './core-desk.ts';
import { handleCorePlanning } from './core-planning.ts';
import { handleCoreMaterialsRequest } from './core-materials.ts';
import { handleCoreFinanceRequest } from './core-finance.ts';
import { handleOperationsRequest } from './operations.ts';
import { handleBuyerIngress, handleIntakeKeyRequest } from './intake.ts';
import { drainEventQueue, handleEventsRequest, type EventEnvironment } from './events.ts';
import { handleLaunchProvision, launchProvisionPath } from './provision-intake.ts';
import { authorizeRelayedIngress, buyerIngressPath, eventDrainPath } from './relay.ts';
import type { IdentityEnvironment } from './identity.ts';

export type SiteEnvironment = TeamEnv & { CORP_VAULT_KEY_V1?: string } & TelnyxEnvironment & ShiftProviderEnvironment & MobileEnvironment & AnswerRunnerEnvironment & SipEnvironment & PhoneEnvironment & WhatsAppEnvironment & IdentityEnvironment & EventEnvironment & SharedMailEnvironment & DecisionEnvironment & {
  DB?: D1Database;
  BOS_PRIMARY_ONLY?: boolean;
  AIO_BUYER_PILOT_PRINCIPAL?: string;
  LEADGEN_CLICKUP_CONFIG?: string;
  FINANCE_AD_PLAN_RECONCILIATION?: string;
  FINANCE_OWNER_CASH_REPORT?: string;
  LEADGEN_RELAY_SECRET?: string;
  LEADGEN_PUBLIC_INTAKE_URL?: string;
  BOS_SERVER_INTAKE?:string|null;
  GARAGE_CONVERSION_ROUTES?: string;
  LEADGEN_PUBLIC_PAGE_ORIGINS?: string;
  LEADGEN_LAUNCH_SECRET?: string;
  LEADGEN_LAUNCH_CONFIG?: string;
  LEADGEN_STAFF_LAUNCH?: string;
  LEADGEN_SALES_LAUNCH_PLAN?: string;
  LEADGEN_MAINTENANCE_UNTIL?: string;
  VOICEMOM_API_KEY?: string;
  VOICEMOM_RECORDINGS_RELAY_TOKEN?: string;
};

export async function handleSiteApi(request: Request, env: SiteEnvironment): Promise<Response> {
  let command:Awaited<ReturnType<typeof beginCommand>>|undefined;
  try {
    const incoming = new URL(request.url);
    const adapter = teamGatewayEnabled(env) ? assistantAdapter(incoming) : undefined;
    if (adapter) request = new Request(adapter,request);
    const url = adapter ?? incoming;
    const { pathname } = url;
    if (request.method === 'GET' && pathname === releasePath) {
      return Response.json({
        channel: 'production', ...productionRelease, maintenanceNotice: Date.parse(env.LEADGEN_MAINTENANCE_UNTIL ?? '') > Date.now(),
      }, {headers: privateHeaders});
    }
    if(pathname===telnyxProviderPath) return await handleTelnyxProvider(request,env.DB,env);
    if(pathname.startsWith(shiftProviderPrefix)) return await handleShiftProvider(request,env.DB,env);
    if(pathname===phoneMonitorPath)return await receivePhoneSnapshot(request,env.DB,env);
    if(pathname===answerRunnerPath)return await handleAnswerRunner(request,env);
    if(pathname===clientPortalPath||pathname.startsWith(publicPagePrefix)){
      authorizeRelayedIngress(request,env.LEADGEN_RELAY_SECRET);
      if(!env.DB)throw new RequestDenied(503,'database_unavailable','Storage unavailable.');
      return pathname===clientPortalPath?await serveClientPortal(request,env.DB):await servePublishedPage(request,env.DB,env.GARAGE_CONVERSION_ROUTES);
    }
    if (pathname === launchProvisionPath) {
      if (!env.DB) throw new RequestDenied(503, 'site_database_unavailable', 'Хранилище CRM ещё не подключено.');
      return await handleLaunchProvision(request, env.DB, env);
    }
    if (pathname === buyerIngressPath || pathname === eventDrainPath) {
      authorizeRelayedIngress(request, env.LEADGEN_RELAY_SECRET);
      if (url.search) throw new RequestDenied(404, 'ingress_route_unavailable', 'Ingress route unavailable.');
      if (request.method !== 'POST') return Response.json({ code: 'ingress_method' }, { status: 405, headers: { ...privateHeaders, Allow: 'POST' } });
      if (!env.DB) throw new RequestDenied(503, 'site_database_unavailable', 'Хранилище CRM ещё не подключено.');
      if (pathname === buyerIngressPath) return await handleBuyerIngress(request, env.DB);
      return Response.json(await drainEventQueue(env.DB, env), { headers: privateHeaders });
    }
    const authResponse = await loginEntry(request, env) ?? await handlePasswordEntry(request, env);
    if (authResponse) return authResponse;
    // Only the dedicated private chat upload accepts a 5 MiB file envelope.
    // Keep both the header and streaming limits unchanged everywhere else.
    const maxBytes = ['/api/team/chat-file','/api/team/ap-document'].includes(pathname) && request.method==='POST'?7*1024*1024:131072
    authorizeMutation(request, env,maxBytes);
    const bounded = await boundMutationBody(request,maxBytes);
    if(pathname==='/api/team/window' && request.method==='GET')return await redeemWindow(bounded,env);
    if(pathname==='/api/team/auth/device')return await redeemDevice(bounded,env);
    const actor = await resolveSiteActor(bounded, env);
    if(env.BOS_PRIMARY_ONLY===true)return Response.json({code:'primary_required'},{status:409,
      headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
    if (request.method === 'GET' && ['/api/leadgen/session', '/api/admin/leadgen/session'].includes(pathname)) {
      const gateway = teamGatewayEnabled(env);
      const office = gateway ? URL.parse(env.LEADGEN_SITE_ORIGIN ?? '') : null;
      const pairing = actor.role !== 'supervisor' && office && trustedMobileOrigin(env,office)
        ? await readMobilePairing(env,actor,office.origin) : null;
      const deviceKey=deviceSecret(bounded,actor,env);
      return Response.json({ role: actor.role, appRole: actor.appRole, userId: actor.userId, tenantId: actor.tenantId, label: actor.label,
        ...(deviceKey?{deviceKey}:{}),
        membershipRole: actor.membershipRole,
        ...(gateway ? { chatgptLinked: actor.chatgptLinked === true || pairing?.active === true, needsDotPairing: pairing?.active === false } : {}),
        projectIds: actor.projectIds, capabilities: actor.capabilities }, { headers: privateHeaders });
    }
    if (!env.DB) throw new RequestDenied(503, 'site_database_unavailable', 'Хранилище CRM ещё не подключено.');
    if (assistantRoute(pathname)) {
      if(request.method==='POST')command=await beginCommand(env.DB,actor,pathname.startsWith('/api/core/')?await describeMutation(bounded):'post.assistant','site')
      const response=await handleAssistant(bounded,env.DB,actor,env)
      if(command)await endCommand(env.DB,command,response.status)
      return response
    }
    if (pathname.startsWith('/api/team/')) return await handleTeam(bounded, env.DB, actor, env);
    if(pathname===telegramSalesPath)return await telegramSetup(bounded,env.DB,actor,zapEndpoint(env));
    if(pathname===territoryPath)return await handleAduTerritories(bounded,env.DB,actor);
    if(pathname===shiftReviewPath)return await handleShiftReview(bounded,env.DB,actor,env);
    if(pathname===attemptSignalPath)return await saveAttemptSignal(bounded,env.DB,actor);
    if(pathname===lineReviewCallAuditPath)return await handleLineReviewCallAudit(bounded,env.DB,actor,env);
    if(pathname===telnyxPhonePath&&request.method==='POST'&&phoneAuditAgent(actor.userId)&&lineReviewAuditOpen()){
      const body=await bounded.clone().json().catch(()=>null);
      try{return await handleTelnyxPhone(bounded,env.DB,actor,env);}
      catch(error){await recordLineReviewRejection(env.DB,actor,body,error).catch(()=>{});throw error;}
    }
    if(pathname===telnyxPhonePath||pathname===telnyxPoolPath||pathname.startsWith(telnyxPhonePath+'/recordings/'))return await handleTelnyxPhone(bounded,env.DB,actor,env);
    if (pathname===liveListenPath) return await handleLiveListen(bounded, env.DB, actor, env.LEADGEN_WEBRTC_GATEWAY);
    if (pathname === '/api/leadgen/shifts/outbound-sync') return await handleShiftOutbound(bounded, env.DB, actor);
    if (pathname.startsWith('/api/leadgen/shifts/')) return await handleShifts(bounded, env.DB, actor, env.VOICEMOM_API_KEY,shiftPhoneConfig(env));
    const recordings = await handleVoiceMomRecordings(bounded, env.DB, actor, env);
    if (recordings) return recordings;
    if (actor.role === 'supervisor' || pathname === supervisorLeadsPath || pathname.startsWith(supervisorLeadsPath + '/')) {
      return await handleSupervisor(bounded, env.DB, actor);
    }
    if (pathname === aioTrackerApi) return await readAioTracker(bounded, env.DB, actor, env.AIO_BUYER_PILOT_PRINCIPAL);
    if (pathname === buyingPath + '/channels' || pathname.startsWith(buyingPath + '/channels/')) return await handleBuyerChannels(bounded, env.DB, actor, env.AIO_BUYER_PILOT_PRINCIPAL);
    if (pathname === buyingPath + '/zapier') return await buyerZaps(bounded,env.DB,actor,env.BOS_SERVER_INTAKE===undefined?zapEndpoint(env):env.BOS_SERVER_INTAKE);
    if (pathname === '/api/admin/leadgen/zapier-forms') return await reviewZaps(bounded,env.DB,actor);
    if (pathname === buyingPath + '/buyers') return await listBuyerCabinets(bounded, env.DB, actor);
    if (pathname===trafficReportsPath||pathname===trafficReviewPath) return await handleTrafficReports(bounded,env.DB,actor,pathname===trafficReviewPath);
    if (pathname===ownerOverviewPath&&request.method==='GET') return await readOwnerTraffic(bounded,env.DB,actor);
    if (pathname===trafficIntakePath&&request.method==='GET') return await readTrafficIntake(bounded,env.DB,actor);
    if (pathname === buyerFinanceHistoryPath) return await buyerFinanceHistory(bounded, env.DB, actor);
    if (pathname === buyerFinancePath) return await handleBuyerFinance(bounded, env.DB, actor);
    if (pathname === buyingPath + '/sales-feedback') return await readSalesFeedback(bounded, env.DB, actor);
    if (pathname === buyingPath + '/campaign-performance') return await campaignPerformance(bounded,env.DB,actor);
    if (pathname === buyingPath) return await handleBuying(bounded, env.DB, actor);
    if (!['GET','HEAD','OPTIONS'].includes(request.method)) command=await beginCommand(env.DB,actor,await describeMutation(bounded),'site');
    if(pathname==='/api/core/comms/unread'&&request.method==='GET')return Response.json(await readCommsUnread(env.DB,actor),{headers:privateHeaders});
    let response = (pathname === metaCampaignSubmissionsPath ? await handleMetaCampaignSubmissions(bounded, env.DB, actor, env) : null)
      || (pathname === garageCampaignPath ? await handleGarageCampaigns(bounded, env.DB, actor, env) : null)
      || await handleCoreComms(bounded,env.DB,actor,env.ASTRA_CHAT)
      || await handleSharedMail(bounded,env.DB,actor,env)
      || await handleAdminDesk(bounded,env.DB,actor,env)
      || await handleGrowth(bounded,env.DB,actor)
      || await phoneConsole(bounded,env.DB,actor,env.LEADGEN_SIP_ROUTES)
      || await handleLeadPhone(bounded,env.DB,actor,env)
      || await handleManagerDesk(bounded,env.DB,actor)
      || await handleWorkerHandoff(bounded,env.DB,actor,env)
      || await handleClientHandoff(bounded,env.DB,actor,env.LEADGEN_PUBLIC_INTAKE_URL)
      || await handlePublishing(bounded,env.DB,actor,env.LEADGEN_PUBLIC_INTAKE_URL,env.LEADGEN_PUBLIC_PAGE_ORIGINS)
      || await handleCommunity(bounded,env.DB,actor,env.LEADGEN_PUBLIC_INTAKE_URL)
      || await handleSymbiotic(bounded,env.DB,actor)
      || await handleDirection(bounded, env.DB, actor)
      || await handleFocus(bounded,env.DB,actor)
      || await handleAudit(bounded,env.DB,actor)
      || await handleOnboarding(bounded,env.DB,actor)
      || await handleOwnerDecision(bounded,env,actor)
      || await handleCoreGoals(bounded,env.DB,actor,!!env.ASTRA_TEAM_GATEWAY)
      || await handleCoreBudgetRequest(bounded,env.DB,actor)
      || await handleCoreHandoffs(bounded,env.DB,actor)
      || await handleAiosJob(bounded,env.DB,actor)
      || await handleCoreInbox(bounded, env.DB, actor)
      || await handleNodeWork(bounded, env.DB, actor)
      || await handleCoreModules(bounded, env.DB, actor)
      || await handleCoreDesk(bounded, env.DB, actor)
      || await handleCorePlanning(bounded, env.DB, actor, env.LEADGEN_CLICKUP_CONFIG, async id=>onPlannerSaved(await teamContext(env.DB!,actor,env),id))
      || await handleCoreMaterialsRequest(bounded, env.DB, actor)
      || await handleCoreFinanceRequest(bounded, env.DB, actor, env.FINANCE_AD_PLAN_RECONCILIATION, env.FINANCE_OWNER_CASH_REPORT)
      || await handlePasswordAdmin(bounded, env, actor)
      || await handleAccountRequest(bounded, env, actor)
      || await handleIntakeKeyRequest(bounded, env.DB, actor, env.BOS_SERVER_INTAKE===undefined?env.LEADGEN_PUBLIC_INTAKE_URL:env.BOS_SERVER_INTAKE??undefined)
      || await handleEventsRequest(bounded, env.DB, actor, env)
      || await handleTechnicalRequest(bounded, env.DB, actor)
      || await handleDotRequest(bounded, { DB: env.DB }, actor)
      || await handleTeamDotRequest(bounded, env.DB, actor)
      || await handleOperationsRequest(bounded, env.DB, actor);
    if (!response) {
      const { role } = actor;
      if (role !== 'admin' && role !== 'tech' && role !== 'operator') {
        throw new RequestDenied(403, 'site_role_route_forbidden', 'Этот раздел недоступен для вашей роли.');
      }
      response = await handleLeadgenRequest(bounded, { DB: env.DB, LEADGEN_SIP_ROUTES: env.LEADGEN_SIP_ROUTES }, { ...actor, role });
    }
    if(command)await endCommand(env.DB,command,response.status);
    const headers = new Headers(response.headers);
    for (const [key, value] of Object.entries(privateHeaders)) headers.set(key, value);
    return new Response(response.body, { status: response.status, headers });
  } catch (error) { const response=deniedResponse(error);if(command&&env.DB)await endCommand(env.DB,command,response.status);return response; }
}
