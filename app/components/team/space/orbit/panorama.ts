import * as T from 'three'
import {colours,type Shape} from '../layout'
import type {Art,XYZ} from '../kit'

// One instanced glass wall for the entire station. The strip nearer the
// viewer moves faster than the horizon as the camera travels past a window.
// All skyline lights are scenery, independent of work and member counts.
const fragment=/*glsl*/`
  uniform float t;
  uniform vec2 atmosphere;
  varying vec2 pane;
  varying vec4 bay;
  float hash(float n) {
    vec2 h=fract(vec2(n,n+2.7)*vec2(.12345,.10319));
    h+=dot(h,h.yx+19.57);
    return fract((h.x+h.y)*h.x);
  }
  float mountain(float x) {
    return .073*abs(fract(x*.57)-.5)+.113*abs(fract(x*.88+.234)-.5)
      +.056*abs(fract(x*1.63)-.5)+.029*abs(fract(x*3.47)-.5)+.011*abs(fract(x*9.12)-.5);
  }
  vec3 skyline(vec2 uv,vec3 sky,vec3 dark,float seed,float k,float lod) {
    float x=uv.x*k;
    float cell=floor(x);
    float v=hash(cell+seed);
    float y=(.22+v*v*.41+.14*sin(x*.02+cell*.17))*25./k;
    float left=abs(fract(x)-.5);
    float roof=y-(.133*step(.19,left)+.05*step(.31,left))*sqrt(v);
    float spike=step(.73,v)*(1.-smoothstep(.006,.078,left));
    float glow=1.-smoothstep(0.,.019,length(vec2(left*2./k,uv.y-y-.11)));
    if(uv.y>roof){
      if(uv.y<=y+.11)sky=mix(sky,dark,spike*.79);
      return sky+glow*vec3(.94,.38,.31)*step(.73,v)*lod;
    }
    vec2 window=vec2(x*3.,uv.y*k*.61);
    float wall=smoothstep(.22,.39,abs(fract(x)-.35));
    vec3 col=dark*(.95+.38*v-wall*.34);
    float lit=step(.52,hash(floor(window.x)+floor(window.y)*11.+v*73.));
    float led=(1.-smoothstep(.1,.26,abs(fract(window.x)-.5)))*
      (1.-smoothstep(.091,.24,abs(fract(window.y)-.5)));
    col+=mix(vec3(.58,.78,1.),bay.xyz,v)*lit*led*lod*.77;
    col+=vec3(.3,.5,.75)*(1.-smoothstep(.0,.017,abs(uv.y-roof)))*.37;
    return col;
  }
  void main(){
    float idx=bay.a;
    vec3 tone=bay.rgb;
    float scale=1./max(.0001,fwidth(pane.y));
    float lod=smoothstep(29.,101.,scale);
    float drift=viewMatrix[2].x;
    vec2 uv=pane;
    uv.x+=.025*drift;
    vec3 horizon=mix(vec3(.56,.51,.86),tone,.58);
    vec3 night=mix(vec3(.062,.066,.213),vec3(.135,.273,.49),tone.y*.65);
    vec3 col=mix(horizon,night,smoothstep(.06,1.31,uv.y));
    float light=sin(uv.x*4.85+idx*1.58+t*.041)*.17;
    col+=tone*.144*(1.-smoothstep(.0,.18,abs(.74+light-uv.y)))*(.4+atmosphere.x*.68);
    col=mix(col,col.rbg*vec3(1.,.49,.98)+vec3(.22,.173,.027),atmosphere.y*.45);
    float side=mod(idx,2.)<.5?.22:.792;
    vec2 point=vec2(uv.x-side,uv.y-.675)*vec2(2.51,1.);
    float d=length(point);
    col+=vec3(1.,.82,.77)*exp(-d*5.)*.41;
    col=mix(col,mix(tone,vec3(1.),.57),1.-smoothstep(.17,.18,d));
    vec2 stars=uv*vec2(37.,16.);
    float pepper=hash(floor(stars.x)+floor(stars.y)*38.);
    col+=vec3(step(.894,pepper)*(1.-smoothstep(.0,.128,length(fract(stars)-.5)))*lod);
    float shift=uv.x*4.2+idx*34.;
    float edge=.284+mountain(shift*1.52)+mountain(shift*.39)*.75;
    col=mix(col,mix(vec3(.26,.26,.56),tone,.34),1.-smoothstep(edge-.01,edge,uv.y));
    col=mix(col,vec3(.281,.315,.58),1.-smoothstep(.31+mountain(shift),.317+mountain(shift),uv.y));
    uv.x+=.038*drift;
    col=skyline(uv,col,vec3(.161,.191,.426),idx*51.,31.,lod);
    uv.x+=.049*drift;
    col=skyline(uv+vec2(.32,.273),col,vec3(.101,.144,.29),idx*34.,19.,lod);
    float rail=uv.y-.185+.09*sin(uv.x*3.77-idx);
    // A distant light train behind the panes. The train never appears
    // between rooms and does not indicate a transfer of work.
    float beam=fract(uv.x*.62+idx+t*.041);
    float line=exp(-abs(rail)*87.);
    col+=line*(.27+step(.84,beam)*.63*lod)*tone;
    float glass=fract(pane.x*1.82+pane.y*.4+.23*drift);
    col+=smoothstep(.8,1.,glass)*vec3(.06,.099,.156);
    col*=.89+.11*smoothstep(.02,.171,min(pane.x,1.-pane.x));
    gl_FragColor=vec4(col,1.);
  }`

export function panorama(art:Art,kinds:Shape[],sites:XYZ[],circle:{value:T.Vector3}){
  const t={value:0},atmosphere={value:new T.Vector2()}
  const material=new T.ShaderMaterial({
    uniforms:{t,atmosphere,deckRadius:circle},toneMapped:false,
    vertexShader:`
      attribute vec4 paneTint;
      uniform vec3 deckRadius;
      varying vec4 bay;
      varying vec2 pane;
      void main(){
        bay=paneTint;
        pane=uv;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
        vec2 where=instanceMatrix[3].xz-deckRadius.xy;
        if(dot(where,where)>deckRadius.z)gl_Position=vec4(-2.,-2.,0.,1.);
      }`,
    fragmentShader:fragment
  })
  const slots=sites.map((_,i)=>i).filter(i=>i>0&&kinds[i]!=='ledger')
  const geometry=new T.PlaneGeometry(4.712,1.797)
  const windows=new T.InstancedMesh(geometry,material,slots.length)
  const tints=new Float32Array(slots.length*4)
  const m=new T.Matrix4(),swatch=new T.Color()
  slots.forEach((i,k)=>{
    const [x,,z]=sites[i]
    windows.setMatrixAt(k,m.makeTranslation(x,1.873,z-1.974))
    swatch.set(colours[i]).convertLinearToSRGB().toArray(tints,k*4)
    tints[k*4+3]=i
  })
  geometry.setAttribute('paneTint',new T.InstancedBufferAttribute(tints,4))
  art.scene.add(windows)
  art.onFree(()=>{windows.dispose();geometry.dispose();material.dispose()})
  return (time:number,tint:T.Vector2)=>{t.value=time;atmosphere.value.copy(tint)}
}
