import * as T from 'three'
import type {Art} from '../kit'

// One optical shell per measured column. Its horizontal calibrations use
// absolute height so the same grid fits every value. No minimum fake bar.
export function prism(art:Art,shape:T.Group,tint:string){
  const rgb=new T.Color(tint).convertLinearToSRGB()
  const material=new T.ShaderMaterial({
    uniforms:{tint:{value:rgb},altitude:{value:0},glide:{value:-1},highlight:{value:0}},
    toneMapped:false,
    vertexShader:`
      varying vec3 vPoint;
      varying vec3 vEye;
      varying vec3 vNormalEye;
      void main(){
        vPoint=position;
        vNormalEye=normalMatrix*normal;
        vec4 p=modelViewMatrix*vec4(position,1.);
        vEye=-p.xyz;
        gl_Position=projectionMatrix*p;
      }
    `,
    fragmentShader:`
      uniform vec3 tint;
      uniform float altitude,glide,highlight;
      varying vec3 vPoint;
      varying vec3 vEye;
      varying vec3 vNormalEye;
      void main(){
        float y=vPoint.y+.5;
        vec3 N=normalize(vNormalEye),V=normalize(vEye);
        float edge=pow(1.-abs(dot(N,V)),2.);
        vec3 R=reflect(-V,N);
        vec3 dark=vec3(.04,.053,.138);
        float panel=.5+.5*R.x;
        float falloff=.32+.24*panel+.36*y+.086*highlight;
        vec3 c=mix(dark,tint*tint,falloff)+tint*.075;
        float streak=abs(vPoint.x+.22+vPoint.y*.074+R.x*.18);
        c+=tint*(.17*(1.-smoothstep(.0,.11,streak))+.07*(1.-smoothstep(.0,.027,streak)));
        float scale=altitude*y*4.;
        float line=abs(fract(scale+.5)-.5)/max(.001,fwidth(scale));
        c+=tint*.09*(1.-smoothstep(.16,1.14,line))*smoothstep(.15,.43,altitude);
        c+=edge*mix(tint,vec3(1.),.24)*.51;
        vec3 white=mix(tint,vec3(.87,.97,1.),.75);
        float lum=1.-smoothstep(.0,.087,abs(y-glide));
        c+=white*lum*.38;
        c+=tint*.24*pow(y,4.);
        c=mix(c,white,smoothstep(.979,.995,y)*.83);
        gl_FragColor=vec4(c,1.);
      }
    `
  })
  const body=new T.Mesh(art.select('soft'),material)
  body.position.y=.5
  body.scale.set(1.177,1,1.108)
  shape.add(body)
  art.onFree(()=>material.dispose())
  let aimed=false,elapsed=0
  return (height:number,on:boolean,dt:number,still:boolean)=>{
    if(on&&!aimed)elapsed=0
    aimed=on
    elapsed=still?1:elapsed+dt
    const u=material.uniforms
    u.altitude.value=height
    u.highlight.value=T.MathUtils.lerp(u.highlight.value,on?1:0,still?1:1-Math.exp(-7.3*dt))
    u.glide.value=on&&!still&&elapsed<.77?elapsed*1.6-.102:-1
  }
}
