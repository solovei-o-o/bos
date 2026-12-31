import * as T from 'three'
import {random} from '../kit'
import type {Art} from '../kit'

// A lower orbit, well below the inhabited rooms. In particular these are
// buildings, not extra desks, colleagues, tasks or edges in the work graph.
// A single instanced pass, including the windows and animated elevators.
export function skyline(art:Art){
  const next=random(3831258)
  const blocks:{matrix:T.Matrix4;data:number[]}[]=[]
  const pose=new T.Object3D()
  const yaw=(i:number)=>Math.PI*2*i
  function cuboid(a:number,r:number,y:number,width:number,height:number,depth:number,style:number,turn=0){
    pose.position.set(Math.sin(a)*r,y-height*.5,Math.cos(a)*r)
    pose.rotation.set(0,a+turn,0)
    pose.scale.set(width,height,depth)
    pose.updateMatrix()
    blocks.push({matrix:pose.matrix.clone(),data:[width,height,next(),style]})
  }
  // Shipyards with terraces, two slender masts and a narrow lift. Smaller
  // structures sit further down and receive progressively less light.
  function spire(a:number,r:number,y:number,w:number,h:number,n:number){
    const d=w*(.59+.47*next()),turn=(next()-.5)*.51
    cuboid(a,r,y,w,h,d,1,turn)
    cuboid(a,r,y+.08,w*.836,.09,d*.86,2,turn)
    cuboid(a,r,y-.12,w*1.025,.036,d*1.041,3,turn)
    if(n%4===0){
      const size=w*.49
      cuboid(a,r,y+.38*w,size,.37*w,d*.61,1,turn)
      cuboid(a,r,y+.39*w,size*1.021,.031,d*.62,3,turn)
      cuboid(a,r,y+.744*w,.035,w*.491,.035,2)
      cuboid(a,r,y+.76*w,.077,.064,.077,5)
    }
    if(n%3===0)for(let k=1;k<3;k++){
      cuboid(a,r,y-k*.71,w*1.084,.056,d*1.093,2,turn)
      cuboid(a,r,y-k*.71+.02,w*1.03,.026,d*1.02,3,turn)
    }
  }
  for(let i=0;i<58;i++){
    const a=yaw((i+.14)/58)
    const r=14.75+next()*7.14
    spire(a,r,-4.71-next()*5.28,.6+1.9*next(),5.3+next()*6,i)
  }
  for(let i=0;i<79;i++){
    const a=yaw((i+.533)/79)
    spire(a,22.341+next()*8.45,-8.21-next()*4.47,.36+next()*2.13,7.99,i)
  }
  for(const s of [-1,1]){
    spire(s*1.117,12.58,-3.3,1.139,7.94,4)
    spire(s*1.245,13.314,-4.18,1.435,7.42,3)
    spire(s*1.056,11.816,-4.923,.875,6.32,2)
    spire(s*1.294,11.249,-4.893,.812,7.68,1)
  }
  // Segmented outer rim and a second belt high above the city.
  for(let i=0;i<132;i++){
    const a=yaw(i/132)
    cuboid(a,14.894,-4.722,.718,.309,.438,2)
    cuboid(a,14.905,-4.612,.701,.073,.27,4)
    if(i%3===0)cuboid(a,14.323,-4.72,.13,.121,.94,2)
    if(i%11===0)cuboid(a,14.89,-4.613,.462,4.76,.538,1)
    cuboid(a,20.358,-6.887,.973,.128,.156,3)
  }
  const clock={value:0},amount={value:1}
  const geometry=new T.BoxGeometry()
  const seed=new T.InstancedBufferAttribute(new Float32Array(blocks.length*4),4)
  geometry.setAttribute('tier',seed)
  const paint=new T.ShaderMaterial({
    uniforms:{clock,amount},transparent:true,depthWrite:true,toneMapped:false,
    vertexShader:`
      attribute vec4 tier;
      varying vec4 style;
      varying vec2 cell;
      varying vec3 face;
      varying float mist;
      varying float level;
      void main(){
        cell=uv;
        face=normal;
        style=tier;
        vec4 p=instanceMatrix*vec4(position,1.);
        level=p.y;
        gl_Position=projectionMatrix*modelViewMatrix*p;
        // The skyline recedes into the near-side atmosphere at the top
        // of the frame. Leave the stars visible behind the highest tiers.
        mist=1.-smoothstep(.19,.89,gl_Position.y/max(.1,gl_Position.w));
      }`,
    fragmentShader:`
      uniform float clock,amount;
      varying vec4 style;
      varying vec2 cell;
      varying vec3 face;
      varying float mist;
      varying float level;
      float hash(vec2 p){
        vec3 q=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
        q+=dot(q,q.yzx+33.58);
        return fract((q.x+q.y)*q.z);
      }
      void main(){
        vec3 navy=vec3(.024,.037,.119);
        vec3 cool=mix(vec3(.197,.372,.84),vec3(.58,.46,.91),style.z);
        vec3 metal=vec3(.101,.134,.284)+cool*.053*style.z;
        float roof=max(0.,face.y);
        float rim=1.-smoothstep(.0,.051,min(min(cell.x,1.-cell.x),min(cell.y,1.-cell.y)));
        float sel=style.w;
        vec3 col=metal*(.33+.13*face.x+.12*face.z+.48*roof);
        col+=cool*rim*(.036+.126*roof);
        if(sel<1.5&&roof<.5){
          vec2 pos=cell*max(vec2(1.),floor(style.xy*vec2(6.6,4.36)));
          float lamp=hash(floor(pos)+style.z*123.);
          float alias=1.-smoothstep(.38,1.06,fwidth(pos.y));
          vec2 d=abs(fract(pos)-.5);
          float panel=(1.-smoothstep(.15,.295,d.x))*(1.-smoothstep(.056,.196,d.y));
          col+=cool*panel*alias*(.22+.33*style.z)*step(.621,lamp);
          float lift=smoothstep(.83,.96,style.z)*(1.-smoothstep(.01,.038,abs(cell.x-.22)));
          col+=cool*lift*(.085+.44*(1.-smoothstep(.01,.093,abs(cell.y-fract(clock*.038+style.z*3.)))));
        }
        if(sel>2.5)col=cool*(sel>3.5?.71:.46);
        if(sel>4.5)col=vec3(.94,.47,.71)*(.82+.18*cos(clock*2.+style.z));
        float haze=smoothstep(-13.66,-3.11,level);
        gl_FragColor=vec4(mix(navy,col,.44+.56*haze),amount*(.06+.81*haze)*mist);
      }`
  })
  const belt=new T.InstancedMesh(geometry,paint,blocks.length)
  for(const [i,block] of blocks.entries()){
    belt.setMatrixAt(i,block.matrix)
    seed.setXYZW(i,block.data[0],block.data[1],block.data[2],block.data[3])
  }
  belt.renderOrder=-159
  art.scene.add(belt)
  art.onFree(()=>{geometry.dispose();paint.dispose();belt.dispose()})
  return (time:number,depth:number)=>{
    clock.value=time
    amount.value=1-T.MathUtils.smoothstep(depth,.05,.67)
    belt.visible=amount.value>.002
  }
}
