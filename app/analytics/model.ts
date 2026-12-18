export const workflows = ['planning', 'goals', 'handoffs'] as const;
export type Workflow = (typeof workflows)[number];
export type Shortcut = Workflow | 'automatic' | 'hidden';
export type Counters = {workflow: Workflow; saved: number; invalid: number; conflict: number; unavailable: number};

export const workflowNames: Record<Workflow,string> = {
  planning:'Задачі та спринти', goals:'Цілі', handoffs:'Передача роботи',
};
const advice = {
  planning:'Перевірте з командою, чи зрозуміло, як обрати напрям, дати та виконавця задачі.',
  goals:'Перевірте, чи команда розуміє критерій приймання та поля форми цілі.',
  handoffs:'Перевірте, чи вдається одразу обрати доступного отримувача та предмет передачі.',
};
// Each experiment pairs a workflow change with a separately verifiable charter measure.
const experiments = {
  planning: {
    goalIds: ['wellbeing', 'satisfaction'],
    question: 'Після зміни планувальника перевірте з командою, чи вона раніше дізнається свій графік. На квартальному огляді звірте результат із груповою оцінкою задоволення.',
  },
  goals: {
    goalIds: ['income'],
    question: 'Для цілі, пов’язаної з доходом, визначте відповідального за перевірку чистого доходу після закриття кварталу.',
  },
  handoffs: {
    goalIds: ['reputation'],
    question: 'Якщо передача стосується клієнта чи партнера, перевірте з ними якість взаємодії під час наступного опитування репутації.',
  },
} as const;
export function selectShortcut(choice: Shortcut, rows: Counters[]): Workflow | null {
  if (choice === 'hidden') return null;
  if (choice !== 'automatic') return choice;
  const successful = rows.filter(row => row.saved >= 2)
    .sort((a,b) => b.saved - a.saved || workflows.indexOf(a.workflow) - workflows.indexOf(b.workflow));
  return successful[0]?.workflow ?? null;
}
const errorTypes = ['conflict', 'invalid', 'unavailable'] as const;
export type TipReason = (typeof errorTypes)[number];

const invalidAction: Record<Workflow, string> = {
  planning: 'Перед збереженням перевірте дати й доступний напрям задачі.',
  goals: 'Перед збереженням перевірте обов’язкові поля цілі й критерій її виконання.',
  handoffs: 'Перед відправленням перевірте отримувача й предмет передачі.',
};

export function selectTip(choice: Shortcut, rows: Counters[]) {
  if (choice === 'hidden') return null;
  const candidates = rows.flatMap(row => {
    if (choice !== 'automatic' && choice !== row.workflow) return [];
    const attempts = row.saved + row.invalid + row.conflict + row.unavailable;
    return errorTypes
      .filter(reason => row[reason] >= 2 && row[reason] / attempts >= 0.2)
      .map(reason => ({workflow: row.workflow, reason, count: row[reason]}));
  });
  candidates.sort((a, b) => b.count - a.count
    || workflows.indexOf(a.workflow) - workflows.indexOf(b.workflow)
    || errorTypes.indexOf(a.reason) - errorTypes.indexOf(b.reason));
  if (!candidates.length) return null;
  const {workflow, reason} = candidates[0];
  const actions: Record<TipReason, string> = {
    conflict: 'Спочатку відкрийте актуальну версію запису й звірте зміни перед наступним збереженням.',
    invalid: invalidAction[workflow],
    unavailable: 'Перевірте, чи попередня зміна збереглася, перш ніж повторити запит.',
  };
  return {workflow, reason, action: actions[reason], href: '/core?tab=' + workflow};
}

export function summarizeRow(row: Counters) {
  const errors = row.invalid + row.conflict + row.unavailable;
  const attempts = row.saved + errors;
  const next = errors < 3 || errors / attempts < 0.2 ? null
    : row.unavailable >= Math.max(row.invalid,row.conflict) ? 'Перевірте доступність сервісу й повторіть перевірку після відновлення.'
    : row.conflict > row.invalid ? 'Перевірте, чи перед редагуванням команда бачить найсвіжішу версію запису.'
    : advice[row.workflow];
  return {...row, attempts, completionPercent: attempts ? Math.round(row.saved * 100 / attempts) : null, next, experiment: next ? experiments[row.workflow] : null};
}
