import type {Parts,XYZ} from '../kit'

// Original workbench models. The raised faces tilt towards the camera, so the
// front, walk-around and bird's-eye views retain a recognisable silhouette.
const midnight='#1e2558',ink='#101737',porcelain='#f2f4ff',steel='#728cd6',brass='#ffc86c'
const tau=2*Math.PI
const face:XYZ=[Math.PI/2,0,0]
const palette=['#ff9b72','#94c6ff','#80efcf','#ffb8ed','#ffdf85','#af9cff','#8de7ff']
export function tint(id:string){
  const accents:Record<string,string>={
    overview:'#ffc16a',plan:'#8be6bf',calendar:'#fe91a5','core-inbox':'#8cbcff','core-updates':'#c7a6ff',
    chat:'#79e4fa',mail:'#ffb67c',aio:'#d7f573',adspower:'#ffa668',cash:'#7ee6d4',wallets:'#ffc171',
    agentHub:'#aa99ff',accessMap:'#64f0d7',erp:'#78c3ff',processStudio:'#ffbd67',
    leads:'#968cff',docs:'#83baff',profile:'#80e4db','core-onboarding':'#ffb885'
  }
  return accents[id]||palette[Array.from(id).reduce((a,c)=>a+c.charCodeAt(0),0)%palette.length]!
}
function calendar(p:Parts,c:string){
  p.soft([0,0,0],[1,.883,.26],c)
  p.soft([0,-.076,.125],[.969,.632,.124],porcelain)
  p.soft([0,.297,.151],[.975,.185,.054],c)
  for(const x of [-.271,.271]){
    p.disk([x,.32,.182],.075,.026,ink,'metal',face)
    p.ring([x,.409,.04],.164,.036,brass,'metal',[0,Math.PI/2,0])
  }
  for(let i=0;i<8;i++){
    const x=(i%4-1.5)*.212,y=.025-Math.floor(i/4)*.223
    if(i===2)p.disk([x,y,.203],.094,.04,c,'matte',face)
    else p.soft([x,y,.195],[.117,.102,.03],i===7?c:steel)
  }
}
function check(p:Parts,x:number,y:number,z:number,size:number,c:string){
  const q=p.at([x,y,z],0,size)
  q.rod([-.29,.06,0],[-.103,-.126,0],.065,c,'lamp')
  q.rod([-.11,-.121,0],[.269,.263,0],.064,c,'lamp')
}
function checklist(p:Parts,c:string,audit:boolean){
  p.soft([0,0,0],[.82,1.065,.16],c)
  p.soft([0,-.016,.082],[.709,.889,.076],porcelain)
  p.soft([0,.485,.127],[.364,.165,.079],brass,'metal')
  p.disk([0,.58,.132],.078,.058,brass,'metal',face)
  for(let i=0;i<3;i++){
    const y=.237-i*.254
    p.soft([-.183,y,.131],[.162,.162,.055],i===2?steel:midnight)
    if(i!==2)check(p,-.183,y-.011,.171,.221,c)
    p.box([.118,y,.134],[.289,.037,.036],midnight)
    p.box([.069,y-.061,.14],[.189,.028,.026],steel)
  }
  if(audit){
    p.disk([.194,-.139,.202],.249,.055,c,'glass',face)
    p.ring([.194,-.139,.202],.26,.051,c,'lamp',[0,0,0])
    p.rod([.383,-.31,.182],[.594,-.528,.21],.081,midnight,'metal')
  }
}
function envelope(p:Parts,c:string){
  p.soft([0,-.093,-.064],[1.079,.717,.184],c)
  p.soft([0,.171,.043],[.822,.673,.102],porcelain)
  for(let i=0;i<3;i++)p.box([-.054,.384-i*.104,.097],[i===2?.313:.532,.043,.027],i===0?midnight:steel)
  p.soft([0,-.238,.155],[1.072,.445,.152],c)
  for(const s of [-1,1]){
    p.rod([s*.501,.177,.169],[0,-.189,.232],.047,c)
    p.rod([s*.498,-.41,.238],[s*.128,-.143,.238],.023,porcelain,'lamp')
  }
  p.disk([0,-.174,.245],.103,.04,brass,'metal',face)
}
function speech(p:Parts,c:string){
  for(const i of [1,-1]){
    const q=p.at([i*.18,-i*.205,-i*.167],-i*.125)
    q.part('puff',[0,0,0],[.887,.563,.26],i>0?porcelain:c)
    q.soft([.198*i,-.229,0],[.215,.201,.18],i>0?porcelain:c,'matte',[0,0,.49])
    for(const x of [-.199,0,.199])q.ball([x,.013,.13],[.067,.067,.041],i>0?steel:ink)
  }
}
function sunrise(p:Parts,c:string){
  p.disk([0,.025,0],.357,.173,c,'matte',face)
  p.disk([0,.025,.089],.312,.067,'#ffec92','lamp',face)
  p.light([0,.031,.127],1.61,1.61,c,'shine',[0,0,0])
  for(let i=0;i<10;i++){
    const a=tau*i/10
    p.soft([Math.sin(a)*.491,Math.cos(a)*.491+.025,0],[.072,.167,.085],c,'lamp',[0,0,-a])
  }
  p.ball([-.1,-.28,.235],[.475,.147,.165],porcelain)
  p.ball([.01,-.201,.217],[.187,.183,.182],porcelain)
  p.ball([-.214,-.262,.217],[.164,.143,.175],porcelain)
}
function chart(p:Parts,c:string){
  p.soft([0,-.396,0],[1.107,.11,.5],midnight,'metal')
  for(let i=0;i<4;i++){
    const h=[.37,.596,.458,.808][i]!,x=(i-1.5)*.246
    p.soft([x,-.341+h/2,.016],[.19,h,.323],[steel,porcelain,steel,c][i]!)
    p.box([x,-.336+h,0],[.166,.021,.28],c,'lamp')
    p.dot([x,.821*h-.144,.21],.055,c,'lamp')
    if(i>0)p.rod([x-.246,.821*[.37,.596,.458][i-1]!-.144,.21],[x,.821*h-.144,.21],.021,c,'lamp')
  }
}
function monument(p:Parts,c:string,style:'star'|'gem'|'planet'|'profile'){
  if(style==='planet'||style==='profile'){
    p.ball([0,.06,0],[.409,.406,.406],midnight,'metal')
    p.ring([0,.06,0],.495,.026,c,'lamp',[1.48,.29,.26])
    if(style==='planet'){
      for(let j=0;j<3;j++)p.ring([0,.061,0],.408,.022,c,'lamp',[0,tau*j/6,0])
      for(const y of [-.15,.276])p.ring([0,y,0],.35,.018,c,'lamp')
      p.dot([.449,.246,.117],.086,brass)
    }else{
      p.part('puff',[0,.101,.265],[.617,.358,.294],c)
      p.part('puff',[0,.095,.345],[.505,.294,.209],ink)
      for(const x of [-.115,.115])p.ball([x,.103,.444],[.04,.073,.029],c,'lamp')
      p.disk([0,-.341,0],.243,.076,steel,'metal')
      p.disk([0,-.406,0],.359,.083,c)
      p.rod([0,.371,0],[0,.581,0],.028,brass,'metal')
      p.dot([0,.579,0],.078,c,'lamp')
    }
    return
  }
  if(style==='star'){
    for(let i=0;i<5;i++){
      const a=i/5*tau
      p.part('cone',[.237*Math.sin(a),.237*Math.cos(a),0],[.228,.63,.17],brass,'matte',[0,0,-a])
    }
    p.part('faceted',[0,0,.174],[.206,.206,.093],c,'metal')
  }else{
    p.part('seed',[0,.021,0],[.391,.55,.405],c,'metal',[.263,.474,.38])
    p.part('seed',[0,.021,0],[.43,.596,.45],c,'glass',[.263,.474,.38])
    p.ring([0,0,0],.525,.022,porcelain,'lamp',[1.09,.635,.172])
    p.dot([-.452,-.155,.145],.063,c,'lamp')
  }
}
function rocket(p:Parts,c:string){
  const body:XYZ=[0,0,-.29]
  p.ball([0,.064,0],[.27,.546,.262],porcelain,'matte',body)
  p.part('cone',[.132,.515,0],[.187,.265,.182],c,'matte',body)
  p.disk([0,.153,.213],.163,.086,steel,'metal',face)
  p.disk([0,.153,.265],.118,.07,midnight,'metal',face)
  p.ring([0,.153,.296],.106,.013,c,'lamp',[0,0,0])
  for(const i of [-1,1])p.soft([-.091+i*.221,-.241-i*.063,-.034],[.15,.35,.26],c,'matte',[0,0,-.29+.414*i])
  p.disk([-.114,-.34,0],.174,.145,midnight,'metal',body)
  p.ball([-.166,-.509,0],[.1,.171,.094],c,'lamp',body)
  p.light([-.166,-.532,.142],.611,.611,c,'shine',[0,0,0])
}
function book(p:Parts,c:string,folder=false){
  if(folder){
    p.soft([0,-.1,-.157],[1.09,.694,.165],c)
    p.soft([-.28,.256,-.164],[.501,.211,.12],c)
    for(let i=0;i<2;i++)p.soft([0,.037-i*.065,-.033+i*.126],[.97,.659,.116],porcelain,'matte',[.124+i*.12,.01*i,.09-.15*i])
    p.soft([0,-.113,.223],[1.078,.599,.145],c,'matte',[.216,0,0])
    p.box([.224,.013,.348],[.36,.091,.022],porcelain,'lamp')
  }else{
    for(const i of [-1,1]){
      const q=p.at([.256*i,0,.046],-.357*i)
      q.soft([0,0,0],[.599,.881,.143],c)
      q.soft([0,.012,.087],[.514,.796,.113],porcelain)
      for(let j=0;j<5;j++)q.box([0,.23-j*.116,.145],[j===4?.198:.332,.034,.031],i===1&&j===0?c:steel)
    }
    p.rod([0,-.43,.1],[0,.43,.09],.037,brass)
  }
}
function money(p:Parts,c:string,id:string){
  if(id==='core-budget'||id==='finance'||id==='cash'||id==='spend'){
    for(let i=0;i<3;i++)for(let j=0;j<=2+i;j++){
      const x=(i-1)*.331
      p.disk([x,-.409+.149*j,i===1?.146:-.127],.204,.142,brass,'metal')
      p.ring([x,-.398+.149*j,i===1?.146:-.127],.201,.015,'#ffe297','lamp')
    }
    p.disk([-.126,.193,.275],.267,.1,c,'metal',face)
    p.ring([-.126,.193,.332],.221,.019,porcelain,'lamp',[0,0,0])
    p.part('faceted',[-.126,.193,.357],[.12,.131,.042],porcelain)
  }else{
    p.soft([.07,.037,-.158],[1.013,.655,.105],c,'matte',[0,-.12,.196])
    p.soft([-.067,-.072,.11],[1.072,.684,.137],midnight,'metal',[0,.119,0])
    p.soft([-.346,.035,.149],[.232,.177,.117],brass)
    for(let i=0;i<4;i++)p.box([-.435+i*.218,-.228,.139+i*.025],[.146,.041,.067],c,'lamp')
    p.dot([.178,.054,.23],.078,porcelain,'lamp')
    p.dot([.278,.054,.261],.078,c,'lamp')
  }
}
function bell(p:Parts,c:string){
  p.ring([0,.399,0],.132,.039,midnight,'metal',[0,0,0])
  p.ball([0,0,0],[.344,.421,.343],c)
  p.part('cup',[0,-.175,0],[.422,.237,.422],c,'matte',[Math.PI,0,0])
  p.disk([0,-.281,0],.453,.079,brass,'metal')
  p.dot([0,-.337,0],.112,midnight,'metal')
  p.dot([.323,.309,.135],.132,'#fa8d84','lamp')
}
function lock(p:Parts,c:string){
  p.ring([0,.182,0],.317,.086,steel,'metal',[0,0,0])
  p.soft([0,-.136,.068],[.844,.681,.438],c)
  p.disk([0,-.093,.285],.106,.058,midnight,'metal',face)
  p.soft([0,-.188,.286],[.084,.198,.069],midnight)
}
function people(p:Parts,c:string,one:boolean){
  for(const i of one?[0]:[-1,1,0]){
    const q=p.at([i*.364,0,i===0?.146:-.165],-.274*i,one?1.26:i?.685:.939)
    q.ball([0,.239,0],[.211,.233,.206],i?steel:c)
    q.part('puff',[0,-.17,0],[.576,.425,.413],i?steel:c)
    q.box([0,-.163,.207],[.182,.06,.021],porcelain,'lamp')
  }
}
function handset(p:Parts,c:string,id:string){
  p.part('puff',[0,0,0],[.666,1.088,.19],steel)
  p.soft([0,0,.066],[.548,.951,.136],midnight)
  for(let i=0;i<8;i++)p.soft([((i%3)-1)*.13,.047-.128*Math.floor(i/3),.153],[.075,.068,.011],i===7?c:porcelain)
  p.soft([0,.399,.139],[.204,.043,.036],ink)
  if(id!=='numbers')for(let j=0;j<4;j++)p.box([-.131+j*.09,.235,.141],[.032,.073+j%2*.061,.031],c,'lamp')
}
function bullseye(p:Parts,c:string){
  p.disk([0,0,-.044],.498,.159,porcelain,'matte',face)
  for(const r of [.427,.252,.073])p.ring([0,0,.052],r,.046,c,'lamp',[0,0,0])
  p.rod([0,0,.061],[.452,.49,.468],.036,midnight,'metal')
  p.part('seed',[.465,.487,.47],[.142,.158,.121],brass)
}
function traffic(p:Parts,c:string,id:string){
  if(id==='aio'){
    // A trajectory with distinct entry, conversion and destination marks.
    p.disk([0,0,-.074],.495,.19,midnight,'metal',face)
    p.disk([0,0,.026],.425,.029,ink,'matte',face)
    p.ring([0,0,.042],.45,.024,c,'lamp',[0,0,0])
    for(const rad of [.14,.27,.39])p.ring([0,0,.059],rad,.006,steel,'lamp',[0,0,0])
    for(let i=0;i<8;i++){
      const a=i/8*tau
      p.dot([.353*Math.cos(a),.353*Math.sin(a),.078],.014,porcelain,'lamp')
    }
    const marks:XYZ[]=[[-.293,-.146,.09],[-.125,.132,.093],[.122,.015,.096],[.283,.257,.11]]
    for(const [i,m] of marks.entries()){
      if(i)p.rod(marks[i-1]!,m,.024,c,'lamp')
      p.dot(m,i===3?.082:.045,i===3?porcelain:c,'lamp')
    }
  }else{
    for(let i=0;i<3;i++){
      const q=p.at([0,-.303+i*.315,0],.655)
      q.soft([0,0,0],[.767,.185,.767],i===2?c:i===1?porcelain:midnight)
      q.soft([0,-.093,0],[.664,.04,.664],i===2?brass:c,'lamp')
      for(const x of [-.196,-.089])q.dot([x,.013,.388],.025,i===1?steel:porcelain,'lamp')
    }
  }
}
function settings(p:Parts,c:string,id:string){
  if(id==='tools'||id==='control'||id==='core-node-work'){
    p.ring([0,0,0],.324,.11,c,'metal',[0,0,0])
    for(let i=0;i<8;i++){
      const a=tau*i/8
      p.soft([.432*Math.sin(a),.432*Math.cos(a),0],[.205,.211,.153],c,'matte',[0,0,-a])
    }
    p.part('faceted',[0,0,0],[.19,.202,.171],brass,'metal')
  }else{
    const hubs:XYZ[]=[[-.348,.197,-.178],[.332,.229,-.077],[.024,-.193,.229]]
    for(const [i,pt] of hubs.entries()){
      p.part('soft',pt,[.496,.489,.487],i===2?c:i?steel:porcelain,'matte',[0,.622,0])
      p.rod(pt,hubs[(i+1)%3]!, .063,midnight,'metal')
    }
  }
}

