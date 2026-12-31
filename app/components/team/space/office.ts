import * as T from 'three'
import {type Parts,type XYZ,pi,random,delta} from './kit'
import {type Assembly,type Mount,type Shape,colours,offices} from './layout'
import {pilot} from './pilot'

const ivory='#f4efff',mist='#c4cfee',metal='#59648d',ink='#263459',rasp='#935b9e',oak='#ffce9e',soil='#4f3b5b'
export function plant(b:Parts,size=1,hue=0){
  const p=b.at([0,0,0],0,size),green=hue%2?['#79c0a3','#33a5aa','#367287']:['#52ceb1','#8fcf81','#33848b']
  p.shade(0,0,1.5,1.175)
  p.part('cup',[0,.262,0],[.319,.51,.319],hue===2?oak:ivory)
  p.disk([0,.503,0],.291,.067,soil)
  p.disk([0,.458,0],.331,.054,hue===2?'#e57a63':mist)
  for(let i=0;i<9;i++){
    const a=i*2.45,slant=.22+.17*(i%4),y=1.07-(i%4)*.118,r=.075+.035*(i%4)
    const x=Math.cos(a),z=Math.sin(a)
    p.rod([0,.48,0],[x*r,y,z*r],.018,green[2])
    p.part('leaf',[x*r*1.59,y+.17,z*r*1.59],[.145,.36,.099],green[i%3],'matte',[slant,pi/2-a,0])
  }
}
export function volumes(p:Parts,n=5){
  const col=[rasp,oak,metal,'#ea9989','#39abaa',mist]
  for(let i=0;i<n;i++){
    const h=.285+(i%3)*.054,x=.112*i
    const volume=i===2?p.moving(0):p
    volume.soft([x,h*.5,0],[.105,h,.24],col[i%col.length])
    volume.box([x,h*.65,.122],[.08,.018,.007],ivory)
  }
}
function mug(p:Parts,c:string){
  p.disk([0,.13,0],.103,.235,c);p.disk([0,.248,0],.082,.008,soil)
  p.ring([.109,.139,0],.063,.019,c,'matte',[0,0,0])
}
function chair(p:Parts,colour=mist){
  p.shade(0,0,1.84,1.55)
  const s=p.at([0,0,0],.25)
  for(let i=0;i<5;i++){
    const arm=s.at([0,0,0],i*pi*.4)
    arm.soft([.164,.116,0],[.415,.074,.067],metal,'metal',[0,0,-.16])
    arm.dot([.34,.061,0],.064,ink)
  }
  s.post([0,.34,0],.07,.471,metal,'metal')
  s.soft([0,.56,.035],[.76,.176,.724],colour)
  s.soft([0,.468,.035],[.623,.081,.593],metal)
  s.part('puff',[0,.916,-.284],[.766,.739,.197],colour,'matte',[-.12,0,0])
  s.soft([0,.79,-.387],[.122,.731,.065],metal,'metal',[-.12,0,0])
  for(const f of [-1,1]){
    s.post([f*.378,.666,0],.036,.292,metal)
    s.soft([f*.378,.812,0],[.098,.063,.451],metal)
  }
}
function desk(p:Parts,width:number,depth:number,colour=ivory){
  p.shade(0,0,width*1.5,2.21*depth)
  for(const d of [-1,1])for(const f of [-1,1]){
    const x=(width/2-.208)*d,z=(depth/2-.16)*f
    p.rod([x,.81,z],[x*1.04,.04,z*1.17],.06,metal)
    p.post([x*1.04,.061,z*1.17],.059,.069,ink)
  }
  p.soft([0,.805,0],[width-.11,.136,depth-.118],metal)
  p.soft([0,.902,0],[width,.166,depth],colour)
}
function screen(p:Parts,variant:number,colour:string){
  p.soft([0,.052,0],[.442,.077,.325],metal,'metal')
  p.post([0,.21,-.047],.058,.402,metal)
  p.soft([0,.559,0],[1.409,.84,.134],ink,'metal')
  p.soft([0,.557,.067],[1.303,.723,.011],'#26325e','lamp')
  p.box([-.565,.547,.074],[.088,.63,.008],'#475897','lamp')
  for(let i=0;i<3;i++)p.dot([-.564,.789-i*.107,.084],.026,i===0?colour:mist,'lamp')
  p.box([-.25,.819,.078],[.377,.046,.014],ivory,'lamp')
  if(variant===1){
    let last:XYZ=[-.431,.347,.089]
    for(let i=0;i<9;i++){
      const v=.115+(.3*Math.sin(i*.8)+i*.071)*.44
      p.moving(i).box([-.375+i*.106,.264+v*.39,.08],[.071,v*.78,.014],'#52609c','lamp')
      const next:XYZ=[-.364+i*.109,v+.285,.098]
      p.rod(last,next,.017,colour,'lamp');last=next
    }
  }else if(variant===2){
    for(let i=0;i<4;i++){
      p.dot([-.394,.693-i*.116,.091],.039,i===0?'#ffbf82':colour,'lamp')
      p.box([-.142,.699-i*.116,.078],[.24+(i%2)*.09,.037,.018],mist,'lamp')
      p.moving(i).box([.32,.699-i*.116,.078],[.23,.058,.018],i===2?'#fba8aa':'#7dadd7','lamp')
    }
  }else{
    p.disk([.292,.538,.085],.206,.011,colour,'lamp',[pi/2,0,0])
    p.disk([.292,.538,.099],.113,.023,'#26355f','lamp',[pi/2,0,0])
    for(let i=0;i<4;i++)p.box([-.22,.364+i*.088,.085],[.23+i*.051,.041,.019],i===2?colour:'#788dca','lamp')
  }
}
export function lamp(p:Parts){
  const warm='#ffd388'
  p.disk([0,.056,0],.167,.098,metal)
  p.rod([0,.083,0],[-.14,.659,0],.032,metal,'metal');p.rod([-.14,.659,0],[.154,.876,0],.033,metal,'metal')
  p.dot([-.14,.659,0],.065,oak)
  p.part('cup',[.19,.78,0],[.191,.209,.191],oak,'matte',[pi,0,.285])
  p.ball([.224,.697,0],[.143,.086,.13],warm,'lamp')
  p.light([.316,.012,0],1.31,.9,'#ffb85d')
  p.light([.225,.702,.035],.79,.81,'#ffc65a','shine',[0,0,0])
}
function keyboard(p:Parts){
  p.soft([0,.033,0],[.778,.039,.279],ink)
  for(let j=0;j<3;j++)p.box([0,.058,-.085+j*.078],[.7,.009,.044],mist)
  p.ball([.551,.041,.026],[.059,.037,.106],ivory)
}
export function workbench(p:Parts,kind:Shape,colour:string){
  const panels=kind!=='focus'
  const t=p.at([0,0,panels?-.19:-.14],panels?-.085:-.194)
  desk(t,panels?3.4:3.21,1.31,panels?ivory:oak)
  const top=t.at([0,.985,0])
  if(panels){
    const sales=kind==='sales'
    top.socket([-.59,.52,-.052])
    screen(top.at([-.686,0,-.18],.205,.94),sales?2:1,colour)
    screen(top.at([.652,0,-.185],-.249,.94),sales?0:2,sales?'#ffbc86':'#94e5ff')
    mug(top.at([1.223,0,.31]),'#7786dc')
    if(sales){
      const headset=top.at([-1.318,0,.29],.145)
      headset.ring([0,.306,0],.184,.029,metal,'metal',[0,0,0])
      for(const x of [-.185,.185]){
        headset.ball([x,.236,0],[.065,.114,.095],ink);headset.dot([x,.245,.058],.047,colour,'lamp')
      }
      headset.rod([.22,.199,0],[.129,.089,.14],.019,ink)
    }else plant(top.at([-1.309,0,.338]),.293,1)
  }else{
    top.socket([.12,.66,0])
    screen(top.at([.113,0,-.116],0,1.14),0,colour)
    lamp(top.at([-1.11,0,-.172]))
    mug(top.at([-.77,0,.332]),ivory)
    plant(top.at([1.201,0,-.06]),.374)
    for(let n=0;n<2;n++)top.soft([1.058,.033+.054*n,.344],[.532,.048,.344],n?rasp:ivory,'matte',[0,.17*n,0])
  }
  keyboard(top.at([.055,0,.387]))
  t.soft([1.03,.374,.024],[.707,.746,.937],mist)
  for(let i=0;i<3;i++){
    t.soft([1.03,.165+.233*i,.479],[.673,.194,.057],ivory)
    t.soft([1.03,.174+.233*i,.516],[.225,.035,.038],ink)
  }
  chair(t.at([-.184,0,.959],pi-.376,.934),colour)
}
// A vault and a receipt terminal distinguish requests from analytics even
// at overview scale. Only the live shelf in front represents actual records.
export function treasury(p:Parts,colour:string){
  const vault=p.at([-.896,0,-.469],.094)
  vault.shade(0,0,2.38,1.93)
  for(const sign of [-1,1])vault.soft([.67*sign,.12,0],[.317,.24,1.138],ink)
  vault.soft([0,1.22,0],[2.114,2.188,1.273],metal,'metal')
  vault.soft([0,1.225,.643],[1.946,1.99,.1],mist)
  vault.soft([0,1.224,.697],[1.79,1.78,.11],ink,'metal')
  vault.soft([0,1.24,.759],[1.688,1.65,.122],'#495797')
  const face:XYZ=[pi/2,0,0]
  const wheel=vault.at([-.098,1.263,.84])
  wheel.disk([0,0,0],.592,.093,ink,'metal',face)
  wheel.ring([0,0,.052],.491,.028,colour,'lamp',[0,0,0])
  for(let i=0;i<12;i++){
    const a=pi*i/6
    wheel.box([.422*Math.sin(a),.422*Math.cos(a),.057],[.035,i%3?.065:.123,.036],ivory,'lamp',[0,0,-a])
  }
  wheel.disk([0,0,.119],.25,.126,mist,'metal',face)
  wheel.disk([0,0,.194],.188,.049,'#ffc779','metal',face)
  for(let j=0;j<3;j++){
    const a=j*2*pi/3
    wheel.rod([0,0,.187],[.339*Math.sin(a),.339*Math.cos(a),.188],.037,ivory,'metal')
  }
  for(const d of [-1,1])vault.soft([.833,1.226+d*.503,.816],[.16,.378,.155],mist,'metal')
  vault.box([0,2.34,0],[1.914,.049,.991],colour,'lamp')
  const t=p.at([1.028,0,-.315],-.12)
  desk(t,1.652,1.381)
  const top=t.at([0,.985,0])
  top.socket([-.052,.595,.182])
  top.soft([-.112,.232,-.13],[1.022,.463,.669],metal)
  top.soft([-.112,.442,-.125],[.99,.151,.647],mist)
  top.box([-.112,.525,-.06],[.734,.043,.09],ink)
  const roll=top.at([-.112,.548,-.05])
  roll.box([0,.347,-.084],[.613,.728,.043],ivory,'matte',[-.27,0,0])
  for(let j=0;j<5;j++)roll.box([-.024,.119+j*.116,.005-j*.032],[j%3?.444:.342,.04,.021],j===4?rasp:metal)
  for(let i=0;i<3;i++)top.box([-.425+.145*i,.245,.21],[.081,.065,.028],i?colour:'#7df6e3','lamp')
  mug(top.at([.542,0,.14]),colour)
  lamp(top.at([.51,.036,-.474],-.48,.84))
  chair(t.at([-.162,0,1.071],pi-.733,.783),colour)
}

