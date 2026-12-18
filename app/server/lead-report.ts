import type { LeadgenActor } from './leadgen.ts';

type Row = Record<string, unknown>;
type Column = 'project_id' | 'team_id' | 'source_id';

function groupBy(rows: Row[], key: (row: Row) => unknown) {
  const groups = new Map<unknown, Row[]>();
  for (const row of rows) {
    const id = key(row);
    const group = groups.get(id);
    if (group) group.push(row);
    else groups.set(id, [row]);
  }
  return groups;
}

// An imported project total covers every lead in its project. Without one, choose
// source totals first, then use individual lead costs for the uncovered sources.
function costMetrics(active: Row[], imported: Row[], hideAmounts: boolean, appointments: number) {
  const costs = new Map<string, number>();
  let covered = 0, importedUsed = false, perLeadUsed = false;
  function addCost(row: Row, amount: unknown) {
    const currency = String(row.currency);
    costs.set(currency, (costs.get(currency) ?? 0) + Number(amount));
  }
  const projectLeads = groupBy(active, row => row.project_id);
  const projectFacts = groupBy(imported, row => row.project_id);
  for (const projectId of new Set([...projectLeads.keys(), ...projectFacts.keys()])) {
    const leads = projectLeads.get(projectId) ?? [];
    const facts = projectFacts.get(projectId) ?? [];
    const sourceFacts = groupBy(facts, row => row.source_id);
    const projectTotals = sourceFacts.get(null);
    if (projectTotals?.length) {
      for (const fact of projectTotals) addCost(fact, fact.amount_minor);
      importedUsed = true;
      covered += leads.length;
      continue;
    }
    for (const fact of facts) addCost(fact, fact.amount_minor);
    if (facts.length) importedUsed = true;
    for (const lead of leads) {
      if (sourceFacts.has(lead.source_id)) {
        covered++;
      } else if (lead.cost_minor !== null) {
        addCost(lead, lead.cost_minor);
        covered++;
        perLeadUsed = true;
      }
    }
  }
  const complete = !hideAmounts && active.length > 0 && covered === active.length && costs.size === 1;
  const currency = complete ? costs.keys().next().value! : null;
  const spend = currency === null ? null : costs.get(currency)! / 100;
  return {
    costCoverage: hideAmounts || !active.length ? null : covered / active.length,
    costComplete: complete,
    costSource: importedUsed ? (perLeadUsed ? 'mixed' : 'imported_spend') : perLeadUsed ? 'lead_cost' : 'unavailable',
    spendByCurrency: hideAmounts ? {} : Object.fromEntries([...costs].map(([key, value]) => [key, value / 100])),
    currency,
    costPerLead: spend === null ? null : spend / active.length,
    costPerAppointment: spend !== null && appointments ? spend / appointments : null,
  };
}

