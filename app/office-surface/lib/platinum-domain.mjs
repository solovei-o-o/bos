// Pure, request-local domain logic shared by SQLite and the hosted CAS adapter.
// The adapter authenticates principals, verifies confirmations, commits atomically
// and publishes the receipt only after its commit succeeds.
const fields = {
  'objective.create': ['objectiveId', 'title', 'principleId'],
  'sprint.create': ['sprintId', 'objectiveId', 'goal', 'startsOn', 'endsOn'],
  'sprint.close': ['sprintId', 'expectedVersion', 'reviewRef', 'improvement'],
  'work.create': ['workId', 'sprintId', 'title', 'assigneeId', 'criteria', 'xp', 'credits'],
  'work.carryover': ['workId', 'expectedVersion', 'sprintId', 'reasonRef'],
  'work.submit': ['workId', 'expectedVersion', 'evidenceRef'],
  'work.review': ['workId', 'expectedVersion', 'decision', 'reviewRef'],
  'award.reverse': ['workId', 'expectedVersion', 'reasonRef'],
  'reward.define': ['rewardId', 'title', 'cost'],
  'credits.reserve': ['reservationId', 'rewardId', 'amount'],
  'credits.redeem': ['reservationId', 'expectedVersion'],
  'credits.refund': ['reservationId', 'expectedVersion', 'reasonRef'],
  'decision.record': ['decisionId', 'context', 'options', 'tradeoff', 'chosen', 'evidenceRef', 'rollback'],
  'scale.advance': ['expectedVersion', 'stage', 'decisionId', 'evidenceRef'],
  'appeal.submit': ['appealId', 'workId', 'expectedVersion', 'reasonRef'],
  'appeal.resolve': ['appealId', 'expectedVersion', 'outcome', 'resolutionRef'],
  'platinum.board': [], 'platinum.wallet': [],
};
export const platinumCommands = Object.freeze(Object.fromEntries(
  Object.entries(fields).map(([name, keys]) => [name, Object.freeze(keys)])));
const privileged = ['work.review', 'award.reverse', 'reward.define', 'credits.redeem', 'sprint.close',
  'work.carryover', 'decision.record', 'scale.advance', 'appeal.resolve'];
const readable = ['platinum.board', 'platinum.wallet'];
const stages = ['idea', 'pilot', 'replication', 'portfolio'];
const leadRoles = ['founder', 'owner', 'lead'];
const reviewRoles = [...leadRoles, 'reviewer'];
const initialScale = () => ({ stage: 'idea', version: 1, history: [] });

export function fail(code, message) { throw Object.assign(new Error(message), { code }); }
function identifier(value) { return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(value); }
function exact(value, keys) {
  if (!value || Object.getPrototypeOf(value) !== Object.prototype ||
      Object.keys(value).length !== keys.length || !keys.every(key => Object.hasOwn(value, key))) {
    fail('invalid_input', 'Unexpected or missing fields.');
  }
}
function validate(request) {
  exact(request, ['command', 'projectId', 'requestId', 'args']);
  if (!Object.hasOwn(platinumCommands, request.command) || !identifier(request.projectId) || !identifier(request.requestId)) {
    fail('invalid_input', 'Invalid operation, project or request identifier.');
  }
  exact(request.args, platinumCommands[request.command]);
  for (const [key, value] of Object.entries(request.args)) {
    if (key.endsWith('Id') || key.endsWith('Ref')) {
      if (!identifier(value)) fail('invalid_input', 'Expected an opaque identifier or evidence reference.');
    } else if (['xp', 'credits', 'amount', 'cost', 'expectedVersion'].includes(key)) {
      const minimum = ['xp', 'credits'].includes(key) ? 0 : 1;
      if (!Number.isSafeInteger(value) || value < minimum || (key !== 'expectedVersion' && value > 1_000_000)) {
        fail('invalid_input', 'Amount or version is outside the supported integer range.');
      }
    } else if (key === 'decision') {
      if (!['accept', 'return'].includes(value)) fail('invalid_input', 'Unknown review decision.');
    } else if (typeof value !== 'string' || !value.trim() || value.length > 600) {
      fail('invalid_input', 'Expected a short text value.');
    }
  }
  if (request.command === 'objective.create' && !['income', 'wellbeing', 'satisfaction', 'reputation'].includes(request.args.principleId)) {
    fail('invalid_input', 'Select a founder principle.');
  }
  if (request.command === 'decision.record') {
    const choices = request.args.options.split(/\r?\n/).map(line => line.trim());
    if (choices.length < 2 || choices.length > 8 || choices.some(line => !line) ||
        new Set(choices).size !== choices.length || !choices.includes(request.args.chosen)) {
      fail('invalid_input', 'Provide 2–8 distinct alternatives on separate lines and select one of them.');
    }
  }
  if (request.command === 'scale.advance' && !stages.slice(1).includes(request.args.stage)) {
    fail('invalid_input', 'Unknown scaling stage.');
  }
  if (request.command === 'appeal.resolve' && !['upheld', 'denied'].includes(request.args.outcome)) {
    fail('invalid_input', 'Unknown appeal outcome.');
  }
  if (request.command === 'sprint.create') {
    const { startsOn, endsOn } = request.args;
    const utcDay = day => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) fail('invalid_input', 'Expected a calendar date (YYYY-MM-DD).');
      const ms = Date.parse(day + 'T00:00:00.000Z');
      if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== day) fail('invalid_input', 'Invalid calendar date.');
      return ms / 86400000;
    };
    const duration = utcDay(endsOn) - utcDay(startsOn) + 1;
    if (duration < 1 || duration > 28) fail('invalid_input', 'Sprint dates must span 1 to 28 days inclusively.');
  }
}

