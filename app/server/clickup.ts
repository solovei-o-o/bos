import { z } from 'zod';
import { RequestDenied } from './identity.ts';

const numericId = z.union([z.string().regex(/^[1-9]\d{0,24}$/), z.number().int().positive().safe()]).transform(String);
const taskId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,127}$/);
const sourceName = z.string().trim().min(1).max(120);
const planNode = z.string().trim().min(1).max(160).default('core');
const extraList = z.object({
  listId:numericId, name:sourceName, nodeId:planNode,
  // Extra lists are read on demand until the administrator opts each one in to scheduled imports.
  sync:z.boolean().default(false),
  details:z.boolean().optional(),
}).strict();
const configuration = z.object({
  workspaceId: z.string().min(1),
  listId: numericId,
  nodeId: planNode,
  name: sourceName.optional(),
  sync:z.boolean().default(true),
  details:z.boolean().optional(),
  extraLists:z.array(extraList).max(63).default([]),
  token: z.string().min(1).max(4096).regex(/^[\x21-\x7e]+$/),
}).strict().refine(config => new Set([config.listId,...config.extraLists.map(row=>row.listId)]).size === config.extraLists.length+1);

function readConfiguration(raw: string | undefined, workspaceId: string) {
  if (!raw) return null;
  try {
    const result = configuration.safeParse(JSON.parse(raw));
    return result.success && result.data.workspaceId === workspaceId ? result.data : null;
  } catch {
    return null;
  }
}

export function clickUpConfigured(raw: string | undefined, workspaceId: string): boolean {
  return readConfiguration(raw, workspaceId) !== null;
}

export function getClickUpSyncConfig(raw: string | undefined) {
  if (!raw) return null;
  const config = readConfiguration(raw, 'leadgen-sites-v1');
  if (!config) throw new RequestDenied(503, 'clickup_config_invalid', 'Проверьте настройки синхронизации ClickUp.');
  const source=config.sync?config:config.extraLists.find(entry=>entry.sync);
  return source?{workspaceId:config.workspaceId,listId:source.listId,nodeId:source.nodeId}:null;
}

export function configuredLists(raw:string|undefined, workspaceId:string) {
  const config=readConfiguration(raw,workspaceId);
  if (!config) return [];
  const {listId,nodeId,name,sync,details}=config;
  // Do not return the token or allow the browser to supply an arbitrary list.
  return [{listId,nodeId,name:name??'',sync,...(details?{details}: {})},...config.extraLists];
}

export async function clickUpPlanningId(workspaceId: string, id: string) {
  const source = new TextEncoder().encode(JSON.stringify([workspaceId, id]));
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', source));
  return 'clickup-' + Array.from(hash, byte => byte.toString(16).padStart(2,'0')).join('');
}

export function clickUpPlanningTitle(name: string) {
  const printable = Array.from(name, char => {
    const code = char.codePointAt(0)!;
    return code < 32 || code === 127 ? ' ' : char;
  }).join('');
  return printable.replace(/\s+/g,' ').trim().slice(0,160).replace(/[\uD800-\uDBFF]$/u,'').trimEnd().toWellFormed() || 'ClickUp';
}

function requireConfiguration(raw: string | undefined, workspaceId: string, source?:string) {
  const config = readConfiguration(raw, workspaceId);
  if (!config) throw new RequestDenied(503, 'clickup_not_configured', 'Подключение ClickUp для этого офиса не настроено.');
  if (source===undefined || source===config.listId) return config;
  const entry=config.extraLists.find(row=>row.listId===source);
  if (!entry) throw notFound();
  return {...config,...entry,details:entry.details};
}

const invalidInput = () => new RequestDenied(422, 'clickup_input_invalid', 'Проверьте параметры запроса ClickUp.');
const invalidResponse = () => new RequestDenied(502, 'clickup_response_invalid', 'ClickUp вернул неожиданные данные.');
const notFound = () => new RequestDenied(404, 'clickup_not_found', 'Список или задача ClickUp недоступны.');
const kyivDate = new Intl.DateTimeFormat('en-CA', {timeZone:'Europe/Kyiv', year:'numeric', month:'2-digit', day:'2-digit'});
const responseLimit = 8 * 1024 * 1024;

