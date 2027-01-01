import {words} from '../../../lib/journey'
import {useI18n} from '../../i18n'

// Only owners can assign urgent or complex work. The server verifies both.
export function TaskPriority({owner,priority,busy,label}:{
  owner:boolean;priority?:string;busy:boolean;label?:boolean
}){
  const w=words(useI18n().locale)
  const name=w('Пріоритет','Приоритет','Priority','עדיפות')
  const needsOwner=!owner&&(priority==='urgent'||priority==='focus')
  const select=<select name="priority" disabled={busy} aria-label={name}
    defaultValue={owner&&priority?priority:'normal'}>
    <option value="normal">{w('Звичайний','Обычный','Normal','רגיל')}</option>
    {owner&&<option value="focus">{w('Важливе','Важная','Focus','חשוב')}</option>}
    {owner&&<option value="urgent">{w('Термінове','Срочная','Urgent','דחוף')}</option>}
  </select>
  if(owner)return label?<label>{name}{select}</label>:select
  return <>
    <input type="hidden" name="priority" value="normal"/>
    {needsOwner&&<small role="status" data-standard-only>{w(
      'Підвищити пріоритет може власник. Якщо продовжиш, завдання матиме звичайний пріоритет.',
      'Повысить приоритет может владелец. Если продолжишь, у задачи будет обычный приоритет.',
      'Only the owner can raise priority. Continuing creates this task with normal priority.',
      'רק הבעלים רשאי להעלות עדיפות. המשך ייצור משימה בעדיפות רגילה.'
    )}</small>}
  </>
}