export function canonicalPlatinumRequest(request) {
  validate(request);
  const args = Object.fromEntries([...platinumCommands[request.command]].sort().map(key => [key, request.args[key]]));
  return JSON.stringify([request.projectId, request.command, request.requestId, args]);
}
export function initialPlatinumState(tenantId, projectId) {
  if (!identifier(tenantId) || !identifier(projectId)) fail('invalid_input', 'Invalid tenant or project.');
  return { format: 1, tenantId, projectId, version: 0, objectives: [], sprints: [], work: [], rewards: [],
    reservations: [], ledger: [], requests: [], decisions: [], appeals: [], scale: initialScale() };
}

function grant(principal, projectId, command) {
  return Array.isArray(principal.grants) && principal.grants.some(g =>
    g?.projectId === projectId && Array.isArray(g.commands) && g.commands.includes(command));
}
function confirm(principal, canonical) {
  if (principal.kind !== 'human' || principal.confirmedRequest !== canonical) {
    fail('forbidden', 'An independent human confirmation for this exact operation is required.');
  }
}
function lookup(rows, key, id) {
  const row = rows.find(item => item[key] === id);
  if (!row) fail('not_found', 'Scoped record was not found.');
  return row;
}
function add(rows, key, row) {
  if (rows.some(item => item[key] === row[key])) fail('conflict', 'This identifier already exists.');
  rows.push(row);
}
function versioned(row, version, states) {
  if (row.version !== version) fail('stale_version', 'The record changed. Read its current version.');
  if (!states.includes(row.status)) fail('invalid_state', 'The requested transition is unavailable.');
}
function requireOpenSprint(state, sprintId) {
  const sprint = lookup(state.sprints, 'sprintId', sprintId);
  if (sprint.status !== 'open') fail('invalid_state', 'This sprint is closed. Explicitly move unfinished work before continuing.');
  return sprint;
}
function wallet(state, actorId) {
  const balance = { xp: 0, credits: 0, reserved: 0 };
  for (const line of state.ledger) {
    if (line.beneficiaryId === actorId) {
      balance.xp += line.xp;
      balance.credits += line.credits;
      balance.reserved += line.held;
    }
  }
  return { ...balance, available: balance.credits - balance.reserved };
}
function append(state, principal, request, beneficiaryId, entryId, xp, credits, held) {
  const balance = wallet(state, beneficiaryId);
  const next = [balance.xp + xp, balance.credits + credits, balance.reserved + held, balance.available + credits - held];
  if (next.some(n => !Number.isSafeInteger(n) || n < 0)) fail('insufficient_balance', 'Insufficient unreserved internal balance.');
  add(state.ledger, 'entryId', { entryId, beneficiaryId, actorId: principal.actorId, roleId: principal.roleId,
    requestId: request.requestId, sequence: state.version + 1, command: request.command, xp, credits, held });
}
function board(state, principal) {
  const manage = grant(principal, state.projectId, 'work.create') || grant(principal, state.projectId, 'work.review');
  let { work, sprints, objectives } = state;
  if (!manage) {
    work = work.filter(item => item.assigneeId === principal.actorId);
    const sprintIds = new Set(work.map(item => item.sprintId));
    sprints = sprints.filter(sprint => sprintIds.has(sprint.sprintId));
    const objectiveIds = new Set(sprints.map(sprint => sprint.objectiveId));
    objectives = objectives.filter(objective => objectiveIds.has(objective.objectiveId));
  }
  const fulfill = principal.kind === 'human' && grant(principal, state.projectId, 'credits.redeem');
  const reservations = state.reservations.filter(r => fulfill || r.owner === principal.actorId)
    .map(({ reservationId, rewardId, amount, status, version, owner }) =>
      ({ reservationId, rewardId, amount, status, version, beneficiaryId: owner }));
  let legacySequences;
  const requestKey = entry => JSON.stringify([entry.actorId, entry.requestId]);
  const history = state.ledger.filter(line => line.beneficiaryId === principal.actorId).map(line => {
    let sequence = line.sequence;
    if (sequence == null) {
      // Older v1 snapshots keep the sequence on the immutable request.
      legacySequences ??= new Map(state.requests.map(request => [requestKey(request), request.sequence]));
      sequence = legacySequences.get(requestKey(line));
    }
    return { entryId: line.entryId, command: line.command, requestId: line.requestId, sequence,
      xp: line.xp, credits: line.credits, held: line.held };
  });
  const governance = principal.kind === 'human' && reviewRoles.includes(principal.roleId) &&
    (grant(principal, state.projectId, 'decision.record') || grant(principal, state.projectId, 'scale.advance'));
  const scaleState = state.scale ?? initialScale();
  function publicRecord(source) {
    const copy = { ...source };
    for (const key of ['reviewedBy', 'createdBy', 'submittedBy', 'resolvedBy']) delete copy[key];
    return copy;
  }
  const scale = { stage: scaleState.stage, version: scaleState.version,
    history: governance ? scaleState.history.map(publicRecord) : [] };
  const decisions = governance ? (state.decisions ?? []).map(publicRecord) : [];
  const resolve = principal.kind === 'human' && reviewRoles.includes(principal.roleId) && grant(principal, state.projectId, 'appeal.resolve');
  const appeals = (state.appeals ?? []).filter(a => a.submittedBy === principal.actorId || resolve)
    .map(publicRecord);
  return { objectives, sprints, work, rewards: state.rewards, reservations, history, decisions, appeals, scale };
}
function transition(state, principal, request, canonical) {
  const args = request.args, actor = principal.actorId;
  switch (request.command) {
    case 'decision.record':
      add(state.decisions ??= [], 'decisionId', { ...args, createdBy: actor, version: 1 });
      return { decisionId: args.decisionId, version: 1 };
    case 'scale.advance': {
      const scale = state.scale ??= initialScale();
      if (args.expectedVersion !== scale.version) fail('stale_version', 'The scaling stage changed.');
      if (args.stage !== stages[stages.indexOf(scale.stage) + 1]) fail('invalid_state', 'Only the next scaling stage is available.');
      const decision = lookup(state.decisions ?? [], 'decisionId', args.decisionId);
      if (actor === decision.createdBy) fail('forbidden', 'The ADR author cannot independently authorize its scaling gate.');
      if (scale.history.some(step => step.decisionId === args.decisionId || step.evidenceRef === args.evidenceRef)) {
        fail('invalid_state', 'A new gate requires a fresh decision and evidence reference.');
      }
      scale.stage = args.stage;
      scale.version++;
      scale.history.push({ stage: scale.stage, version: scale.version, decisionId: decision.decisionId,
        evidenceRef: args.evidenceRef, reviewedBy: actor });
      return { stage: scale.stage, version: scale.version, decisionId: decision.decisionId };
    }
    case 'appeal.submit': {
      const w = lookup(state.work, 'workId', args.workId);
      if (actor !== w.assigneeId) fail('forbidden', 'Only the beneficiary can file this appeal.');
      versioned(w, args.expectedVersion, ['accepted', 'reversed']);
      const appeals = state.appeals ??= [];
      if (appeals.some(a => a.workId === w.workId && (a.status === 'open' || a.workVersion === w.version))) {
        fail('conflict', 'There is already an appeal for this work decision.');
      }
      add(appeals, 'appealId', { appealId: args.appealId, workId: w.workId, workVersion: w.version,
        reasonRef: args.reasonRef, submittedBy: actor, status: 'open', version: 1 });
      return { appealId: args.appealId, status: 'open', version: 1 };
    }
    case 'appeal.resolve': {
      const appeal = lookup(state.appeals ?? [], 'appealId', args.appealId);
      const work = lookup(state.work, 'workId', appeal.workId);
      const reversal = state.ledger.find(entry => entry.entryId === 'reversal:' + work.workId);
      if ([appeal.submittedBy, work.createdBy, work.reviewedBy, reversal?.actorId].includes(actor)) {
        fail('forbidden', 'An uninvolved reviewer must decide the appeal.');
      }
      versioned(appeal, args.expectedVersion, ['open']);
      Object.assign(appeal, { status: 'resolved', outcome: args.outcome, resolutionRef: args.resolutionRef,
        resolvedBy: actor, version: appeal.version + 1 });
      return { appealId: appeal.appealId, status: appeal.status, outcome: appeal.outcome, version: appeal.version };
    }
    case 'objective.create':
      add(state.objectives, 'objectiveId', { ...args, version: 1 });
      return { objectiveId: args.objectiveId, version: 1 };
    case 'sprint.create':
      lookup(state.objectives, 'objectiveId', args.objectiveId);
      add(state.sprints, 'sprintId', { ...args, status: 'open', version: 1 });
      return { sprintId: args.sprintId, status: 'open', version: 1 };
    case 'sprint.close': {
      const s = lookup(state.sprints, 'sprintId', args.sprintId);
      versioned(s, args.expectedVersion, ['open']);
      const unfinishedCount = state.work.filter(w => w.sprintId === s.sprintId && !['accepted', 'reversed'].includes(w.status)).length;
      Object.assign(s, { status: 'closed', reviewRef: args.reviewRef, improvement: args.improvement, version: s.version + 1 });
      return { sprintId: s.sprintId, status: s.status, version: s.version, unfinishedCount };
    }
    case 'work.create':
      requireOpenSprint(state, args.sprintId);
      if (args.assigneeId === actor) fail('forbidden', 'The beneficiary cannot price their own work.');
      add(state.work, 'workId', { ...args, createdBy: actor, status: 'open', version: 1 });
      return { workId: args.workId, status: 'open', version: 1 };
    case 'work.carryover': {
      const w = lookup(state.work, 'workId', args.workId);
      versioned(w, args.expectedVersion, ['open', 'returned', 'submitted']);
      const previous = lookup(state.sprints, 'sprintId', w.sprintId), next = requireOpenSprint(state, args.sprintId);
      if (previous.status !== 'closed' || previous.objectiveId !== next.objectiveId) {
        fail('invalid_state', 'Carry unfinished work from a closed sprint to an open sprint on the same objective.');
      }
      Object.assign(w, { sprintId: next.sprintId, version: w.version + 1 });
      return { workId: w.workId, sprintId: w.sprintId, previousSprintId: previous.sprintId, status: w.status, version: w.version };
    }
    case 'work.submit': {
      const w = lookup(state.work, 'workId', args.workId);
      if (actor !== w.assigneeId) fail('forbidden', 'Assigned worker required.');
      versioned(w, args.expectedVersion, ['open', 'returned']);
      requireOpenSprint(state, w.sprintId);
      Object.assign(w, { evidenceRef: args.evidenceRef, status: 'submitted', version: w.version + 1 });
      return { workId: w.workId, status: w.status, version: w.version };
    }
    case 'work.review': {
      const w = lookup(state.work, 'workId', args.workId);
      if ([w.assigneeId, w.createdBy].includes(actor)) fail('forbidden', 'Reviewer must be independent of the beneficiary and work sponsor.');
      versioned(w, args.expectedVersion, ['submitted']);
      requireOpenSprint(state, w.sprintId);
      const accepted = args.decision === 'accept';
      if (accepted) append(state, principal, request, w.assigneeId, 'award:' + w.workId, w.xp, w.credits, 0);
      Object.assign(w, { reviewRef: args.reviewRef, reviewedBy: actor, status: accepted ? 'accepted' : 'returned', version: w.version + 1 });
      return { workId: w.workId, status: w.status, version: w.version };
    }
    case 'award.reverse': {
      const w = lookup(state.work, 'workId', args.workId);
      if ([w.assigneeId, w.reviewedBy].includes(actor)) fail('forbidden', 'Independent reversal reviewer required.');
      versioned(w, args.expectedVersion, ['accepted']);
      append(state, principal, request, w.assigneeId, 'reversal:' + w.workId, -w.xp, -w.credits, 0);
      Object.assign(w, { status: 'reversed', reasonRef: args.reasonRef, version: w.version + 1 });
      return { workId: w.workId, status: w.status, version: w.version };
    }
    case 'reward.define':
      add(state.rewards, 'rewardId', { ...args, version: 1 });
      return { rewardId: args.rewardId, version: 1 };
    case 'credits.reserve': {
      const reward = lookup(state.rewards, 'rewardId', args.rewardId);
      if (args.amount !== reward.cost) fail('conflict', 'Reservation amount must equal the approved catalog cost.');
      add(state.reservations, 'reservationId', { ...args, owner: actor, status: 'reserved', version: 1 });
      append(state, principal, request, actor, 'reserve:' + args.reservationId, 0, 0, args.amount);
      return { reservationId: args.reservationId, status: 'reserved', version: 1 };
    }
    case 'credits.redeem':
    case 'credits.refund': {
      const r = lookup(state.reservations, 'reservationId', args.reservationId);
      const redeem = request.command === 'credits.redeem';
      versioned(r, args.expectedVersion, redeem ? ['reserved'] : ['reserved', 'redeemed']);
      if (redeem || r.status === 'redeemed' || actor !== r.owner) {
        confirm(principal, canonical);
        if (actor === r.owner) fail('forbidden', 'Independent fulfillment or refund approval required.');
      }
      const reserved = r.status === 'reserved';
      append(state, principal, request, r.owner, (redeem ? 'redeem:' : 'refund:') + r.reservationId,
        0, redeem ? -r.amount : reserved ? 0 : r.amount, reserved ? -r.amount : 0);
      Object.assign(r, { status: redeem ? 'redeemed' : 'refunded', version: r.version + 1 });
      return { reservationId: r.reservationId, status: r.status, version: r.version };
    }
  }
}