// ClickUp returns full task documents, including descriptions and attachments, even for a list.
async function readJson(response: Response): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw invalidResponse();
  const decoder = new TextDecoder();
  let bytes = 0, text = '';
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      bytes += part.value.byteLength;
      if (bytes > responseLimit) {
        await reader.cancel();
        throw invalidResponse();
      }
      text += decoder.decode(part.value, {stream:true});
    }
    return JSON.parse(text + decoder.decode());
  } finally {
    reader.releaseLock();
  }
}

async function request(token: string, path: string, singleTask = false): Promise<unknown> {
  const signal = AbortSignal.timeout(10_000);
  try {
    const response = await fetch('https://api.clickup.com/api/v2' + path, {
      method:'GET', redirect:'manual', signal, headers:{Authorization:token, Accept:'application/json'},
    });
    if (response.status === 200) return await readJson(response);
    await response.body?.cancel();
    if (response.status === 404 || (singleTask && response.status === 403)) throw notFound();
    if (response.status === 401 || response.status === 403) {
      throw new RequestDenied(502, 'clickup_access_denied', 'Проверьте токен ClickUp и доступ к списку.');
    }
    if (response.status === 429) throw new RequestDenied(429, 'clickup_rate_limited', 'Достигнут лимит запросов ClickUp. Повторите позже.');
    throw new RequestDenied(502, 'clickup_unavailable', 'Не удалось получить данные из ClickUp.');
  } catch (error) {
    if (error instanceof RequestDenied) throw error;
    if (signal.aborted || (error instanceof Error && error.name === 'TimeoutError')) {
      throw new RequestDenied(504, 'clickup_timeout', 'ClickUp не ответил вовремя. Повторите позже.');
    }
    if (error instanceof SyntaxError) throw invalidResponse();
    throw new RequestDenied(502, 'clickup_unavailable', 'Не удалось получить данные из ClickUp.');
  }
}

const list = z.object({id:numericId, name:z.string().trim().min(1)});
const task = z.object({
  id:taskId, name:z.string(),
  status:z.object({status:z.string().trim().min(1), type:z.string().min(1)}),
  list:z.object({id:numericId}), parent:z.string().nullish(), archived:z.boolean(),
  due_date:z.union([z.string().regex(/^-?\d+$/), z.number().int()]).nullish(),
  date_updated:z.unknown().optional(),
});
const pageResponse = z.object({tasks:z.array(task).max(100), last_page:z.boolean().optional()});
type ProviderTask = z.infer<typeof task>;

function inHomeList(row: ProviderTask, listId: string) {
  return row.list.id === listId && !row.archived && row.parent == null;
}

function completed(row: ProviderTask) {
  return row.status.type === 'closed' || row.status.type === 'done';
}

function taskSummary(row: ProviderTask) {
  let dueDate: string | null = null;
  if (row.due_date != null) {
    const date = new Date(Number(row.due_date));
    if (!Number.isFinite(date.getTime())) throw invalidResponse();
    dueDate = kyivDate.format(date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) throw invalidResponse();
  }
  return {id:row.id, name:row.name, status:row.status.status, dueDate, url:'https://app.clickup.com/t/' + row.id};
}

function requireListConfig(raw: string | undefined, workspaceId: string, page: number, source?:string) {
  const config = requireConfiguration(raw, workspaceId, source);
  if (!Number.isSafeInteger(page) || page < 0) throw invalidInput();
  return config;
}