// Hardware for the less common desks. Each lens uses the same object on
// the application pier and while working inside the app.
function pass(p:Parts,c:string){
  const q=p.at([-.11,.07,-.03],-.21,.95)
  q.soft([0,0,0],[.838,.896,.204],midnight,'metal')
  q.soft([0,0,.108],[.737,.81,.066],porcelain)
  q.soft([0,.388,.166],[.357,.118,.077],c)
  q.ball([0,.152,.162],[.133,.135,.038],steel)
  q.ball([0,-.074,.167],[.195,.092,.03],steel)
  for(const x of [-.208,-.111,-.02,.054,.108,.174,.23])q.box([x,-.282,.166],[x<0?.042:.024,.103,.041],ink)
  p.ring([.17,-.084,.352],.134,.05,brass,'metal',[0,0,0])
  p.rod([.266,-.171,.352],[.564,-.451,.352],.056,brass,'metal')
  for(const x of [.397,.497])p.rod([x,.088-x,.352],[x+.07,.175-x,.352],.042,brass,'metal')
}
function exchange(p:Parts,c:string){
  p.soft([0,.023,0],[1.125,.84,.121],midnight,'metal')
  p.box([0,.024,.077],[.981,.701,.031],ink)
  for(let i=0;i<5;i++){
    const x=(i-2)*.173,b=[-.161,.009,-.092,.031,.159][i]!,a=i===1||i===3?'#ff8b89':c
    p.rod([x,b-.158,.105],[x,b+.146,.105],.014,a,'lamp')
    p.soft([x,b,.123],[.097,.164,.062],a,'lamp')
  }
  p.soft([0,-.431,.032],[.722,.096,.392],steel,'metal')
  p.box([0,-.395,.217],[.43,.017,.041],c,'lamp')
}
function scroll(p:Parts,c:string){
  p.soft([0,0,-.045],[.78,.924,.111],porcelain)
  p.box([-.056,.276,.028],[.463,.07,.041],ink)
  for(let i=0;i<4;i++)p.box([i===3?-.132:-.015,.15-.111*i,.022],[i===3?.27:.539,.032,.022],steel)
  p.soft([0,-.428,.03],[.84,.151,.152],c)
  for(const sign of [-1,1])p.soft([.22+sign*.046,-.359,.12],[.074,.235,.026],c,'matte',[0,0,.284*sign])
  p.disk([.22,-.245,.164],.146,.053,brass,'metal',face)
  p.disk([.22,-.245,.195],.101,.031,c,'matte',face)
  p.rod([.169,-.243,.222],[.211,-.284,.221],.015,porcelain,'lamp')
  p.rod([.211,-.284,.222],[.271,-.206,.221],.015,porcelain,'lamp')
}
function aperture(p:Parts,c:string){
  p.soft([0,0,0],[1.016,.826,.24],midnight,'metal')
  p.soft([0,.403,-.07],[.48,.21,.205],c)
  for(const [i,r] of [.351,.306,.261,.18,.117].entries())
    p.disk([0,0,.134+.041*i],r,.066,[steel,ink,c,midnight,'#788bfd'][i]!,i===2?'lamp':'metal',face)
  p.dot([-.044,.036,.34],.047,'#fff','lamp')
  p.dot([.375,.261,.126],.038,brass,'lamp')
}
function split(p:Parts,c:string){
  for(let i=-1;i<=1;i++){
    p.rod([0,.137,0],[i*.381,-.195,0],.042,steel,'metal')
    p.soft([i*.381,-.306,0],[.321,.231,.254],i===0?c:porcelain)
    p.dot([i*.381,-.309,.14],.052,midnight)
  }
  p.part('puff',[0,.264,0],[.554,.401,.413],c)
  p.dot([0,.274,.197],.087,porcelain,'lamp')
}

