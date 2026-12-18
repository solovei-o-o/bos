export const deskStatuses = ['new', 'contacting', 'callback', 'no_answer', 'confirmed', 'rejected',
  'sold', 'bypassed', 'duplicate', 'review', 'withdrawn', 'blocked', 'invalid'] as const

export type DeskStatus = typeof deskStatuses[number]
export type StatusFilter = 'all' | DeskStatus
export type StatusCounts = Record<StatusFilter, number>

export function isDeskStatus(value: string | null): value is DeskStatus {
  return deskStatuses.some(status => status === value)
}