export function planning(p:Parts,live=false){
  const v=p.at([-.025,0,-.406],.099)
  v.socket([.361,1.7,.18])
  for(const x of [-1.178,1.178]){
    v.post([x,1.137,0],.043,2.253,ink)
    v.soft([x,.078,0],[.163,.134,.708],metal)
  }
  v.soft([0,1.699,0],[3.248,1.776,.149],metal)
  v.soft([0,1.701,.077],[3.117,1.636,.043],ivory)
  const notes=['#ea995c','#f28ea6','#6e85dc','#72b8ea','#45b89b','#ffb67e']
  for(let i=0;i<4;i++){
    const x=-1.079+i*.721
    if(!live)v.soft([x,2.33,.117],[.513,.073,.019],ink)
    if(!live&&i<3)v.box([x+.36,1.674,.104],[.014,1.228,.012],mist)
    for(let j=0;!live&&j<[3,2,3,1][i];j++){
      const w=v.moving(i+j).at([x,2.053-.348*j,.129])
      w.soft([0,0,0],[.519,.267,.043],notes[(2*i+j)%notes.length],'matte',[0,0,Math.sin(i*3+j)*.047])
      w.box([-.041,.038,.026],[.309,.029,.014],ivory)
      w.box([-.083,-.036,.026],[.223,.029,.014],ivory)
    }
  }
  v.soft([0,.867,.114],[2.674,.057,.193],ink)
  volumes(v.at([-.278,.884,.168],0,.376))
  for(const x of [-.72,.676]){
    const s=p.at([x,0,x>0?.9:1.039])
    s.shade(0,0,1.79,1.79)
    s.disk([0,.225,0],.401,.438,x>0?'#e37b72':'#6571a8')
    s.disk([0,.462,0],.435,.114,x>0?'#ffb88e':'#abb6fa')
  }
}
export function meeting(p:Parts){
  const center=p.at([0,0,.123])
  center.shade(0,0,3.85,2.51)
  center.disk([0,.081,0],.55,.081,metal)
  center.part('cup',[0,.472,0],[.273,.784,.273],metal)
  center.part('disk',[0,.902,0],[1.365,.152,.797],ivory)
  center.part('disk',[0,.817,0],[1.269,.069,.71],metal)
  for(const x of [-.649,.649]){
    chair(center.at([x,0,1.02],pi+x*.24,.865),'#829cbd')
    chair(center.at([x,0,-1.02],-x*.34,.865),'#82c7e6')
    mug(center.at([x*1.24,.981,.185*x],0,.792),x>0?'#6876bf':'#ed8b85')
  }
  center.socket([-.16,1.3,-.17])
  const laptop=center.moving(0).at([-.164,.984,-.216],pi+.223,.87)
  laptop.soft([0,.024,.198],[.947,.044,.576],metal)
  laptop.soft([0,.294,-.041],[.944,.552,.049],ink,'matte',[-.18,0,0])
  laptop.soft([0,.302,-.019],[.865,.46,.023],'#8292ed','lamp',[-.18,0,0])
  laptop.dot([0,.29,-.092],.062,'#c7d5ff','lamp')
  center.soft([.286,.997,.266],[.461,.038,.282],mist,'matte',[0,.24,0])
}
export function couch(p:Parts){
  const sofa=p.at([-.387,0,-.704])
  sofa.shade(0,0,4.46,2.138)
  for(const x of [-1.082,1.082])for(const z of [-.291,.291])sofa.post([x,.135,z],.096,.259,ink)
  sofa.soft([0,.383,0],[2.679,.449,1.05],'#6552be')
  sofa.soft([0,.816,-.335],[2.677,1.047,.467],'#8979ee','matte',[-.104,0,0])
  for(const side of [-1,1]){
    sofa.part('puff',[side*.534,.595,.092],[1.084,.326,.833],'#a59bf9')
    sofa.soft([side*1.208,.645,0],[.323,.72,1.113],'#9583ed')
    sofa.part('puff',[side*.76,.942,-.083],[.591,.599,.194],side<0?'#ffc983':'#7de6d3','matte',[-.204,0,side*.211])
  }
  const table=p.at([-.346,0,.731])
  table.shade(0,0,2.548,1.497)
  for(const x of [-.517,.517])table.post([x,.244,0],.073,.478,metal)
  table.part('disk',[0,.497,0],[.975,.092,.526],oak)
  table.socket([-.196,.62,.062])
  table.moving(0).soft([-.196,.575,.062],[.481,.052,.493],ivory,'matte',[0,.168,0])
  mug(table.at([.42,.544,-.067],0,.74),mist)
  const stool=p.at([1.316,0,.451])
  stool.shade(0,0,1.694,1.594)
  stool.part('puff',[0,.304,0],[.739,.582,.846],'#eebf86')
  stool.part('puff',[.249,.537,0],[.353,.817,.876],'#ffcf89')
  plant(p.at([1.327,0,-.954]),.861,1)
}
export function shelf(p:Parts){
  const b=p.at([.114,0,-.686],.02)
  b.socket([-.13,1.44,.326])
  b.shade(0,0,3.875,1.568)
  b.soft([0,.894,-.247],[3.125,1.787,.134],metal)
  for(const x of [-1.504,-.495,.499,1.504])b.soft([x,.918,0],[.099,1.835,.615],ivory)
  for(let i=0;i<4;i++)b.soft([0,.084+.584*i,0],[3.124,.09,.65],oak)
  for(const x of [-1.374,-.383,.63]){
    volumes(b.at([x,.717,.138],0,1.131),6)
    if(x<0)volumes(b.at([x,1.294,.115],.051,1.121),4)
    else plant(b.at([.962,1.294,.055]),.309,2)
    b.soft([x+.34,.355,.065],[.813,.369,.503],mist)
    b.soft([x+.34,.372,.329],[.246,.077,.026],metal)
  }
  plant(b.at([-.946,1.88,0]),.403)
  const table=p.at([-.362,0,.876])
  desk(table,2.38,.94,oak)
  volumes(table.at([-.848,.987,-.052],.062,.97))
  table.soft([.327,.995,.028],[.731,.033,.542],ivory)
  lamp(table.at([.813,.979,-.186],pi,.657))
  plant(p.at([1.429,0,.873]),.953,0)
}

