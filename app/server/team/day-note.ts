import type {DailyFacts,DayNote} from '../../lib/daily.ts'
import {words} from '../../lib/journey.ts'
import type {Department} from '../../lib/team.ts'

export function suggest({counts:c,queue,week,language,workday}:DailyFacts,department:Department):DayNote{
  const t=words(language),first=queue[0],done=week[6].completed
  const finished=week.reduce((n,d)=>n+d.completed,0)
  const behind=week.some(d=>d.completed>d.onTime)
  const summary=c.late===1&&!c.due?t('Одне завдання прострочено. Нових дедлайнів сьогодні немає.','Одна задача просрочена. Новых сроков на сегодня нет.',
      'One task is overdue. No other deadlines today.','משימה אחת באיחור. אין מועדי הגשה נוספים היום.'):
    c.late?t(`Прострочено — ${c.late}. До кінця дня потрібно здати ще ${c.due}.`,
      `Просрочено — ${c.late}. До конца дня нужно сдать ещё ${c.due}.`,`${c.late} overdue. Another ${c.due} due today.`,`${c.late} באיחור ועוד ${c.due} להיום.`):
    c.due===1?t('На сьогодні залишилося одне завдання з дедлайном.','На сегодня осталась одна задача со сроком.','One task is still due today.','נותרה משימה אחת להיום.'):
    c.due?t(`До кінця дня треба завершити ${c.due}. Уже виконано ${done}.`,`До конца дня нужно завершить ${c.due}. Уже выполнено ${done}.`,
      `${c.due} still due today. You've finished ${done} so far.`,`נותרו ${c.due} להיום. כבר הושלמו ${done}.`):
    c.urgent===1?t('У черзі одне термінове завдання. Прострочених немає.','В очереди одна срочная задача. Просроченных нет.',
      'One urgent task is open. No overdue work.','יש משימה אחת דחופה. אין משימות באיחור.'):
    c.urgent?t(`У черзі є термінові завдання — ${c.urgent}. Строки поки під контролем.`,`В очереди есть срочные задачи — ${c.urgent}. Сроки пока под контролем.`,
      `${c.urgent} marked urgent. No missed deadlines.`,`${c.urgent} בדחיפות גבוהה. אין משימות באיחור.`):
    done?t('На сьогодні всі завдання з дедлайном закрито.','План на сегодня закрыт. Все сроки под контролем.',
      'Today’s deadlines are covered.','כל המשימות להיום הושלמו בזמן.'):
    t('На сьогодні немає обов’язкових дедлайнів.','На сегодня нет обязательных дедлайнов.','Nothing is due today.','אין מועדי הגשה להיום.')
  const plan=!workday?t('Сьогодні вихідний. Ось що варто взяти в наступну зміну.','Сегодня выходной. Вот с чего начать следующую смену.',
      'It’s your day off. Save this plan for your next shift.','היום יום מנוחה. התוכנית מתאימה למשמרת הבאה.'):
    first?.urgent?t('Почни з термінового. Узгодь з командою, що можна перенести.','Начни со срочного. Уточни с командой, что можно перенести.',
      'Take the urgent item first. Agree with your team on what can wait.','מומלץ להתחיל בדחוף ולתאם עם הצוות מה אפשר לדחות.'):
    first?.deadline==='overdue'?t('Повернись до простроченого завдання й повідом, коли буде результат.','Вернись к просроченной задаче и сообщи, когда будет результат.',
      'Return to the overdue task and share a realistic finish time.','כדאי לחזור למשימה שבאיחור ולעדכן מתי צפוי סיום.'):
    first?.active?t('Доведи розпочате до результату перед наступним завданням.','Заверши начатое перед следующей задачей.',
      'Finish the work in progress before starting another task.','כדאי לסיים את מה שכבר התחלת לפני מעבר למשימה הבאה.'):
    first?t('Почни з найближчого дедлайну й визнач перший крок.','Начни с ближайшего дедлайна и определи первый шаг.',
      'Choose the closest deadline and define the first step.','כדאי להתחיל במועד הקרוב ולהגדיר את הצעד הראשון.'):
    c.blocked?t('Уточни, від кого залежить наступний крок.','Уточни, от кого зависит следующий шаг.','Check who can unblock the next step.','חשוב לברר מי יכול לקדם את השלב הבא.'):
    c.open?t('Майбутні завдання можна залишити на заплановану дату.','Будущие задачи можно оставить до запланированной даты.',
      'Leave scheduled work for its start date.','המשימות העתידיות יכולות להמתין לתאריך שנקבע.'):
    t('У черзі порожньо. Звір із командою наступну ціль.','Очередь пуста. Сверь с командой следующую цель.','Your queue is clear. Agree on the next goal with your team.','התור ריק. זה הזמן לתאם את היעד הבא עם הצוות.')
  const tip=c.blocked?t('Є блокування. Додай у звіт, чого бракує і від кого чекаєш відповіді.','Есть блокировка. Укажи в отчёте, чего не хватает и от кого ждёшь ответа.',
    'Record what is missing and whose reply will unblock the task.','יש חסימה. בדוח כדאי לציין מה חסר ולמי ממתינים.'):
    c.active>1?t('Обери одне завдання для фокуса. До решти повернись після перевірки результату.','Выбери одну задачу для фокуса. К остальным вернись после проверки результата.',
      'Focus on one task. Return to the others after checking the result.','מומלץ להתמקד במשימה אחת ולחזור לשאר לאחר בדיקת התוצאה.'):
    behind?t('За останні сім днів були запізнення. Залиши час на перевірку перед дедлайном.','За неделю были опоздания. Оставь время на проверку перед дедлайном.',
      'There were late finishes in the last seven days. Leave a buffer for review.','בשבעת הימים האחרונים היו איחורים. כדאי להשאיר זמן לבדיקה.'):
    !c.open&&finished?t('Збережи в підсумку тижня, що допомогло вкластися у строки.','Запиши в итогах недели, что помогло уложиться в срок.',
      'Save what helped you meet your deadlines in your weekly recap.','כדאי לשמור בסיכום השבוע מה עזר לעמוד בזמנים.'):
    ({
      garage:t('Звір адресу, час, виконавця та звіт про фактичний виїзд.','Сверь адрес, время, мастера и отчёт о выезде.','Check the address, time, technician and on-site report.','יש לוודא כתובת, שעה, טכנאי ודוח ביקור.'),
      adu:t('Після консультації зафіксуй домовленість і наступну зустріч.','После консультации запиши договорённость и следующую встречу.','After the consultation, record the agreement and the next appointment.','אחרי הייעוץ יש לתעד את הסיכום ואת מועד הפגישה הבאה.'),
      management:t('Перевір прострочені задачі, блокування й відповідальних.','Проверь просроченные задачи, блокировки и ответственных.','Check overdue work, blockers and owners.','יש לבדוק משימות באיחור, חסמים ואחראים.'),
      buying:t('Перед здачею звір джерело та ідентифікатор кампанії зі звітом.','Перед сдачей сверь источник и идентификатор кампании с отчётом.','Cross-check the source and campaign ID against the report.','כדאי לוודא שהמקור ומזהה הקמפיין תואמים לדוח.'),
      operations:t('Запиши очікуваний результат і хто його перевірить.','Запиши ожидаемый результат и кто его проверит.','Write down the expected outcome and who will verify it.','כדאי לכתוב מה התוצאה הרצויה ומי יבדוק אותה.'),
      calls:t('Після розмови зафіксуй результат і дату наступного контакту.','После разговора зафиксируй результат и дату следующего контакта.','Log the outcome of each call and the next contact date.','בסיום שיחה חשוב לתעד את התוצאה ומועד הקשר הבא.'),
      tech:t('Перевір сценарій користувача та додай результат перевірки.','Проверь сценарий пользователя и приложи результат проверки.','Walk through the user flow and attach the test result.','כדאי לבדוק את מסלול המשתמש ולצרף את התוצאה.'),
      finance:t('Перед погодженням звір суму, валюту та підтвердження витрати.','Перед согласованием сверь сумму, валюту и подтверждение расхода.','Check the amount, currency and receipt before approval.','לפני אישור חשוב לבדוק את הסכום, המטבע והאסמכתה.'),
    })[department]
  return {summary,plan,tip}
}

/** The private review can be computed and saved with no outside service.
 * Only closed work contributes to the on-time denominator. */
export function weeklyReview(facts:DailyFacts,department:Department):DayNote{
  const t=words(facts.language),base=suggest(facts,department)
  const total=facts.week.reduce((n,d)=>n+d.completed,0)
  const onTime=facts.week.reduce((n,d)=>n+d.onTime,0)
  const xp=facts.week.reduce((n,d)=>n+d.points,0)
  const trend=total?t(`За 7 днів вчасно виконано ${onTime} з ${total}.`,`За 7 дней в срок выполнено ${onTime} из ${total}.`,
    `Over 7 days, ${onTime} of ${total} finished on time.`,`ב־7 ימים הושלמו בזמן ${onTime} מתוך ${total}.`):
    t('За 7 днів ще немає завершень із балами.','За 7 дней ещё нет завершений с баллами.',
      'No scored completions in the last 7 days.','אין עדיין משימות שהושלמו עם ניקוד ב־7 הימים האחרונים.')
  return {...base,summary:base.summary+' '+trend+(xp?' +'+xp+' XP':'')}
}
