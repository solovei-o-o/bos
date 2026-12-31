'use client'
import type {ReactNode} from 'react'
import {CheckCircle2,CircleAlert,LoaderCircle} from 'lucide-react'
import {tr,useI18n} from './i18n'

export function Busy({ label = tr("Загружаем данные…") }: { label?: string }) {
 useI18n()
 return <div className="lg-loading" role="status"><LoaderCircle className="lg-spin" size={22} aria-hidden="true" />{label}</div> }
export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
 useI18n()
 return <label className="lg-field"><span>{label}</span>{children}{hint ? <small>{hint}</small> : null}</label> }
export function Alert({ children, error = false }: { children: ReactNode; error?: boolean }) {
 useI18n()
 return <div className={`lg-alert ${error ? 'error' : ''}`} role={error ? 'alert' : 'status'}>{error ? <CircleAlert size={18} aria-hidden="true" /> : <CheckCircle2 size={18} aria-hidden="true" />}<span>{children}</span></div> }