function wall(p:Parts){
  // A cutaway office can be seen from either side. Two scenery panels
  // disappear when they would stand between the camera and the work.
  p.soft([0,.563,-4.365],[12.822,1.12,.31],'#a7b1de')
  p.box([0,2.136,-4.506],[12.665,2.229,.074],'#485e94','lamp')
  for(let s=0;s<6;s++)p.box([0,1.246+s*.331,-4.458],[12.7,.34,.024],
    ['#d49bd5','#c199e7','#a794d7','#8e91d0','#707fbd','#6376b7'][s],'lamp')
  p.disk([3.074,2.478,-4.416],.416,.018,'#ffdea6','lamp',[pi/2,0,0])
  const rnd=random(17472)
  for(let i=0;i<35;i++){
    const h=.414+rnd()*1.305,w=.243+rnd()*.251,x=-6.176+i*.361,z=-4.38+(i%3)*.021
    p.box([x,.831+h/2,z],[w,h,.049],['#505798','#535191','#343c70'][i%3],'lamp')
    for(let j=1;j<h/.178;j++){
      if(rnd()>.56)p.box([x,.907+j*.168,z+.031],[w*.439,.039,.009],rnd()>.54?'#ffc696':'#afa6e6','lamp')
    }
  }
  for(let i=0;i<7;i++)p.soft([-6.307+i*2.103,2.08,-4.242],[.112,2.269,.149],ink)
  p.box([0,2.066,-4.28],[12.557,2.22,.039],'#88b8ff','glass')
  p.soft([0,1.067,-4.217],[12.719,.13,.283],ivory)
  p.soft([0,3.227,-4.285],[12.766,.168,.374],mist)
  p.box([0,3.114,-4.179],[12.54,.046,.17],'#ffdfa3','lamp')
  p.soft([0,.483,-4.214],[12.564,.798,.185],mist)
  for(const x of [-5.514,-3.443,3.343,5.524])plant(p.at([x,1.138,-4.175]),.335,x>0?1:0)
  p.soft([0,2.025,-4.068],[3.473,2.602,.25],ink)
  p.soft([0,2.117,-3.929],[3.122,1.779,.093],metal)
  p.soft([0,2.121,-3.861],[2.911,1.63,.078],'#1c2651','lamp')
  const wallClock=p.at([-.679,2.126,-3.797])
  wallClock.ring([0,0,0],.541,.027,'#8ca0e5','lamp',[0,0,0])
  wallClock.dot([0,0,0],.07,'#fabb7d','lamp')
  for(let j=0;j<12;j++)wallClock.dot([.454*Math.sin(j*pi/6),.454*Math.cos(j*pi/6),.012],.028,ivory,'lamp')
  for(let i=0;i<3;i++){
    const y=2.530-i*.35
    p.soft([.577,y,-3.813],[1.19,.204,.042],'#364374','lamp')
    p.dot([.107,y,-3.778],.053,i===0?'#a5a3ff':i===1?'#84e9dd':'#ffd59b','lamp')
    p.box([.409+i*.05,y,-3.757],[.376+i*.11,.044,.013],mist,'lamp')
  }
  for(const sign of [-1,1]){
    p.soft([sign*2.08,1.421,-3.47],[.052,2.844,1.534],'#94b7f3','glass')
    p.soft([sign*2.08,2.841,-2.71],[.114,.091,3.162],metal)
    p.box([sign*2.08,1.429,-3.47],[.067,.071,1.54],'#9fd0f2','lamp')
  }
}
function platform(p:Parts){
  p.soft([0,-.57,0],[12.58,.514,8.694],ink,'metal')
  p.soft([0,-.395,0],[12.763,.107,8.881],'#b3bbff','lamp')
  p.soft([0,-.21,0],[12.849,.299,9.021],metal,'metal')
  p.soft([0,-.079,0],[12.884,.149,9.025],mist)
  for(let j=-3;j<=3;j++){
    const z=j*.968
    p.box([0,-.004,z],[12.655,.002,.017],'#8b9ccc')
  }
  for(let i=-5;i<=5;i++)p.box([i*1.025,-.004,0],[.017,.002,8.764],'#899bcb')
  for(let i=0;i<9;i++)p.box([3.93+.158*i,-.205,4.505],[.093,.044,.016],i<4?'#b8f3fb':ink,'lamp')
  for(const x of [-6.302,6.302]){
    p.soft([x,.31,.205],[.259,.718,8.285],mist)
    p.soft([x,.694,.156],[.286,.079,8.359],ivory)
    p.soft([x,.984,.117],[.055,.588,8.289],'#95dce5','glass')
    p.soft([x,1.29,.117],[.078,.078,8.377],metal)
    for(const z of [-3.755,-.014,4.224])p.post([x,.969,z],.055,.675,metal)
    p.soft([x*.971,.115,0],[.045,.065,7.914],'#ffdaa1','lamp')
    plant(p.at([x*.914,0,-.048]),.645,2)
  }
  for(const x of [-2.081,2.081]){
    p.soft([x,.27,2.565],[.32,.59,2.792],ivory)
    p.soft([x,.58,2.574],[.379,.076,2.871],oak)
    for(let n=0;n<4;n++)plant(p.at([x,.609,1.568+.672*n]),.393+(n%2)*.044,n)
    plant(p.at([x,0,-.858]),.676,x>0?2:0)
  }
  p.disk([0,.025,.123],.664,.034,metal)
  p.ring([0,.051,.123],.524,.018,'#b9c4ff')
  for(const side of [-1,1])for(let n=0;n<15;n++){
    const x=side*(.924+.311*n)
    p.soft([x,.014,.074],[.133,.018,.064],n%4===0?'#967dc7':'#7b89b5')
  }
}
export const office:Assembly=(art,kinds)=>{
  const spots:Mount[]=offices.map((point,i)=>{
    const y=[2.367,3.56,3.843,3.264,2.495,2.865,2.856][i]
    return {tip:delta(point,[0,y,i===0?.13:(i>3?-.14:-.654)]),
      center:delta(point,[0,.825,0]),dock:[point[0],.068,i===0?.115:i>3?.648:-.455],footprint:i===0?.646:1.668}
  })
  const {outside:structure,toggle:reveal}=art.cutaway(p=>{
    platform(p)
    p.at([0,0,0],0,1,0).socket([-.61,.5,.12])
    for(let i=1;i<offices.length;i++){
      const k=p.at(offices[i],0,1,i)
      const rugs=['','#ffd8b5','#a3d6e8','#94dccb','#c0b5f4','#f0c2df','#ffdfae']
      k.soft([0,.013,0],[3.759,.035,3.319],rugs[i])
      for(const side of [-1,1])k.box([0,.037,side*1.536],[3.318,.005,.031],ivory)
      const s=k.at([0,.036,0])
      if(i===1)planning(s)
      else if(i===2)meeting(s)
      else if(i===4)couch(s)
      else if(kinds[i]==='notes')shelf(s)
      else workbench(s,kinds[i],colours[i])
    }
  },wall)
  // Slide the glass doors behind the fixed panes as Dot enters. A static
  // post would otherwise cut across the pilot and a handoff to a colleague.
  const doors=art.group(p=>{
    for(const side of [-1,1]){
      p.soft([side*2.022,1.421,-1.95],[.052,2.844,1.522],'#94b7f3','glass')
      p.post([side*2.022,1.413,-1.189],.044,2.842,metal)
      p.box([side*2.022,1.429,-1.95],[.062,.071,1.53],'#9fd0f2','lamp')
    }
  },structure,true)
  let slide=0
  const hands=[1,2].map(unit=>art.group(p=>{
    const length=unit===1?.223:.359
    p.soft([0,length/2,0],[unit===1?.053:.037,length,.027],ivory,'lamp')
  },structure,true))
  for(const arm of hands)arm.position.set(-.679,2.126,-3.746)
  const trim=art.group(p=>{
    for(const x of [-1,1])for(const z of [-1,1]){
      p.soft([x*1.51,.056,z*1.732],[.829,.029,.065],'#fff8c3','lamp')
      p.soft([x*1.89,.056,z*1.547],[.059,.029,.418],'#fff8c3','lamp')
    }
  },art.scene,true)
  const pet=pilot(art,spots,.961,true)
  const background=new T.HemisphereLight(0xfff7fc,0xbaadf5,1.716)
  const key=new T.DirectionalLight(0xfff1d6,2.32),fill=new T.DirectionalLight(0xcadfff,1.12)
  key.position.set(-4.8,10.2,5.4);fill.position.set(7,4,-5)
  key.castShadow=true;key.shadow.mapSize.set(1536,1536)
  Object.assign(key.shadow.camera,{left:-8.7,right:8.7,top:8.7,bottom:-8.7,near:.55,far:26})
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.intensity=.78;key.shadow.bias=-.00056;key.shadow.normalBias=.025;key.shadow.radius=2
  art.scene.add(background,key,fill)
  art.onFree(()=>key.shadow.dispose())
  const bounds:XYZ[]=[]
  for(const x of [-6.4,6.4])for(const z of [-4.5,4.5])bounds.push([x,-.755,z],[x,z<0?3.34:1.894,z])
  return {spots,at:.492,slope:.657,bounds,paint:(t,dt,id,still,yaw,pulse)=>{
    reveal(Math.cos(yaw)>-.048)
    const desk=art.mission?.destination??id
    const open=art.mission?.interaction&&desk>=1&&desk<=3
    slide=still?(open?1:0):T.MathUtils.clamp(slide+(open?dt:-dt)*2.65,0,1)
    doors.position.z=-1.52*slide*slide*(3-2*slide)
    const date=new Date()
    hands[0].rotation.z=-(date.getHours()+date.getMinutes()/60)*pi/6
    hands[1].rotation.z=-date.getMinutes()*pi/30
    trim.visible=id!==0;trim.position.set(...offices[id])
    pet(t,id,still,yaw,pulse)
  }}
}
