import * as T from 'three'
import {angle} from '../layout'
import {polar,type Art,type Parts,type XYZ} from '../kit'

// Six cut corners and a small table, with a different cut on the two halves.
// Store the edge coordinates per triangle for a single-pass dispersion rim.
function cut(){
  const geometry=new T.BufferGeometry()
  const pos:number[]=[],edges:number[]=[]
  const a=angle/6
  const crown=(i:number)=>polar(i*a+.32,.505,.951)
  const belt=(i:number)=>polar(i*a,1.04,.228)
  const lower=(i:number)=>polar(i*a+.123,.887,-.17)
  const bottom:XYZ=[0,-1.23,0]
  const emit=(p:XYZ,q:XYZ,r:XYZ)=>{
    pos.push(...p,...q,...r)
    edges.push(1,0,0,0,1,0,0,0,1)
  }
  for(let i=0;i<6;i++){
    emit(crown(i),belt(i+1),belt(i))
    emit(crown(i),crown(i+1),belt(i+1))
    emit(belt(i),belt(i+1),lower(i))
    emit(belt(i+1),lower(i+1),lower(i))
    emit(lower(i),lower(i+1),bottom)
    if(i>0&&i<5)emit(crown(0),crown(i+1),crown(i))
  }
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geometry.setAttribute('edge',new T.Float32BufferAttribute(edges,3))
  geometry.computeVertexNormals()
  return geometry
}

export function port(p:Parts){
  const silver='#a2ace9',base='#141944'
  for(const sign of [-1,1]){
    const hub=p.at([3.44*sign,-.26,0],-sign*.22)
    hub.part('hex',[0,-.483,0],[.6,.277,.6],base,'metal')
    hub.part('hex',[0,-.299,0],[.52,.111,.52],'#8377ef','lamp')
    hub.part('hex',[0,-.186,0],[.528,.116,.528],silver,'metal')
    hub.part('hex',[0,-.074,0],[.34,.153,.34],base)
    hub.ring([0,.058,0],.217,.026,'#99f5ff')
    hub.light([0,.114,0],1.7,1.7,'#5b67fa')
    hub.rod([0,-.41,0],[-sign*.893,-.41,-.106],.105,silver,'metal')
  }
  p.disk([0,-.867,0],2.116,.28,'#0e1030','metal')
  p.ring([0,-.835,0],2.139,.046,'#5df6fb')
  p.ring([0,-.556,0],3.055,.046,'#7662c4')
  p.ring([0,-.556,0],3.172,.019,'#9767fa')
  p.light([0,-1.573,0],12.09,12.09,'#8353fa')
  for(let i=0;i<48;i++){
    const a=angle*i/48,spot=p.at(polar(a,2.98,-.438),-a)
    spot.box([0,0,0],[i%4?.16:.384,.046,i%4?.052:.082],i%4?'#686599':'#c6f9ff','lamp')
    if(i%4===0){
      spot.soft([-.415,-.267,0],[.71,.32,.475],base,'metal')
      spot.box([-.415,-.075,0],[.456,.044,.226],'#898dda','lamp')
    }
  }
}

