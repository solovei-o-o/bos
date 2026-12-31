// Only the native showcase and browser rehearsal import these synthetic
// transactions. All amounts use the same service as an ordinary company.
export async function demoFinance({api,db,employee,ledger,buyer,newId}){
  const day=n=>new Date(Date.now()+n*86400000).toISOString().slice(0,10)
  const post=async(who,action,ref,params={},offset=0,currency='USD')=>(await api(who,'bos/finance',
    {action,requestId:newId(),ref,day:day(offset),currency,...params})).body.id
  const desk='core',source=db.prepare("SELECT id FROM lg_sources ORDER BY CASE WHEN lower(name) LIKE '%meta%' THEN 0 ELSE 1 END,name LIMIT 1").get().id
  const common={node:desk,source,buyer:buyer.id,geo:'ID'},finance=ledger.jar
  const account=await post(employee,'account','DEMO-CASH',{node:desk,amount:10000000,peer:'Station · Bank'},-24)
  await post(employee,'account','DEMO-RESERVE',{node:desk,amount:0,peer:'Station · Reserve'},-24)
  await post(employee,'account','DEMO-TRC20',{node:desk,amount:6500120000,peer:'Station · TRC20'},-12,'USDT')
  await post(employee,'limit','DEMO-LIMIT',{node:desk,version:null,due:day(0).slice(0,7)+'-01',amount:18000000})
  const invoice=await post(finance,'invoice','DEMO-INV-51',{...common,amount:5000000,peer:'Atlas · DEMO',due:day(-3)},-18)
  await post(finance,'receipt','DEMO-WIRE-35',{account,amount:3500000,target:invoice},-12)
  const order=(ref,amount,n,due)=>post(finance,'topup',ref,{...common,peer:'North · Media',account,bps:1000,due:day(due),amount},n)
  const target=await order('DEMO-AD-11',1100000,-9,-8)
  await post(employee,'approve',undefined,{target},-9)
  await post(finance,'paid','DEMO-BANK-11',{target},-8)
  await post(finance,'credit','DEMO-CREDIT-10',{target},-7)
  await post(finance,'spend','DEMO-META-40',{target,amount:400000},-6)
  await post(finance,'results','DEMO-FTD-20',{...common,qty:20},-6)
  await post(finance,'payroll','DEMO-SALARY',{node:desk,peer:'Mika · DEMO',amount:390000,bonus:60000,due:day(6)},-1)
  await post(finance,'invoice','DEMO-INV-52',{...common,amount:2000000,peer:'Nova · DEMO',due:day(10)})
  const planned=await order('DEMO-AD-132',13200000,0,8)
  await post(employee,'approve',undefined,{target:planned})
  await order('DEMO-AD-03',330000,0,14)
  await post(finance,'import',undefined,{account,rows:[
    {bankId:'DEMO-STM-01',day:day(-12),ref:'DEMO-WIRE-35',delta:3500000},
    {bankId:'DEMO-STM-02',day:day(-8),ref:'DEMO-BANK-11',delta:-1100000}]})
}
