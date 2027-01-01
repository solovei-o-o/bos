import * as T from 'three'
import type {Art} from '../kit'
import {angle} from '../layout'

// Camera-facing strips in world coordinates. A single reusable buffer for
// both jets and the two helices traced by a level change. Each strip tapers
// on the last recorded part of the actual flight path.
const rows=46*2+2*64+3*66
export function ribbons(art:Art){
  const pos=new Float32Array(rows*6),axis=new Float32Array(rows*6),thermo=new Float32Array(rows*8)
  const indices=new Uint16Array(rows*6)
  const geometry=new T.BufferGeometry()
  const at=new T.BufferAttribute(pos,3),tangent=new T.BufferAttribute(axis,3),value=new T.BufferAttribute(thermo,4)
  for(const a of [at,tangent,value])a.setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('position',at);geometry.setAttribute('direction',tangent);geometry.setAttribute('strength',value)
  geometry.setIndex(new T.BufferAttribute(indices,1).setUsage(T.DynamicDrawUsage))
  const shader=new T.ShaderMaterial({
    transparent:true,side:T.DoubleSide,forceSinglePass:true,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false,
    vertexShader:`
      attribute vec3 direction;
      attribute vec4 strength;
      varying vec4 light;
      void main(){
        vec4 mv=modelViewMatrix*vec4(position,1.);
        vec3 axis=mat3(modelViewMatrix)*direction;
        vec2 rail=normalize(vec2(-axis.y,axis.x)+vec2(.00001,.00001));
        mv.xy+=rail*strength.x;
        light=vec4(sign(strength.x),strength.yzw);
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`
      varying vec4 light;
      void main(){
        float x=abs(light.x);
        float beam=exp(-x*x*10.);
        vec3 cool=mix(vec3(.33,.145,1.),vec3(.07,.84,1.),light.z);
        vec3 gold=mix(vec3(1.,.254,.13),vec3(1.,.88,.303),light.z);
        vec3 col=mix(cool,gold,light.w);
        gl_FragColor=vec4(mix(col,vec3(1.),beam*beam*.84),light.y*(beam*.6+.32*(1.-x)+.32*exp(-120.*x*x)));
      }`
  })
  const strip=new T.Mesh(geometry,shader)
  strip.frustumCulled=false;strip.renderOrder=2;strip.visible=false
  art.scene.add(strip)
  art.onFree(()=>{geometry.dispose();shader.dispose()})
  let n=0,count=0
  function rail(start:boolean,x:number,y:number,z:number,dx:number,dy:number,dz:number,width:number,alpha:number,hot:number,gold:number){
    const j=n*2
    for(let i=j;i<j+2;i++){
      at.setXYZ(i,x,y,z)
      tangent.setXYZ(i,dx,dy,dz)
      value.setXYZW(i,(i===j?-1:1)*width,alpha,hot,gold)
    }
    if(!start){
      indices[count++]=j-2;indices[count++]=j-1;indices[count++]=j
      indices[count++]=j;indices[count++]=j-1;indices[count++]=j+1
    }
    n++
  }
  return (tail:T.Vector3[],length:number,force:number,pivot:T.Vector3,elapsed:number,level:number)=>{
    n=0;count=0
    if(force>.011&&length>2&&tail[0].distanceToSquared(tail[length-1])>.003){
      for(let j=0;j<2;j++){
        for(let i=0;i<length;i++){
          const a=tail[i],b=tail[i?i-1:0],d=tail[i+1<length?i+1:i]
          const u=i/(length-1),f=(1-u)*force
          const offset=(j?1:-1)*(.142+Math.sin(u*3.86)*.143)
          rail(i===0,a.x+offset,a.y+.07+offset*u*.57,a.z,b.x-d.x,b.y-d.y,b.z-d.z,.05+.087*f,f*.81,
            (1-u)*(j?.96:.61),j&&level>2?.69:0)
        }
      }
    }
    if(elapsed>=0&&elapsed<2.31){
      const u=elapsed/2.31,fade=Math.sin(Math.PI*Math.pow(u,.74))
      for(let j=0;j<2;j++){
        for(let i=0;i<=62;i++){
          const k=i/62,phi=j*Math.PI+7.13*k+u*5.61,h=k*1.93+u*.88
          const r=.65+.23*Math.sin(k*3.13)+u*.47
          const x=Math.cos(phi),z=Math.sin(phi),p=Math.sin(k*Math.PI)
          rail(i===0,pivot.x+x*r,pivot.y+h-.21,pivot.z+z*r,-z,.274,x,.036+.069*p,p*fade*.91,k,j)
        }
      }
      for(let j=0;j<3;j++){
        const life=(elapsed-.213*j)/1.44
        if(life<=0||life>=1)continue
        const r=.14+(1-(1-life)**3)*(1.55+j*.435)
        for(let i=0;i<=64;i++){
          const theta=i*angle/64,x=Math.cos(theta),z=Math.sin(theta)
          rail(i===0,pivot.x+x*r,pivot.y-.05+life*.44,pivot.z+z*r,-z,0,x,.104*(1-life*.81),
            (1-life)**2,.88,j===1?0:1)
        }
      }
    }
    strip.visible=count>0
    if(!count)return
    geometry.setDrawRange(0,count)
    for(const a of [at,tangent,value,geometry.index!])a.needsUpdate=true
  }
}
