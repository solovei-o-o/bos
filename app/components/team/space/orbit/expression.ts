import * as T from 'three'
import {paint} from '../../../../lib/astra'
import type {Expression} from '../pilot'
import {cueFor,type Cue} from './operation'

// The visor sits inside the moving helmet. Eyes remain vector-sharp in the
// close camera and inherit all head, orbit, lean and skin changes.
export const expression:Expression=(art,helmet,flying,light,spots)=>{
  const mood=new T.Vector4(1,0,1,0),look=new T.Vector2(),highlight=new T.Vector3()
  const face=new T.ShaderMaterial({
    uniforms:{mood:{value:mood},gaze:{value:look},glow:{value:highlight}},
    transparent:true,depthWrite:false,toneMapped:false,
    vertexShader:`
      varying vec2 v;
      void main(){
        v=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 v;
      uniform vec4 mood;
      uniform vec2 gaze;
      uniform vec3 glow;
      float line(float d,float w){float f=max(fwidth(d)*.73,.001);return 1.-smoothstep(w-f,w+f,d);}
      void main(){
        vec2 p=v-gaze;
        vec2 a=vec2(abs(p.x)-.202,p.y-.093);
        a.y+=mood.y*a.x;
        vec2 eye=vec2(a.x,max(0.,abs(a.y)-.078*mood.x));
        float r=.053+max(0.,mood.z-1.)*.011;
        eye.y/=max(.23,mood.x);
        float roundEye=length(eye);
        float happy=length(vec2(max(0.,abs(a.x)-.080),a.y-.041+min(.111,abs(a.x))*min(.111,abs(a.x))*7.));
        float d=mix(roundEye,happy,mood.w);
        float cheek=length(vec2((abs(p.x)-.311)*.71,(p.y+.165)*1.48));
        vec2 mouth=vec2(max(0.,abs(p.x)-.06),p.y+.165-clamp(mood.z,-1.,1.)*min(.052,abs(p.x*p.x*10.)));
        float smile=length(mouth);
        float edge=max(line(d,mix(r,.034,mood.w)),line(smile,.023));
        float blush=line(cheek,.031);
        float bloom=max(0.,(1.-smoothstep(.0,.168,d))*.8);
        float visible=max(max(edge,blush),bloom*.71);
        vec3 col=mix(glow,vec3(.86,1.,1.),edge);
        // Twin glints and a lower-edge colour shift retain the rounded
        // silhouette when the portrait is seen up close.
        float shine=line(length(a-vec2(-.017,.055)),.015);
        float iris=smoothstep(.011,.108,-a.y)*edge*(1.-mood.w);
        col=mix(mix(col,glow,iris*.81),vec3(1.),shine*edge);
        col=mix(col,vec3(1.,.51,.71),blush);
        gl_FragColor=vec4(col,visible);
      }`
  })
  const mask=new T.Mesh(art.select('plane'),face)
  mask.position.set(0,-.026,.607)
  mask.scale.set(.965,.622,1)
  mask.renderOrder=3;helmet.add(mask)
  art.onFree(()=>face.dispose())
  const thruster=art.group(p=>{
    for(const s of [-1,1]){
      const booster=p.at([s*.214,.461,-.221],0,.875)
      booster.disk([0,-.042,0],.13,.345,'#38416a','metal')
      booster.disk([0,.146,0],.133,.06,'#d7e5ff')
      booster.ring([0,-.189,0],.123,.023,light)
    }
  },flying,true)
  const flame=art.group(p=>{
    for(const s of [-1,1]){
      p.part('cone',[s*.214,-.154,-.216],[.083,.34,.083],light,'lamp',[0,0,Math.PI])
      p.light([s*.214,-.116,-.209],.53,.81,'#55dfff','shine',[0,0,0])
    }
  },flying,true)
  flame.position.y=.274
  let prev:Cue='rest',since=0,over=false,greeting=-20
  const clamp=T.MathUtils.clamp
  let hue=''
  const to=new T.Vector3(),position=new T.Vector3()
  let last=0,turn=0,nod=0
  return (time,still,move,celebrate,yaw,phase)=>{
    const dt=clamp(time-last,0,.1)
    last=time
    if(still){since=-20;greeting=-20}
    const cue=cueFor(art.mission,phase)
    if(cue!==prev){since=time;prev=cue}
    const elapsed=Math.max(0,time-since)
    const greetingNow=art.hover===-2
    if(greetingNow&&!over)greeting=time
    over=greetingNow
    const joy=celebrate||(!still&&over&&time-greeting<.73)||
      (cue==='answer'||cue==='commit')&&elapsed<1.53
    const worry=cue==='offer'||cue==='error'
    const focused=cue==='weave'||cue==='scan'
    const scan=focused&&!still?.042*Math.sin(elapsed*5.25):0
    const blink=still?1:clamp(Math.abs((time%4.631)-4.423)*14,.135,1)
    mood.set(blink*(focused?.79:1),worry?-.282:focused?.153:0,cue==='error'?-1:worry?0:1,joy?1:0)
    look.set(over?0:scan+.026*Math.sin(time*.873),cue==='ponder'?.065:over?.031:focused?-.028:0)
    const tint=paint[art.mission?.color??'violet'][1]
    if(tint!==hue){
      hue=tint
      const hex=Number.parseInt(tint.slice(1),16)
      highlight.set((hex>>>16)/255,((hex>>>8)&255)/255,(hex&255)/255)
    }
    if(still){turn=nod=0}
    else{
      const piece=art.pieces[art.hoveredPiece]
      const following=piece?.body.visible&&art.contact!=='approach'
      const berth=!art.mission?.interaction&&spots[art.hover]
      let x=0,y=0
      if(art.gaze&&!over){
        x=art.gaze.x;y=art.gaze.y
      }else if(art.mission?.detail!==undefined&&art.hover>=100&&art.hover<=105){
        // Eyes lead the hand towards a real control. A notification never
        // pulls a working pilot away from the task currently being handled.
        const n=art.hover-100
        x=n===3?-.58:n===2?-.46:n===0||n===5?-1:.93
        y=n>2?.69:.18
      }else if(following||berth){
        flying.getWorldPosition(position)
        if(following)to.copy(piece.point)
        else to.set(...spots[art.hover].center)
        to.sub(position)
        if(following)to.y-=.68
        to.normalize()
        x=to.x*Math.cos(yaw)-to.z*Math.sin(yaw)
        if(following)y=-to.y
      }
      turn=T.MathUtils.damp(turn,x,11,dt)
      nod=T.MathUtils.damp(nod,y,11,dt)
      helmet.rotation.y+=turn*.396
      helmet.rotation.z+=turn*.097
      look.x+=turn*.039
      look.y-=nod*.036
      if(joy)helmet.rotation.z+=.113*Math.sin((time-since)*8.)
      if(cue==='ponder')helmet.rotation.y+=.21*Math.sin(elapsed*1.72)
      if(cue==='error')helmet.rotation.y+=.3*Math.sin(elapsed*15)*Math.max(0,1-elapsed)
    }
    // Keep an eye on the viewer even when the object sits on a low desk.
    if(art.gaze&&!still)helmet.rotation.x+=nod*.246
    if(art.contact&&art.contact!=='approach'){
      helmet.rotation.x=Math.min(helmet.rotation.x,-.14)+nod*.202
      helmet.rotation.y*=.66
    }
    flame.visible=move>.075&&!still;thruster.visible=true
    flame.scale.y=.25+move*(1.12+.114*Math.cos(21*time))
  }
}