export function crystal(art:Art){
  const tint={value:new T.Vector3(.55,.35,1)},t={value:0},gain={value:0}
  const sparkle=new T.ShaderMaterial({
    uniforms:{tint,t,gain},toneMapped:false,side:T.DoubleSide,
    vertexShader:`
      attribute vec3 edge;
      varying vec3 n,bary,local,eye,cutNormal;
      void main(){
        bary=edge;
        local=position;
        n=normalize(normalMatrix*mat3(instanceMatrix)*normal);
        mat3 basis=mat3(modelViewMatrix)*mat3(instanceMatrix);
        eye=normalize(vec3(basis[0].z,basis[1].z,basis[2].z));
        cutNormal=normal;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 n,bary,local,eye,cutNormal;
      uniform vec3 tint;
      uniform float t,gain;
      // Intersection with the inside of a six-sided brilliant. Each bounce
      // evaluates the pavilion, girdle, crown and top along a refracted ray.
      // No captured screen, render target or second draw is required.
      void planeHit(vec3 p,vec3 d,vec3 normal,float h,inout vec4 hit){
        float den=dot(d,normal);
        float v=(h-dot(normal,p))/max(.00001,den);
        if(den>.0001 && v>.001 && v<hit.w)hit=vec4(normalize(normal),v);
      }
      vec4 backFace(vec3 p,vec3 d){
        vec4 hit=vec4(0.,1.,0.,6.);
        // The distances to the six planes depend on a single dominant dot.
        planeHit(p,d,vec3(0.,1.,0.),.951,hit);
        vec2 ax=vec2(.8660254,.5);
        for(int i=0;i<6;i++){
          planeHit(p,d,vec3(ax.x,-.74,ax.y),.925,hit);
          planeHit(p,d,vec3(ax.x,.59,ax.y),1.047,hit);
          ax=mat2(.5,.8660254,-.8660254,.5)*ax;
        }
        return hit;
      }
      void main(){
        vec3 face=normalize(cutNormal)*sign(dot(eye,cutNormal));
        vec3 dir=normalize(n)*sign(n.z);
        vec3 ray=refract(-eye,face,.655);
        vec3 p=local*.973;
        vec4 hit=backFace(p,ray);
        vec3 end=p+ray*hit.w;
        vec3 mirror=reflect(ray,hit.xyz);
        vec4 nested=backFace(end,mirror);
        vec3 bend=reflect(mirror,nested.xyz);
        float line=length(p-ray*dot(ray,p));
        float core=exp(-line*line*4.5);
        float band=.5+.5*dot(bend,vec3(.39,.89,.23));
        float facet=clamp(.41+.25*dir.y-.18*dir.x+.1*local.y+.09*end.y,0.,1.);
        vec3 deep=mix(vec3(.055,.058,.326),tint,.1);
        vec3 c=mix(deep,tint,clamp(facet+.41*band-.05,0.,1.));
        c+=vec3(.065,.067,.018)*sin(dot(end,vec3(5.,1.68,-2.))+.38*t);
        c+=.11*vec3(.54,.91,1.)*pow(max(0.,band),4.);
        vec3 pearl=mix(vec3(.98,.74,1.),vec3(.76,.926,1.),band);
        float light=dot(dir,normalize(vec3(-.351,.662,.976)));
        float strip=abs(dot(dir,vec3(.91,.17,.434))+.12*local.y-.38);
        float rim=pow(1.-clamp(dir.z,.0,1.),3.);
        float star=.48*exp(-abs(end.x+end.z*.68-.4)*49.)+pow(max(0.,light),34.)*.74;
        c=mix(c,pearl,clamp(rim*.51+core*(.44+gain*.19)+star*.59+.72*exp(-strip*28.),0.,1.));
        c+=vec3(.42,.65,.95)*core*(.18+gain*.13);
        c+=.17*exp(-line*line*51.)+star*.16;
        vec3 h=smoothstep(vec3(.0),fwidth(bary)*.84,bary);
        float edge=1.-min(min(h.x,h.y),h.z);
        c=mix(c,vec3(.92,.9,1.),edge*.67);
        gl_FragColor=vec4(c,1.);
      }`
  })
  const gem=art.group(item=>{
    item.at([0,0,0],0,1,0).part(cut(),[0,0,0],[1.291,1.333,1.291],'#ffffff','lamp')
  },art.scene,true)
  ;(gem.children[0] as T.Mesh).material=sparkle
  art.onFree(()=>sparkle.dispose())
  const gyroscope=art.group(q=>{
    const p=q.at([0,0,0],0,1,0)
    p.ring([0,0,0],1.816,.033,'#8bdafa','lamp',[1.21,.2,-.18])
    p.ring([0,0,0],1.945,.013,'#c7abff','lamp',[1.208,.2,-.18])
    p.ring([0,0,0],1.73,.019,'#ffe8ff','lamp',[2.036,1.17,.08])
    p.ring([0,0,0],1.788,.013,'#9678fc','lamp',[2.036,1.17,.08])
    p.dot([1.778,-.115,-.34],.086,'#deffff','lamp')
    p.dot([-1.778,.115,.34],.086,'#f2dfff','lamp')
    p.light([1.778,-.115,-.34],.77,.77,'#61edfe')
  },art.scene,true)
  const halo=art.group(p=>{
    p.light([0,0,0],8.9,8.9,'#4e38ec','shine',[0,0,0])
    p.light([0,-1.49,0],4.22,4.22,'#7457ef')
  },art.scene,true)
  const goal=new T.Vector3()
  return (clock:number,yaw:number,dt:number,still:boolean,pulse?:string,visible=true)=>{
    gem.visible=gyroscope.visible=halo.visible=visible
    const phase=art.mission?.interaction==='thread'?pulse:undefined
    const working=phase==='thinking'||phase==='acting'||phase==='checking'
    goal.set(.60,.357,.988)
    if(phase==='acting')goal.set(.18,.72,1)
    if(phase==='checking')goal.set(.49,.70,1)
    if(phase==='finished')goal.set(.06,.815,.739)
    if(phase==='waiting')goal.set(1,.613,.32)
    if(phase==='stopped')goal.set(.86,.344,.547)
    tint.value.lerp(goal,still?1:1-Math.exp(-9*dt))
    gain.value=working?.56+.43*Math.cos(clock*5):0
    t.value=clock
    const h=1.986+.113*Math.sin(clock*1.67)
    gem.position.y=gyroscope.position.y=halo.position.y=h
    gem.rotation.set(.047*Math.sin(clock),clock*.372+.18,.135)
    halo.rotation.y=yaw
    gyroscope.rotation.y=-.73-clock*.36
    gyroscope.rotation.z=.188+.16*Math.cos(clock*.613)
    gyroscope.scale.setScalar(1+gain.value*.125)
    halo.scale.setScalar(.91+.135*gain.value)
  }
}
