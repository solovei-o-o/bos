export const departments = ['buying','finance','operations','tech','calls','garage','adu','management'] as const;
export type Department = typeof departments[number];
export const roomNames = {
  general:'General', buying:'Медіабаїнг', finance:'Фінанси', operations:'Операційний',
  tech:'Технічний', calls:'Менеджери дзвінків', garage:'Клієнтський сервіс', adu:'Партнерства', management:'Project Management',
};
export type FixedRoom = keyof typeof roomNames;
export type SpaceId = `s-${string}`;
export type Room = FixedRoom | SpaceId;
export const isSpace=(name:unknown):name is SpaceId=>typeof name==='string'&&/^s-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(name);
export const roomLabel=(id:Room)=>isSpace(id)?'Чат':roomNames[id];
export type GooglePurpose = 'docs'|'mirror'|'calendar'|'mail'|'directory';
export const categories = ['Реклама','Сервіси','Оплата роботи','Обладнання','Інше'] as const;
export const currencies = ['USDT','USD','UAH','EUR'] as const;
export type Currency = typeof currencies[number];
export function units(value:string, currency:Currency) {
  const places=currency==='USDT'?6:2;
  const [whole,fraction='']=value.trim().replace(',','.').split('.');
  if(!/^\d{1,12}([.,]\d+)?$/.test(value.trim())||fraction.length>places) return null;
  return (whole+fraction.padEnd(places,'0')).replace(/^0+(?=\d)/,'');
}
export const usdtContract='TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
export function money(value:string, currency:Currency='USDT') {
  return formatAsset(value,currency==='USDT'?6:2,currency);
}
export function formatAsset(value:string,n:number,symbol:string) {
  const digits=value.replace(/^-/,'').padStart(n+1,'0');
  const fraction=n?digits.slice(-n).replace(/0+$/,'').padEnd(Math.min(2,n),'0'):'';
  return (value.startsWith('-')?'−':'') + (n?digits.slice(0,-n):digits).replace(/\B(?=(\d{3})+(?!\d))/g,'\u202f') +
    (fraction?','+fraction:'')+' '+symbol;
}
export function kyivDay(d=new Date()) {
  return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Kyiv',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
}
export const dayOffset=(day:string,days:number)=>new Date(Date.parse(day+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);
export const planStatus={planned:'У плані',active:'У роботі',blocked:'Заблоковано',done:'Готово'} as const;
export const decisionLabels={pending:'На погодженні',approved:'Погоджено',declined:'Відхилено',cancelled:'Скасовано'} as const;
