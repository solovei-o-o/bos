'use client';

import {registerLanguages} from '../i18n/uk.ts'
import {Component, type ReactNode} from 'react';
import {RefreshCw} from 'lucide-react';
import {useI18n} from '../i18n';
const labels=registerLanguages({
  ru:{error:'Не удалось открыть этот раздел.',retry:'Повторить',reload:'Обновить страницу'},
  en:{error:'This section could not be opened.',retry:'Try again',reload:'Reload page'},
  he:{error:'לא ניתן היה לפתוח את האזור הזה.',retry:'ניסיון חוזר',reload:'טעינת הדף מחדש'},
});
function Failure({retry}:{retry:()=>void}) {
  const l=labels[useI18n().locale];
  return <div className="office-module-error" role="alert"><p>{l.error}</p>
    <button type="button" onClick={retry}><RefreshCw size={16}/>{l.retry}</button>
    <button type="button" onClick={()=>window.location.reload()}>{l.reload}</button>
  </div>;
}
export class ModuleBoundary extends Component<{children:ReactNode},{failed:boolean}> {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  render(){return this.state.failed?<Failure retry={()=>this.setState({failed:false})}/>:this.props.children;}
}
