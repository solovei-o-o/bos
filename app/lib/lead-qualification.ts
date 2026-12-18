import {aduAppointmentKey} from './adu-partner.ts';
import {garageQualificationKey, garageWindows, savedGarageRequest} from './garage-visit.ts';

export type QualificationAnswer = {key: string; label: string; value: string | number | boolean};
export type QualificationComment = {id: string; body: string; createdAt: string; status?: string | null; authorName?: string | null};

type FieldLabel = {key: string; label: string};

export function savedQualificationAnswers(
  answers: Record<string, unknown> = {}, fields: readonly FieldLabel[] = [],
): QualificationAnswer[] {
  const result: QualificationAnswer[] = [];
  function append(key: string, label: string, value: unknown) {
    if (typeof value === 'boolean' || typeof value === 'number' || (typeof value === 'string' && value.trim())) {
      result.push({key, label, value});
    }
  }

  const labels = new Map(fields.map(field => [field.key, field.label]));
  for (const [key, value] of Object.entries(answers)) {
    if (key === garageQualificationKey) continue;
    append(key, key === aduAppointmentKey ? 'Appointment (Los Angeles)' : labels.get(key) ?? key, value);
  }
  const visit = answers[garageQualificationKey];
  if (visit && typeof visit === 'object') {
    const {name, address, date, window} = visit as Record<string, unknown>;
    const hours = garageWindows.find(item => item.start === window);
    const request = savedGarageRequest(answers);
    append('garage_name', 'Visit contact name', name);
    append('garage_address', 'Service address', address);
    append('garage_date', 'Visit date', date);
    append('garage_window', 'Visit window (Los Angeles)', hours ? hours.start + '–' + hours.end : window);
    append('garage_company', 'Service company', request?.company);
    append('garage_issues', 'Reported issues', request?.issues.join(', '));
    append('garage_notes', 'Service notes', request?.notes);
  }
  return result;
}

export function savedQualificationComments(events: readonly {
  id: string; type: string; data?: Record<string, unknown>; occurredAt?: string; createdAt?: string;
}[] = []): QualificationComment[] {
  return events.slice().reverse().flatMap(event => {
    const body = event.data?.reason;
    if (event.type !== 'lead.qualify' || typeof body !== 'string' || !body.trim()) return [];
    const status = event.data?.status;
    return [{id: event.id, body, createdAt: event.occurredAt ?? event.createdAt ?? '', status: typeof status === 'string' ? status : undefined}];
  });
}