export function applyPlatinum(state, principal, request) {
  const canonical = canonicalPlatinumRequest(request);
  if (!principal || !identifier(principal.actorId) || !identifier(principal.roleId) || !identifier(principal.tenantId) ||
      !['human', 'agent'].includes(principal.kind) || state?.format !== 1 || state.tenantId !== principal.tenantId ||
      state.projectId !== request.projectId || !grant(principal, request.projectId, request.command)) {
    fail('forbidden', 'Current tenant, project and actor grants are required.');
  }
  const receipt = data => ({ command: request.command, projectId: request.projectId, requestId: request.requestId,
    data: structuredClone(data), replayed: false });
  if (readable.includes(request.command)) {
    const data = request.command === 'platinum.wallet' ? wallet(state, principal.actorId) : board(state, principal);
    return { state, receipt: receipt(data), changed: false };
  }
  if (privileged.includes(request.command)) confirm(principal, canonical);
  if (['sprint.close', 'work.carryover', 'decision.record'].includes(request.command) && !leadRoles.includes(principal.roleId)) {
    fail('forbidden', 'The lead or owner must confirm.');
  }
  if (['scale.advance', 'appeal.resolve'].includes(request.command) && !reviewRoles.includes(principal.roleId)) {
    fail('forbidden', 'A designated human reviewer must confirm.');
  }
  const prior = state.requests.find(r => r.actorId === principal.actorId && r.requestId === request.requestId);
  if (prior) {
    if (prior.canonical !== canonical) fail('conflict', 'Request ID was already used for different parameters.');
    if (prior.humanConfirmed) confirm(principal, canonical);
    return { state, receipt: { ...structuredClone(prior.receipt), replayed: true }, changed: false };
  }
  const next = structuredClone(state);
  const result = receipt(transition(next, principal, request, canonical));
  next.version++;
  next.requests.push({ sequence: next.version, actorId: principal.actorId, roleId: principal.roleId,
    actorKind: principal.kind, humanConfirmed: principal.kind === 'human' && principal.confirmedRequest === canonical,
    requestId: request.requestId, canonical, receipt: structuredClone(result) });
  return { state: next, receipt: result, changed: true };
}