async function readListPage(config: z.output<typeof configuration>, page: number, includeClosed: boolean) {
  const params = new URLSearchParams({page:String(page), archived:'false', include_closed:String(includeClosed),
    subtasks:'false', include_timl:'false'});
  if (includeClosed) params.set('order_by','id');
  const data = await request(config.token, '/list/' + config.listId + '/task?' + params);
  const result = pageResponse.safeParse(data);
  if (!result.success) throw invalidResponse();
  const {tasks, last_page:lastPage} = result.data;
  return {
    tasks:tasks.filter(row => inHomeList(row, config.listId) && (includeClosed || !completed(row))),
    page, hasMore:lastPage === undefined ? tasks.length === 100 : !lastPage,
  };
}

export async function readClickUpTasks(raw: string | undefined, workspaceId: string, page: number, source?:string) {
  const config = requireListConfig(raw, workspaceId, page, source);
  const [metadata, result] = await Promise.all([
    request(config.token, '/list/' + config.listId).then(data => list.safeParse(data)),
    readListPage(config, page, false),
  ]);
  if (!metadata.success) throw invalidResponse();
  if (metadata.data.id !== config.listId) throw notFound();
  return {...result, list:metadata.data, tasks:result.tasks.map(taskSummary)};
}

const updateTime = z.union([z.string().regex(/^\d+$/), z.number()])
  .transform(Number).pipe(z.number().int().nonnegative().safe()).nullish();

export async function readClickUpSyncPage(raw: string | undefined, workspaceId: string, page: number, source?:string) {
  const config = requireListConfig(raw, workspaceId, page, source);
  const result = await readListPage(config, page, true);
  const tasks = result.tasks.map(row => {
    const {id, name, url, dueDate} = taskSummary(row);
    const parsed = updateTime.safeParse(row.date_updated);
    if (!parsed.success) throw invalidResponse();
    return {id, name, url, dueDate, completed:completed(row), updatedAt:parsed.data ?? null};
  });
  return {...result, tasks};
}

export async function readClickUpTask(raw: string | undefined, workspaceId: string, id: string, source?:string) {
  const config = requireConfiguration(raw, workspaceId, source);
  if (!taskId.safeParse(id).success) throw invalidInput();
  const parsed = task.safeParse(await request(config.token, '/task/' + id, true));
  if (!parsed.success) throw invalidResponse();
  if (parsed.data.id !== id || !inHomeList(parsed.data, config.listId) || completed(parsed.data)) throw notFound();
  return taskSummary(parsed.data);
}

// A plain-text, on-demand preview for lists the owner has explicitly enabled.
// No attachments, assignees, email addresses from profiles, custom fields or raw HTML.
const taskDetails=task.extend({
  description:z.string().nullish(),text_content:z.string().nullish(),
  priority:z.object({priority:z.string().max(100)}).nullish(),
  checklists:z.array(z.object({name:z.string(),items:z.array(z.object({name:z.string(),resolved:z.boolean()}))})).nullish(),
});
export async function readClickUpDetails(raw:string|undefined, workspaceId:string, id:string, source?:string) {
  const config=requireConfiguration(raw,workspaceId,source);
  if (!config.details) throw notFound();
  if (!taskId.safeParse(id).success) throw invalidInput();
  const parsed=taskDetails.safeParse(await request(config.token,'/task/'+id,true));
  if(!parsed.success) throw invalidResponse();
  const row=parsed.data;
  if(row.id!==id||!inHomeList(row, config.listId)||completed(row))throw notFound();
  const lists=row.checklists??[];
  let truncated=lists.length>20;
  function clip(text:string,limit:number) {
    if(text.length>limit)truncated=true;
    return text.slice(0,limit).replace(/[\uD800-\uDBFF]$/u,'').toWellFormed();
  }
  const description=clip(row.description||row.text_content||'',20000);
  const checklists=lists.slice(0,20).map(list=>{
    if(list.items.length>100)truncated=true;
    return {name:clip(list.name,200),items:list.items.slice(0,100).map(i=>({name:clip(i.name,500),done:i.resolved}))};
  });
  return {description,priority:row.priority?.priority??null,checklists,truncated};
}
