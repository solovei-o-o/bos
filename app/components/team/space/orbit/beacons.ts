import * as T from 'three'
import {colours,type Mount} from '../layout'
import type {Art} from '../kit'

// One instanced draw, including when several people work in different
// rooms. The signal is a pulse, never a count of connections or new users.
export function beacons(art:Art,spots:Mount[]){
  const n=spots.length
  const panel=new T.PlaneGeometry(1,1)
  const column=new T.InstancedBufferAttribute(new Float32Array(4*n),4).setUsage(T.DynamicDrawUsage)
  panel.setAttribute('signal',column)
  const seconds={value:0}
  const ink=new T.ShaderMaterial({
    uniforms:{seconds},transparent:true,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending,
    toneMapped:false,
    vertexShader:`
      attribute vec4 signal;
      varying vec2 uv0;
      varying vec3 hue;
      varying vec4 pulse;
      void main(){
        hue=instanceColor; pulse=signal; uv0=position.xy*2.;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 uv0;
      varying vec3 hue;
      varying vec4 pulse;
      uniform float seconds;
      float sqr(vec2 p,float r){
        vec2 d=abs(p)-(1.-r);
        return length(max(d,0.))+min(max(d.x,d.y),0.)-r;
      }
      void main(){
        vec2 q=uv0*1.52;
        float d=mix(sqr(q,.19),length(q)-1.,pulse.w);
        float a=atan(q.y,q.x);
        float scanner=pow(max(0.,cos(a*2.-seconds*3.1)),12.);
        float ao=exp(-abs(d)*9.);
        float edge=1.-smoothstep(.0,.004+fwidth(d)*1.13,abs(d));
        float near=.15*ao+edge*.46;
        near*=.56+scanner*.84;
        float wake=exp(-abs(d-.43*pulse.y)*42.)*(1.-pulse.y);
        float flare=(.4*ao+edge*.78+scanner*.5*ao)*pulse.x;
        vec3 c=mix(hue,vec3(.69,.94,1.),scanner*.66+pulse.x*.27);
        gl_FragColor=vec4(c,clamp(near*pulse.z+flare+wake*.79,0.,.94));
      }`
  })
  ink.forceSinglePass=true
  const lights=new T.InstancedMesh(panel,ink,n)
  lights.frustumCulled=false;lights.renderOrder=2
  const matrix=new T.Matrix4(),scale=new T.Vector3(),position=new T.Vector3()
  const euler=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),-Math.PI/2)
  const ids=new Array(n).fill(0),born=new Float32Array(n).fill(-10),states=new Float32Array(n)
  for(const [i,s] of spots.entries()){
    position.set(s.center[0],i===0?-.47:-.12,s.center[2])
    scale.set(9.71,i===0?9.71:8.25,1)
    lights.setMatrixAt(i,matrix.compose(position,euler,scale))
    lights.setColorAt(i,new T.Color(colours[i]).convertLinearToSRGB())
  }
  art.scene.add(lights)
  art.onFree(()=>{ink.dispose();panel.dispose();lights.dispose()})
  return (time:number,dt:number,active:number,still:boolean)=>{
    seconds.value=time
    let visible=false
    const m=art.mission
    for(let i=0;i<n;i++){
      const mark=m?.beacons?.[i]??0
      if(mark!==ids[i]){ids[i]=mark;born[i]=time}
      const arrival=!!m?.interaction&&active===i
      const goal=art.hover===i?1:arrival?.73:0
      states[i]+= (goal-states[i])*(still?1:1-Math.exp(-11*dt))
      const age=Math.max(0,time-born[i])
      const wave=mark&&!still&&age<2.1?(age/1.05)%1:1
      const power=mark?(still?.47:.58+.36*Math.cos(age*3.8)):0
      column.setXYZW(i,power,wave,states[i],+(i===0))
      if(power||states[i]>.01)visible=true
    }
    lights.visible=visible
    if(visible)column.needsUpdate=true
  }
}
