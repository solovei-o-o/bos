export type IntakeKey = { sourceId: string; projectId: string; sourceName: string; active: boolean; sourceActive: boolean; keySuffix: string; revision: number; createdAt: string; updatedAt: string }
export type IntakeKeys = { keys: IntakeKey[]; endpoint: string | null }
export type EventDestination = { id: string; name: string; scopeType: 'project' | 'source' | 'client'; projectId: string; sourceId?: string; clientId?: string; endpoint: string; active: boolean; revision: number; events: string[]; retrySafe: boolean; hasSecret: boolean; createdAt: string; updatedAt: string }
export type EventJob = { id: string; eventId: string; destinationId: string; type: string; state: string; attempts: number; nextAttemptAt: string; httpStatus?: number; errorCode?: string; createdAt: string; updatedAt: string }
export type EventsData = { destinations: EventDestination[]; queue: EventJob[]; availableEvents: string[]; webhookConfigured: boolean; approvedHosts: string[]; signing?: {algorithm:string;timestampHeader:string;eventIdHeader:string;idempotencyHeader:string;signatureHeader:string;signedContent:string} }

export function buildUtmLink(destination: string, values: Record<string, string>): string {
  let url: URL
  try { url = new URL(destination.trim()) } catch { throw new Error('Укажите существующий HTTPS-адрес страницы.') }
  if (url.protocol !== 'https:' || url.username || url.password || /(?:cdk_|lgwh_|hnd_[0-9a-f]{64}|Bearer\s)/i.test(destination)
    || Object.values(values).some(value => /(?:cdk_|lgwh_|hnd_[0-9a-f]{64}|Bearer\s)/i.test(value))
    || [...url.searchParams.keys()].some(key => /^(?:api[-_]?key|key|token|secret|authorization|password)$/i.test(key))) {
    throw new Error('Ссылка должна быть HTTPS и не содержать паролей или API-ключей.')
  }
  for (const key of ['utm_source','utm_medium','utm_campaign','utm_content','utm_term','subid']) {
    const value = values[key]?.trim()
    if (value) url.searchParams.set(key, value)
  }
  return url.href
}

export function integrationError(cause: unknown): string {
  if (cause instanceof Error && 'code' in cause && typeof cause.code === 'string' && /^[a-z][a-z0-9_]{2,100}$/.test(cause.code)
    && cause.message.length > 0 && cause.message.length <= 1000 && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(cause.message)) return cause.message
  return 'Не удалось выполнить действие интеграции. Проверьте соединение и повторите.'
}

export function queueLabel(state: string): string {
  return ({ queued: 'В очереди', retry: 'Ожидает повторной попытки', retrying: 'Ожидает повторной попытки', delivered: 'Доставлено', sent: 'Доставлено', dispatching: 'Отправляется', sending: 'Отправляется', unknown: 'Требует ручной сверки', failed: 'Ошибка доставки', blocked: 'Отправка заблокирована', cancelled: 'Отменено' } as Record<string,string>)[state] || state
}
