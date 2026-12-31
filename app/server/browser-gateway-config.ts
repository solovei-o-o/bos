import { z } from 'zod'
import type { LeadgenActor } from './leadgen.ts'

const extensionNumber = z.string().regex(/^\d{1,12}$/)
const projectLines = z.array(extensionNumber)
const config = z.object({
  workspaceId: z.string().min(1),
  wss: z.string().url(),
  secret: z.string().regex(/^[a-f0-9]{64}$/),
  turn: z.object({
    urls:z.array(z.string().regex(/^turns?:[a-zA-Z0-9.-]+(:[0-9]+)?(\?transport=(udp|tcp))?$/)).min(1).max(6),
    secret:z.string().min(24),
  }).strict().optional(),
  projects: z.record(z.string(), extensionNumber),
}).strict()
export function readBrowserGateway(raw: string | undefined, workspaceId: string) {
  try {
    const options = config.parse(JSON.parse(raw ?? ''));
    const socket = new URL(options.wss);
    if (socket.protocol !== 'wss:' || socket.username || socket.password || socket.search || socket.hash
      || options.workspaceId !== workspaceId) return null;
    return { ...options, wss:socket.href, domain:socket.hostname, httpsOrigin:'https://' + socket.host };
  } catch { return null }
}
export function browserGateway(raw: string | undefined, actor: Pick<LeadgenActor, 'workspaceId' | 'appRole'>, project: string, assigned: string[], extraLines?: unknown) {
  if (actor.appRole !== 'manager') return null;
  const options = readBrowserGateway(raw, actor.workspaceId);
  if (!options || !Object.hasOwn(options.projects, project)) return null;
  const primary = options.projects[project]
  const extra = projectLines.safeParse(extraLines)
  const candidates = extra.success ? [primary, ...extra.data] : [primary]
  const extension = candidates.find(line => assigned.includes(line))
  if (!extension) return null
  return { wss: options.wss, domain: options.domain, extension, secret: options.secret, turn: options.turn }
}
