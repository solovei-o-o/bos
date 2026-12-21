import {z} from 'zod'
import {validDate} from '../lib/utc-day.ts'

export const calendarDate=z.string().refine(validDate)
