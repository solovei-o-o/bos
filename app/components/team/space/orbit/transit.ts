import * as T from 'three'
import type {Art} from '../kit'
import type {Phase} from '../Signal'
import {palette} from './operation'

// A short wake crosses the seam between the native conversation (left)
// and the reactor (right). Its end is projected every frame, so dragging
// or following the pilot will not detach the stream from its destination.
// The two directions are visual cues, not delivery acknowledgments.
export function transit(art:Art){
  // Just the narrow strip around the path, not a screen-sized bloom pass.
  const strip=new T.PlaneGeometry(1,1,80,1)
  const time={value:0},outbound={value:0},tint={value:new T.Color()},aspect={value:1}
  const glow=new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,depthTest:false,
    toneMapped:false,side:T.DoubleSide,forceSinglePass:true,
    uniforms:{time,outbound,tint,aspect},
    vertexShader:`
      varying vec2 v;
      uniform float aspect;
      void main(){
        v=uv;
        vec4 spot=projectionMatrix*viewMatrix*vec4(0.,2.34,0.,1.);
        vec2 end=spot.xy/spot.w;
        float u=v.x;
        vec2 start=vec2(-1.04,end.y+.263);
        vec2 p=mix(start,end,u);
        float s=sin(3.141593*u);
        p.y+=s*(.081-.042*u);
        p.y+=(v.y-.5)*.178*min(1.0,aspect);
        gl_Position=vec4(p,0.,1.);
      }`,
    fragmentShader:`
      varying vec2 v;
      uniform vec3 tint;
      uniform float time;
      uniform float outbound;
      uniform float aspect;
      void main(){
        float x=mix(v.x,1.-v.x,outbound);
        float side=(v.y-.5);
        float u=smoothstep(.0,1.,time)*1.24-.071;
        float d=u-x;
        float head=d*min(aspect,1.8);
        float pulse=exp(-head*head*1285.-side*side*51.);
        float trail=smoothstep(-.012,.013,d)*(1.-smoothstep(.0,.48,d));
        float bend=sin(x*14.+time*3.14)*min(.218,abs(d));
        float beam=exp(-side*side*76.)*.46+exp(-side*side*1728.)*.89;
        float braid=exp(-pow(abs(side-bend)*49.,2.))+exp(-pow(abs(side+bend)*57.,2.));
        float pattern=.46+.54*smoothstep(-.9,.2,cos(x*79.-time*39.));
        vec3 col=tint*trail*(beam+.36*braid*pattern)+pulse*mix(tint,vec3(1.),.72);
        gl_FragColor=vec4(col, .85*(1.-smoothstep(.7,1.,time)));
      }`
  })
  const stream=new T.Mesh(strip,glow)
  stream.frustumCulled=false;stream.visible=false;stream.renderOrder=6
  const size=new T.Vector2()
  stream.onBeforeRender=r=>{r.getDrawingBufferSize(size);aspect.value=size.x/size.y}
  art.scene.add(stream)
  art.onFree(()=>{strip.dispose();glow.dispose()})
  let last:Phase|undefined,start=-20,inspecting=false
  return (clock:number,still:boolean)=>{
    const m=art.mission
    const phase=m?.thread
    const allowed=!still&&!document.hidden&&!m?.replay&&!m?.history&&m?.detail===undefined&&m?.interaction==='thread'
    if(!allowed||!phase)start=-20
    if(allowed&&phase&&!inspecting&&last!==phase&&clock-start>.58){
      // A repeated poll, a stale sample or an offline panel emits nothing.
      if(phase==='thinking'||phase==='acting'||phase==='waiting'||phase==='finished'){
        start=clock
        outbound.value=phase==='waiting'||phase==='finished'?1:0
        tint.value.set(phase==='finished'?palette.answer:phase==='waiting'?palette.offer:
          phase==='acting'?palette.weave:palette.ponder).convertLinearToSRGB()
      }
    }
    // Exiting an inspection must not send a duplicate streak.
    last=m?.history?undefined:phase
    inspecting=!!m?.history
    time.value=(clock-start)/.86
    stream.visible=allowed&&time.value>=0&&time.value<1
  }
}
