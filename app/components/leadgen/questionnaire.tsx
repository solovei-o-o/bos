import {useI18n} from '../i18n'
import type {Lead, QuestionnaireAnswer, Session} from './types'

export function canReadQuestionnaire(session:Session,lead:Lead):boolean {
  return session.appRole==='owner' || session.appRole==='admin' ||
    (session.appRole==='manager' && !!session.userId && (lead.operatorId===session.userId || session.projectIds?.includes(lead.projectId)===true))
}

export function LeadQuestionnaire({items}:{items:QuestionnaireAnswer[]}) {
  const {t}=useI18n()
  return <section className="lg-source-questionnaire" aria-label={t('Анкета клиента')}>
    <h3>{t('Ответы из формы')}</h3>
    <dl>{items.map(({question,answers},index)=><div key={index}>
      <dt dir="auto">{question}</dt>
      <dd>{answers.length===0?<span>{t('Ответ не указан')}</span>:answers.length===1?<span dir="auto">{answers[0]}</span>:
        <ul>{answers.map((answer,i)=><li key={i} dir="auto">{answer}</li>)}</ul>}</dd>
    </div>)}</dl>
  </section>
}
