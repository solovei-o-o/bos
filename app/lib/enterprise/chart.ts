// Local chart of accounts. The first group is controlled by subledgers.
// General journals cannot change bank, receivable or payable balances.
export const accounts=[
  ['cash','1010','asset',false,'Гроші','Cash'],
  ['bank','1011','asset',false,'Банк · AP','AP bank'],
  ['wallet','1012','asset',false,'Гаманець · AP','AP wallet'],
  ['transit','1020','asset',false,'В дорозі','In transit'],
  ['receivable','1100','asset',false,'Дебітори','Receivables'],
  ['prepaid','1200','asset',false,'Передплата реклами','Media prepayments'],
  ['inventory','1300','asset',true,'Запаси','Inventory'],
  ['fixed','1500','asset',true,'Основні засоби','Equipment'],
  ['contra','1590','asset',true,'Накопичена амортизація','Accumulated depreciation'],
  ['payable','2000','liability',false,'Кредитори','Payables'],
  ['provisions','2100','liability',true,'Забезпечення','Provisions'],
  ['deferred','2200','liability',true,'Доходи майбутніх періодів','Deferred revenue'],
  ['capital','3000','equity',false,'Капітал','Capital'],
  ['retained','3100','equity',true,'Нерозподілений результат','Retained earnings'],
  ['revenue','4000','income',false,'Продажі','Sales'],
  ['otherincome','4200','income',true,'Інший дохід','Other income'],
  ['media','5000','cost',false,'Реклама','Media'],
  ['payroll','5100','cost',false,'Персонал','Payroll'],
  ['fees','5200','cost',false,'Комісії','Fees'],
  ['expense','5300','cost',false,'Послуги та закупівлі','Services and purchases'],
  ['depreciation','5400','cost',true,'Амортизація','Depreciation'],
  ['adjustment','5900','cost',true,'Інші витрати','Other costs']
] as const
export const manualCodes:string[]=accounts.filter(a=>a[3]).map(a=>a[0])
