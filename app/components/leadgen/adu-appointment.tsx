import type { InputHTMLAttributes } from 'react'
import { aduAppointmentKey } from '../../lib/adu-partner'
import { useI18n } from '../i18n'
import { Field } from './ui'

export const aduAppointmentInput = 'answer-' + aduAppointmentKey

type Props = Pick<InputHTMLAttributes<HTMLInputElement>, 'value' | 'defaultValue' | 'onChange' | 'required' | 'disabled'>

export function AduAppointmentField(props: Props) {
  const { t } = useI18n()
  return <Field label={t('Дата и время встречи (Лос-Анджелес)') + ' *'}>
    <input {...props} name={aduAppointmentInput} type="datetime-local" />
  </Field>
}
