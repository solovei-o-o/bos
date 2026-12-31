import type {Parts,XYZ} from '../kit'
import type {LocalClient} from '../desk/route'

const dark='#101630',ivory='#edf3ff',rim='#617197',flat:XYZ=[0,0,0]
const metal:XYZ=[Math.PI/2,0,0]
const sides=[-1,1]

function lens(p:Parts,center:XYZ,rad:number,color:string){
  const [x,y,z]=center
  p.disk(center,rad,.062,rim,'metal',metal)
  p.disk([x,y,z+.055],rad*.8,.08,dark,'metal',metal)
  p.ring([x,y,z+.112],rad*.61,.015,color,'lamp',flat)
  p.ball([x,y,z+.106],[rad*.45,rad*.45,rad*.22],color,'glass')
  p.dot([x+.025,y+.039,z+.129],.035,ivory,'lamp')
  p.light([x,y,z+.138],rad*2,rad*2,color,'shine',flat)
}

// Each client has a distinct silhouette as well as a printed name. These
// are models of tools. Access and reads come exclusively from the server.
export function assistant(p:Parts,client:LocalClient,color:string){
  const body=p.moving(0),eyes=p.moving(1)
  const hull=client==='hermes'?ivory:color
  body.disk([0,-.076,0],.28,.173,dark,'metal')
  body.ring([0,-.14,0],.287,.033,color)
  body.part('ceramic',[0,.115,0],[.688,.464,.652],hull,'metal')
  body.disk([0,.374,0],.2,.17,rim,'metal')
  body.soft([0,.088,.32],[.369,.166,.07],dark,'metal')
  for(let i=0;i<3;i++)body.box([-.088+i*.088,.088,.359],[.043,.08,.019],i===0?ivory:color,'lamp')
  for(const s of sides){
    body.part('ceramic',[s*.246,-.115,.085],[.284,.209,.46],ivory,'metal',[0,s*.14,s*.16])
    body.soft([s*.246,-.203,.053],[.229,.057,.313],rim,'metal')
    body.ball([s*.369,.199,0],[.118,.117,.122],dark,'metal')
  }

  if(client==='qwencode'){
    body.part('hex',[0,.847,0],[.695,.687,.695],hull,'metal',metal)
    body.part('hex',[0,.847,.339],[.61,.083,.61],ivory,'metal',metal)
    body.part('hex',[0,.847,.412],[.56,.117,.56],dark,'metal',metal)
    body.part('hex',[0,.847,.476],[.493,.03,.493],'#242137','matte',metal)
    for(const s of sides){
      eyes.part('ceramic',[s*.165,.894,.504],[.131,.22,.043],'#fff4c9','lamp')
      eyes.light([s*.165,.894,.533],.421,.50,color,'shine',flat)
      body.rod([0,.676,.514],[s*.079,.713,.514],.018,'#ffdea2','lamp')
      body.soft([s*.312,.715,.504],[.1,.035,.026],color,'lamp',[0,0,s*.269])
      body.part('hex',[s*.605,.847,.04],[.15,.095,.15],rim,'metal',[0,0,Math.PI/2])
      body.disk([s*.666,.847,.04],.078,.071,'#ffdea2','lamp',[0,0,Math.PI/2])
    }
    body.ring([0,1.535,0],.277,.026,'#ffdea2')
    body.part('seed',[0,1.562,0],[.124,.164,.124],color,'metal')
    for(const s of sides){
      const arm=p.moving(s<0?2:3)
      arm.soft([s*.52,.24,0],[.274,.536,.42],hull,'metal',[0,0,s*.33])
      arm.disk([s*.569,.12,0],.169,.345,dark,'metal')
      arm.ring([s*.569,.005,0],.168,.025,color)
      arm.light([s*.569,-.076,0],.464,.464,color)
    }
    return
  }

  const mask=client==='hermes'?1.06:1.215
  body.part('ceramic',[0,.829,0],[mask,1.005,.946],hull,'metal')
  body.part('ceramic',[0,.847,.054],[mask*.91,.866,.918],ivory)
  body.part('ceramic',[0,.816,.224],[mask*.884,.751,.718],dark,'metal')
  for(const s of sides){
    body.disk([s*mask*.49,.844,0],.195,.132,rim,'metal',[0,0,Math.PI/2])
    body.disk([s*(mask*.49+.084),.844,0],.116,.054,color,'lamp',[0,0,Math.PI/2])
    const cyan=client==='hermes'?'#a9eeff':'#f1f5ff'
    const center=s*(client==='hermes'?.184:.222)
    if(client==='openclaw')lens(eyes,[center,.85,.568],.129,'#ffb99b')
    else{
      eyes.part('ceramic',[center,.87,.594],[.127,.227,.044],cyan,'lamp')
      eyes.light([center,.866,.622],.385,.49,color,'shine',flat)
    }
    body.soft([s*.327,.692,.584],[.102,.031,.024],color,'lamp',[0,0,s*.305])
    if(client!=='codex')body.rod([0,.675,.606],[s*.073,.704,.606],.016,ivory,'lamp')
    const arm=p.moving(s<0?2:3)
    if(client==='openclaw'){
      // Two forked mitts and jointed feelers.
      body.rod([s*.19,1.24,0],[s*.428,1.589,0],.026,rim,'metal')
      body.dot([s*.428,1.589,0],.081,color,'lamp')
      arm.rod([s*.359,.182,0],[s*.698,.277,.28],.075,rim,'metal')
      arm.part('puff',[s*.765,.36,.33],[.373,.395,.351],hull,'metal',[0,0,-s*.2])
      arm.ball([s*.944,.602,.332],[.128,.306,.156],color,'metal',[0,0,-s*.21])
      arm.ball([s*.661,.566,.311],[.119,.229,.141],color,'metal',[0,0,s*.07])
      arm.dot([s*.796,.348,.514],.061,ivory,'lamp')
    }else if(client==='hermes'){
      // The arms pivot from the shoulders into feathered glider wings.
      arm.disk([s*.464,.346,.021],.162,.24,'#fbb46c','metal',metal)
      for(let j=0;j<4;j++){
        const d=1-j*.1
        arm.part('puff',[s*(.834-j*.037),.738-j*.191,-.093],[.206,.98*d,.28],
          j===0?ivory:color,'metal',[0,0,s*(-.733-j*.125)])
      }
      body.rod([s*.04,1.212,.372],[s*.277,1.35,.2],.043,'#ffd07f','metal')
      body.rod([s*.39,.138,.17],[s*.642,-.111,.294],.106,color,'metal')
    }else{
      arm.soft([s*.557,.191,.158],[.246,.427,.345],hull,'metal',[0,-s*.21,s*.6])
      arm.part('puff',[s*.669,.014,.254],[.263,.234,.37],ivory,'metal')
    }
  }
  if(client==='codex'){
    body.disk([0,1.329,0],.092,.247,rim,'metal')
    body.part('faceted',[0,1.532,0],[.124,.139,.124],hull,'lamp')
    body.rod([-.114,.704,.602],[-.045,.662,.602],.019,color,'lamp')
    body.rod([-.114,.615,.602],[-.045,.662,.602],.019,color,'lamp')
    body.rod([.008,.62,.602],[.115,.62,.602],.019,color,'lamp')
  }
}