export function buildReport(actor: LeadgenActor, leads: Row[], deliveries: Row[], feedback: Row[], expenses: Row[], configs: Record<string, Row[]>, events: Row[]) {
  const restricted = actor.role === 'operator' || actor.role === 'client';
  const visibleExpenses = restricted ? [] : expenses;
  const deliveriesByLead = groupBy(deliveries, row => row.lead_id);
  const feedbackByDelivery = groupBy(feedback, row => row.delivery_id);

  function metrics(group: Row[], imported: Row[], clientDeliveries?: Row[]) {
    const active = group.filter(lead => !lead.is_test);
    let scopedDeliveries: Row[];
    if (clientDeliveries) {
      const activeIds = new Set(active.map(lead => lead.id));
      scopedDeliveries = clientDeliveries.filter(row => activeIds.has(row.lead_id));
    } else {
      scopedDeliveries = active.flatMap(lead => deliveriesByLead.get(lead.id) ?? []);
    }
    const stages = new Map<unknown, Set<unknown>>();
    for (const delivery of scopedDeliveries) {
      for (const fact of feedbackByDelivery.get(delivery.id) ?? []) {
        const ids = stages.get(fact.status);
        if (ids) ids.add(delivery.id);
        else stages.set(fact.status, new Set([delivery.id]));
      }
    }
    const stage = (name: string) => stages.get(name)?.size ?? 0;
    const appointments = stage('appointment_scheduled');
    const accepted = scopedDeliveries.filter(row => row.accepted_at);
    const feedbackReceived = accepted.filter(row => row.outcome).length;
    const delays = active.filter(row => row.first_call_at).map(row =>
      Math.max(0, (Date.parse(String(row.first_call_at)) - Date.parse(String(row.created_at))) / 1000)
    ).sort((a, b) => a - b);
    const percentile = (fraction: number) => delays.length ? delays[Math.floor((delays.length - 1) * fraction)] : null;
    return {
      leads: active.length, received: group.length, tests: group.length - active.length,
      valid: active.filter(row => row.quality_status === 'valid').length,
      duplicates: active.filter(row => row.quality_status === 'duplicate').length,
      junk: active.filter(row => !['valid', 'duplicate'].includes(String(row.quality_status)) && row.quality_reason !== 'review_required').length,
      confirmed: active.filter(row => row.confirmation_status === 'confirmed').length,
      reserved: scopedDeliveries.filter(row => row.state === 'queued').length,
      delivered: accepted.length, contacted: stage('contacted'), appointments, appointmentsHeld: stage('appointment_held'),
      sales: scopedDeliveries.filter(row => row.outcome === 'sale').length, salesReported: stage('sale'),
      feedbackReceived, feedbackCoverage: accepted.length ? feedbackReceived / accepted.length : null,
      averageFirstCallSeconds: delays.length ? delays.reduce((sum, seconds) => sum + seconds, 0) / delays.length : null,
      firstCallP50Seconds: percentile(0.5), firstCallP95Seconds: percentile(0.95),
      ...costMetrics(active, imported, restricted || Boolean(clientDeliveries), appointments),
    };
  }

  const sourcesById = new Map(configs.sources.map(row => [row.id, row]));
  function grouped(column: Column, kind: string) {
    const cohorts = groupBy(leads, row => row[column]);
    const facts = groupBy(visibleExpenses, row => column === 'team_id' ? sourcesById.get(row.source_id)?.team_id : row[column]);
    const names = new Map(configs[kind].map(row => [row.id, row.name]));
    // Team spend is attributed via its source. Team rows retain the report's lead cohort.
    const ids = new Set([...cohorts.keys(), ...expenses.map(row => row[column]).filter(Boolean)]);
    return [...ids].map(id => ({
      id, name: names.get(id) ?? 'Без названия', ...metrics(cohorts.get(id) ?? [], facts.get(id) ?? []),
    }));
  }

  function clientGroups() {
    if (actor.role === 'client' || actor.role === 'team') return [];
    const leadsById = new Map(leads.map(row => [row.id, row]));
    const clientNames = new Map(configs.clients.map(row => [row.id, row.name]));
    return [...groupBy(deliveries, row => row.client_id)].map(([id, clientDeliveries]) => {
      const leadIds = new Set(clientDeliveries.map(row => row.lead_id));
      const cohort = Array.from(leadIds, leadId => leadsById.get(leadId)).filter((lead): lead is Row => !!lead);
      return { id, name: clientNames.get(id) ?? 'Клиент', ...metrics(cohort, [], clientDeliveries) };
    });
  }

  const reasons = new Map<string, number>();
  function addReason(value: unknown) {
    if (!value) return;
    const raw = String(value);
    const reason = actor.role === 'team' && !['invalid_phone', 'invalid_zip', 'out_of_zone', 'duplicate'].includes(raw)
      ? 'qualification_rejected' : raw;
    reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
  }
  for (const lead of leads) if (!lead.is_test && lead.quality_reason !== 'review_required') addReason(lead.quality_reason);
  for (const event of events) {
    if (event.type !== 'lead.qualify') continue;
    let data;
    try { data = JSON.parse(String(event.data_json)); } catch { continue; }
    if (data?.status === 'rejected') addReason(data.reason);
  }
  for (const fact of feedback) if (fact.status === 'rejected') addReason(fact.reason);

  return {
    totals: metrics(leads, visibleExpenses),
    byProject: grouped('project_id', 'projects'),
    byTeam: actor.role === 'client' ? [] : grouped('team_id', 'teams'),
    bySource: actor.role === 'client' ? [] : grouped('source_id', 'sources'),
    byClient: clientGroups(),
    rejectionReasons: Array.from(reasons, ([reason, count]) => ({ reason, count })),
    methodology: 'Когорты по дате заявки. Тестовые лиды исключены из конверсий, стоимости и скорости звонка. Внутренняя очередь клиента не считается внешней доставкой. Результаты записываются вручную. Расходы проекта заменяют покрываемые расходы источников; расходы источника заменяют стоимость отдельных лидов. При неполной стоимости или разных валютах цена результата не рассчитывается.',
  };
}