// Small silhouettes also work on the 3D shelf. The beads on these
// ornaments are decorative, never counters for staff, tasks or balances.
function fleet(p:Parts,c:string){
  p.disk([0,-.394,-.025],.42,.09,midnight,'metal')
  p.ring([0,-.338,-.025],.36,.018,c,'lamp')
  p.rod([0,.27,0],[.072,.452,0],.024,steel,'metal')
  p.dot([.072,.46,0],.058,brass,'lamp')
  p.part('ceramic',[0,.11,0],[.761,.472,.52],porcelain)
  p.part('ceramic',[0,.092,.116],[.635,.366,.39],ink,'metal')
  p.ball([0,-.215,-.04],[.237,.119,.182],c)
  for(const sign of [-1,1]){
    p.ball([.384*sign,.093,-.012],[.074,.133,.16],c,'metal')
    p.ball([sign*.11,.107,.301],[.036,.068,.025],'#87fbff','lamp')
    p.ball([.282*sign,-.195,.044],[.049,.101,.078],porcelain,'matte',[0,0,.61*sign])
  }
  p.ring([0,-.054,-.032],.565,.014,c,'lamp',[.36,0,-.42])
  p.dot([-.468,.195,.122],.047,c,'lamp')
}
function directoryKey(p:Parts,c:string){
  const center:XYZ=[-.12,.093,0]
  for(const sign of [-1,1]){
    const node:XYZ=[.279,sign*.275,0]
    p.rod(center,node,.045,steel,'metal')
    p.disk(node,.162,.13,midnight,'metal',face)
    p.disk([node[0],node[1],.083],.132,.062,porcelain,'matte',face)
    p.dot([node[0],node[1]+.045,.111],.043,c)
    p.ball([node[0],node[1]-.053,.116],[.079,.042,.032],c)
  }
  p.ring([-.263,.184,.128],.198,.066,c,'metal')
  p.rod([-.272,.009,.128],[-.272,-.451,.128],.067,c,'metal')
  p.soft([-.214,-.421,.128],[.226,.095,.13],brass,'metal')
  p.soft([-.222,-.265,.128],[.18,.088,.131],c,'metal')
  p.dot([-.263,.184,.114],.053,porcelain,'lamp')
}
function processBoard(p:Parts,c:string){
  p.soft([0,0,-.036],[1.046,.874,.172],midnight,'metal')
  p.soft([0,.365,.044],[1.012,.108,.056],c)
  for(let i=0;i<3;i++)p.dot([-.402+i*.082,.365,.082],.028,i===1?ink:porcelain)
  const left:XYZ=[-.301,0,.101],high:XYZ=[.228,.161,.101],low:XYZ=[.228,-.212,.101]
  for(const tip of [high,low]){
    p.rod([-.068,0,.101],[-.068,tip[1],.101],.018,c,'lamp')
    p.rod([-.068,tip[1],.101],tip,.018,c,'lamp')
    p.soft(tip,[.301,.21,.124],tip===high?porcelain:'#7eeac9')
    p.soft([.22,tip[1],.178],[.15,.048,.04],steel)
  }
  p.rod(left,[-.068,0,.101],.019,c,'lamp')
  p.soft(left,[.219,.219,.144],c,'metal',[0,0,Math.PI/4])
  p.dot([-.301,0,.174],.039,porcelain,'lamp')
}
function ledgerStack(p:Parts,c:string){
  for(let i=0;i<3;i++){
    const q=p.at([0,-.32+.25*i,0],.16-i*.16)
    q.soft([0,0,0],[.888,.2,.619],i===2?c:midnight,'metal')
    q.soft([0,0,.032],[.819,.115,.611],porcelain)
    q.soft([-.405,0,0],[.084,.2,.611],i===0?c:steel)
    q.soft([.178,-.014,.348],[.144,.107,.026],brass)
  }
  for(let i=0;i<3;i++){
    const h=.116+.069*i
    p.soft([-.193+i*.181,.273+h/2,0],[.121,h,.153],i===1?porcelain:c,'metal')
    p.soft([-.193+i*.181,.278+h,0],[.119,.022,.15],i===1?brass:porcelain,'lamp')
  }
}
export function miniature(p:Parts,id:string,c:string){
  switch(id){
    case 'accessMap':return directoryKey(p,c)
    case 'agentHub':return fleet(p,c)
    case 'processStudio':return processBoard(p,c)
    case 'erp':return ledgerStack(p,c)
    case 'access':case 'accounts':case 'rights':return pass(p,c)
    case 'trading':return exchange(p,c)
    case 'shift':case 'consultations':case 'signed':return scroll(p,c)
    case 'library':case 'creative':return aperture(p,c)
    case 'zapier':case 'allocation':case 'intake':return split(p,c)
    case 'visitors':return speech(p,c)
    case 'partnerTracker':return chart(p,c)
    case 'overview':return sunrise(p,c)
    case 'calendar':return calendar(p,c)
    case 'plan':case 'adTasks':case 'core-planning':case 'assignments':case 'salesPlan':return checklist(p,c,false)
    case 'shiftReview':case 'review':case 'core-audit':return checklist(p,c,true)
    case 'inbox':case 'mail':case 'core-inbox':case 'core-handoffs':case 'core-client-handoffs':return envelope(p,c)
    case 'core-updates':return bell(p,c)
    case 'chat':case 'channels':case 'service':return speech(p,c)
    case 'performance':case 'insights':case 'core-growth':return chart(p,c)
    case 'traffic':case 'integrations':case 'sources':case 'salesSources':return monument(p,c,'planet')
    case 'locker':return lock(p,c)
    case 'assistant':case 'profile':return monument(p,c,'profile')
    case 'quality':case 'core-onboarding':return monument(p,c,'star')
    case 'campaigns':case 'core-publishing':case 'development':return rocket(p,c)
    case 'core-goals':case 'jobs':case 'adLeads':return bullseye(p,c)
    case 'numbers':case 'core-telephony':case 'calls':case 'callbacks':return handset(p,c,id)
    case 'docs':case 'core-materials':return book(p,c)
    case 'core-community':case 'team':case 'staff':case 'partners':case 'teams':case 'directory':return people(p,c,false)
    case 'crm':case 'leads':case 'deskLeads':return people(p,c,true)
    case 'resources':case 'studio':case 'projects':case 'desks':return book(p,c,true)
    case 'core-budget':case 'cash':case 'flexcard':case 'spend':case 'core-finance':case 'wallets':case 'finance':return money(p,c,id)
    case 'aio':case 'adspower':return traffic(p,c,id)
    case 'tools':case 'control':case 'core-node-work':case 'suite':return settings(p,c,id)
    default:return monument(p,c,'gem')
  }
}
