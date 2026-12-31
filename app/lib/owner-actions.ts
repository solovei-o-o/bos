import type {Page} from './team-navigation.ts'
import {languages,type Language} from './journey.ts'

// One destination for each working surface. This is an index, never a grant
// or a general MCP proxy. Editors and confirmations belong to their own APIs.
function item(page:string,operations:string,uk:string,ru:string,en:string,he:string,params=''){
  return {page,operations:operations.split(' '),names:{uk,ru,en,he},params}
}
export const ownerIndex={
  access:item('rights','roster invite change_access','Ролі та запрошення','Роли и приглашения','Roles and invitations','תפקידים והזמנות'),
  directory:item('tools','technical_tools add_technical_tool update_technical_tool','Довідник сервісів','Справочник сервисов','Service directory','ספריית שירותים'),
  orientation:item('core-onboarding','onboarding confirm_my_checkpoint','Знайомство з командою','Знакомство с командой','Team onboarding','היכרות עם הצוות'),
  queue:item('deskLeads','sales qualify comment log_call dot_find_recordings dot_get_recording','Кваліфікація і дзвінки','Квалификация и звонки','Qualification and calls','סינון ושיחות'),
  contacts:item('leads','lead assign','Призначення менеджерів','Назначения менеджеров','Lead assignment','שיוך מנהלים'),
  results:item('leads','sales_result save_sales_result dot_owner_overview dot_lead_intake','Результат продажу','Результат продажи','Sales outcome','תוצאת המכירה'),
  visits:item('jobs','operations dispatch','Виїзди майстрів','Выезды мастеров','Technician visits','ביקורי טכנאים'),
  partners:item('partners','connect_partner','Підключення партнерів','Подключение партнёров','Connect partners','חיבור שותפים'),
  cms:item('core-publishing','pages campaign_stats save_page publish_page withdraw_page','Чернетки сайтів і статистика','Черновики сайтов и статистика','Site drafts and results','טיוטות אתרים ותוצאות'),
  share:item('core-community','share_campaign','Обговорення кампаній','Обсуждение кампаний','Campaign discussion','דיון בקמפיינים'),
  assets:item('core-materials','materials add_material edit_material archive_material restore_material','Бібліотека креативів','Библиотека креативов','Creative library','ספריית קריאייטיב'),
  letters:item('mail','internal_mail internal_send save_internal_draft mark_internal_read','Внутрішня пошта','Внутренняя почта','Internal mail','דואר פנימי','mode=personal'),
  reporting:item('finance','dot_traffic_reports dot_prepare_traffic_report dot_confirm_traffic_report','Звіти за рекламу','Отчёты по рекламе','Ad reports','דוחות פרסום','show=reports'),
  money:item('core-finance','payment_calendar plan_payment ledger book crm_core_finance','Платіжний календар і проводки','Платёжный календарь и проводки','Payment calendar and ledger','יומן תשלומים ותנועות'),
  projects:item('core-planning','create_node link_new_project','Структура проєктів','Структура проектов','Project structure','מבנה הפרויקטים'),
  import:item('plan','crm_clickup_cursor crm_clickup_apply_page crm_clickup_sync','Синхронізація ClickUp','Синхронизация ClickUp','ClickUp sync','סנכרון ClickUp','focus=clickup'),
  requests:item('assistant','crm_owner_dot_list_requests crm_owner_dot_enqueue crm_owner_dot_context crm_configure_owner_dot','Черга асистента','Очередь ассистента','Assistant queue','תור העוזר','focus=queue'),
  assign:item('plan','crm_team_dot_context crm_team_dot_assign','Доручення команді','Поручения команде','Team assignments','משימות לצוות','create=task'),
  proposals:item('assistant','crm_owner_prepare_decision crm_owner_decision_status','Рішення власника','Решения владельца','Owner decisions','החלטות בעלים','focus=decisions'),
  balances:item('chat','crm_owner_prepare_ad_balance','Звірка рекламного балансу','Сверка рекламного баланса','Reconcile ad balance','התאמת יתרת פרסום','mode=copilot&focus=balance'),
  messages:item('chat','crm_core_comms_unread dot_my_messages dot_prepare_message dot_send_message dot_read_through','Діалоги команди','Диалоги команды','Team conversations','שיחות הצוות','mode=choose'),
  inbox:item('core-inbox','crm_core_inbox','Вхідні дії','Входящие действия','Action inbox','פעולות נכנסות'),
  company:item('core-goals','crm_core_focus crm_core_direction crm_core_select_direction crm_core_goals crm_core_goal_write','Цілі та напрям компанії','Цели и курс компании','Company goals and direction','יעדי החברה וכיוון'),
  execution:item('assistant','crm_core_review_execution','Перевірка виконання','Проверка выполнения','Execution review','בקרת ביצוע','focus=execution'),
  monitor:item('core-goals','crm_core_symbiotic_run crm_core_symbiotic_status crm_core_symbiotic_advise crm_core_symbiotic_settings','Контроль відхилень','Контроль отклонений','Monitor exceptions','מעקב חריגות'),
  audit:item('core-audit','crm_core_audit','Журнал дій','Журнал действий','Activity log','יומן פעילות'),
  talk:item('chat','crm_core_chat crm_core_ask crm_core_reply','Особистий асистент','Личный ассистент','Personal assistant','עוזר אישי','mode=copilot'),
  tasks:item('plan','crm_core_plan crm_core_plan_entry crm_core_sprint_update crm_core_task_status','Задачі й спринти','Задачи и спринты','Tasks and sprints','משימות וספרינטים'),
  handoff:item('core-handoffs','crm_core_handoffs crm_core_handoff_request crm_core_handoff_reply','Передача доручень','Передача поручений','Handoffs','העברות משימות'),
  budget:item('core-budget','crm_core_budget crm_core_budget_draft crm_core_budget_review','Погодження бюджету','Согласование бюджета','Budget approval','אישור תקציב'),
  margin:item('core-growth','crm_core_growth','Фінансовий результат','Финансовый результат','Financial result','תוצאות כספיות'),
  notes:item('core-node-work','crm_node_work','Документи й нотатки','Документы и заметки','Documents and notes','מסמכים והערות'),
  engine:item('assistant','usage','Використання моделі','Использование модели','Model usage','שימוש במודל','focus=usage'),
  summary:item('overview','crm_owner_overview','Огляд продажів','Обзор продаж','Sales overview','סקירת מכירות'),
}
export type OwnerKey=keyof typeof ownerIndex
export function ownerActions(pages:Page[],lang:Language){
  if(!pages.some(p=>p.id==='assistant'&&p.panel==='owner'))return []
  return (Object.keys(ownerIndex) as OwnerKey[]).flatMap(id=>{
    const item=ownerIndex[id],page=pages.find(p=>p.id===item.page)
    if(!page)return []
    return [{id,section:page.id,group:page.group,name:item.names[lang],operations:item.operations,
      hint:page.name,href:page.href+(item.params?'&'+item.params:'')}]
  })
}
// Never interpret natural language as permission to run an operation.
// A match opens the corresponding workspace and preserves all form guards.
export function ownerRequest(text:string):OwnerKey|undefined{
  if(text.length>140)return
  const term=text.trim().toLowerCase().replace(/^(?:відкрий|покажи|открой|open|show|פתח|הצג)\s+(?:(?:мені|мне|the|לי)\s+)?/iu,'').replace(/[.!?]+$/u,'')
  const names:Partial<Record<OwnerKey,RegExp>>={
    engine:/^(?:токени|токены|ліміти|нагрузка модели|завантаження моделі|tokens|model load|טוקנים)$/,
    reporting:/^(?:звіти з баїнгу|звіти за рекламу|звіти баєрів|отчеты по рекламе|traffic reports|ad reports)$/,
    proposals:/^(?:погодження овнера|рішення овнера|предложения|approvals|אישורים)$/,
    import:/^clickup$/,letters:/^(?:внутрішню пошту|внутреннюю почту|team mail)$/,
    audit:/^(?:історію змін|историю изменений|audit)$/,messages:/^(?:чат команди|чат команды|team chat|צ׳אט צוות)$/,
  }
  return (Object.keys(ownerIndex) as OwnerKey[]).find(id=>{
    const entry=ownerIndex[id]
    return names[id]?.test(term)||languages.some(lang=>entry.names[lang].toLowerCase()===term)||
      term.includes('_')&&entry.operations.includes(term)
  })
}
