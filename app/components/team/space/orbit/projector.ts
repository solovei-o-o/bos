import * as T from 'three'
import {Art,type Parts} from '../kit'
import type {Instrument} from '../stage'
import {angle} from '../layout'
import {award} from './award'
import {fitting,type Costume} from './fitting'
import {chartGuide} from './chart-guide'
import {prism} from './prism'
import {studio} from './studio'

// Descriptive labels live in the accessible HTML layer. Only normalized
// magnitudes, palette and selection indices enter the WebGL instrument.
export type Lens='front'|'orbit'|'above'
export type Model={kind:'columns'|'talents'|'portrait'|'award'|'agents'|'steps';pulse?:number;look?:Costume;ratios:number[];colors:string[];focus:number;lens:Lens;enabled?:boolean[];eligible?:boolean[]}
const night='#141d45',silver='#a7c3fd'
const mix=T.MathUtils.lerp

export function placePin(pin:HTMLElement,css:string){
  if(pin.style.transform!==css)pin.style.transform=css
  if(pin.style.visibility==='hidden'){
    pin.style.removeProperty('visibility')
    // The full set is placed in one draw. Keep focus with the user.
    pin.closest('[data-graphic][aria-busy]')?.removeAttribute('aria-busy')
  }
}

export function pedestal(p:Parts,x:number,z:number,r:number,c:string){
  const q=p.at([x,0,z],0,r)
  q.disk([0,-.102,0],.987,.18,night,'metal')
  q.disk([0,-.008,0],.921,.044,'#333f70','metal')
  q.disk([0,.021,0],.708,.039,'#151c44')
  q.ring([0,.019,0],.829,.023,c)
  q.ring([0,.046,0],.612,.011,silver)
  q.light([0,-.139,0],3.7,3.7,c)
  for(let j=0;j<20;j++){
    const a=angle*j/20
    q.at([0,0,0],a).box([0,.029,.938],[j%5?.046:.13,.026,.067],j%5?'#46558d':c,'lamp')
  }
}

export function glass(art:Art,sky:boolean){
  // The cutaway dims the room *only* within the instrument viewport.
  const mat=new T.ShaderMaterial({
    depthTest:false,depthWrite:false,transparent:false,toneMapped:false,
    vertexShader:`
      varying vec2 pt;
      void main(){pt=uv;gl_Position=vec4(position.xy*2.,.999,1.);}
    `,
    fragmentShader:`
      varying vec2 pt;
      float stars(vec2 p){
        vec2 cell=floor(p);
        vec2 r=fract(cell*vec2(.1246,.27763)+vec2(.415,.213));
        r+=dot(r,r.yx+23.17);
        float seed=fract(r.x*r.y*1.74);
        float f=length(fract(p)-.2-.6*fract(r));
        return (.36+.6*seed)*(1.-smoothstep(.0,.075,f))*step(.664,seed);
      }
      void main(){
        float light=1.-smoothstep(.0,.63,length(pt-vec2(.55,.38)));
        vec3 col=mix(vec3(.029,.05,.118),vec3(.113,.145,.312),light);
        vec2 uv=vec2(pt.x-.5,pt.y);
        vec2 axis=vec2(uv.x*21.,uv.y*8.)/(1.+uv.y*1.35);
        vec2 stripe=abs(fract(axis-.5)-.5)/max(vec2(.001),fwidth(axis));
        float lines=1.-clamp(min(stripe.x,stripe.y),.0,1.);
        col+=vec3(.11,.18,.27)*lines*(1.-pt.y)*.47;
        ${sky?`
        float aurora=sin(pt.x*3.661+.491)*.218+.473;
        float mist=1.-smoothstep(.0,.211,abs(aurora-pt.y));
        col+=vec3(.084,.035,.157)*mist*smoothstep(.43,.88,pt.x);
        col+=vec3(.0,.064,.109)*(1.-smoothstep(.09,.523,length(pt-vec2(.27,.58))));
        col+=vec3(.33,.51,.79)*(stars(pt*vec2(34.,24.))+.59*stars(pt*vec2(53.,27.)+.517))*smoothstep(.17,.61,pt.y);
        col*=1.-.44*smoothstep(.329,.79,length(pt-.5));
        `:''}
        gl_FragColor=vec4(col,.983);
      }
    `})
  const m=new T.Mesh(art.select('plane'),mat)
  m.renderOrder=-50;m.frustumCulled=false
  art.scene.add(m)
  art.onFree(()=>mat.dispose())
}

// All projections must restore the room viewport, even if a draw fails.
export type Frame={x:number;y:number;width:number;height:number}
export function projectionFrame(scene:T.Scene,camera:T.PerspectiveCamera,standalone=false){
  const oldRect=new T.Vector4(),oldScissor=new T.Vector4()
  return (renderer:T.WebGLRenderer,box:Frame,h:number)=>{
    const {width,height}=box
    const x=standalone?0:box.x,y=standalone?0:box.y
    const auto=renderer.autoClear,scissor=renderer.getScissorTest()
    renderer.getViewport(oldRect);renderer.getScissor(oldScissor)
    try{
      renderer.autoClear=false
      renderer.setViewport(x,h-y-height,width,height)
      renderer.setScissor(x,h-y-height,width,height)
      renderer.setScissorTest(true)
      if(standalone)renderer.clear()
      else renderer.clearDepth()
      renderer.render(scene,camera)
    }finally{
      renderer.setViewport(oldRect);renderer.setScissor(oldScissor);renderer.setScissorTest(scissor)
      renderer.autoClear=auto
    }
  }
}

// Use one draw buffer and a short-lived second scene. Never allocate a new
// WebGL context, scheduler, RAF loop or retained list of business records.
export function instrument(model:Model,standalone=false){
  const scene=new T.Scene(),art=new Art(scene)
  const camera=new T.PerspectiveCamera(26,1,.1,80)
  glass(art,model.kind==='columns')
  const group=new T.Group()
  scene.add(group)
  const light=new T.DirectionalLight('#dfebff',2.3)
  light.position.set(-4,7,5)
  scene.add(light,new T.HemisphereLight('#f0edff','#b3caff',1.8))
  const actor=model.kind==='portrait'?fitting(art):model.kind==='award'?award(art,model.focus):undefined
  const talent=model.kind==='talents',n=model.ratios.length
  const sites=model.ratios.map((_,i)=>new T.Vector3(talent?(i%3-1)*3.1:(i-(n-1)*.5)*2.59,0,talent?(Math.floor(i/3)-1)*2.33:0))
  const pigment=(i:number)=>model.colors[i]??silver
  art.group(p=>{
    for(let i=0;i<n;i++){
      const c=pigment(i),pt=sites[i]
      pedestal(p,pt.x,pt.z,talent?.716:.943,c)
      if(!talent||i%3===0)continue
      const x=pt.x-1.55
      p.soft([x,-.097,pt.z],[2.37,.078,.191],night,'metal')
      p.box([x,-.01,pt.z],[1.76,.036,.034],model.enabled?.[i-1]?c:'#566696','lamp')
      for(let j=-1;j<2;j++)p.part('seed',[x+j*.305,.018,pt.z],[.083,.053,.077],c,'lamp')
    }
  },group,true)
  const coords=sites.map((pt,i)=>{
    const c=pigment(i)
    const shape=art.group(p=>{
      if(!talent){
        for(const x of [-.516,.516])p.box([x,.5,.553],[.028,.831,.018],c,'lamp')
        p.soft([0,.981,0],[1.205,.039,1.143],c,'lamp')
        p.soft([0,1.004,0],[.965,.016,.905],'#f2fcff','veil')
        p.light([0,1.019,0],2.42,2.4,c)
      }else{
        const lit=!!model.enabled?.[i]||!!model.eligible?.[i]
        p.part('faceted',[0,0,0],[.414,.435,.414],lit?c:'#434f81','metal')
        p.part('seed',[0,0,0],[.473,.572,.48],lit?c:'#405184','glass')
        p.ring([0,0,0],.573,.017,lit?c:'#8676a4','lamp',[1.083,0,-.571])
        if(lit)p.light([0,0,0],2.21,2.21,c,'shine',[0,0,0])
      }
    },group,true)
    shape.position.copy(pt)
    // A solid hit volume follows the rendered height. Empty columns keep
    // a clickable base. The lighting quads must never intercept a click.
    return {shape,pt,progress:0,volume:new T.Box3(),glint:talent?undefined:prism(art,shape,c)}
  })
  const marker=art.group(p=>{
    p.ring([0,.038,0],1.103,.017,'#dbfeff')
    for(let j=0;j<3;j++){
      const q=p.at([0,0,0],j*angle/3)
      q.part('seed',[0,.068,1.102],[.067,.106,.067],'#c5fcff','lamp')
      q.light([0,.109,1.102],.962,.962,'#81f1ff')
    }
  },group,true)
  const screens=sites.map(()=>new T.Vector2())
  const guide=model.kind==='columns'&&model.look?chartGuide(art,camera,screens):undefined
  if(guide)studio(art)
  const point=new T.Vector3()
  let pitch=talent?.871:.54,yaw=0,elapsed=0,prev=-1
  const paint=projectionFrame(scene,camera,standalone)
  const ratio=T.MathUtils.clamp
  let bounds:Frame|undefined,targets:HTMLElement[]=[]
  let button:HTMLElement|undefined
  const set=(rect:Frame,pins:HTMLElement[],action?:HTMLElement)=>{bounds=rect;targets=pins;button=action}
  const raycaster=new T.Raycaster(),ndc=new T.Vector2(),inverse=new T.Matrix4(),localRay=new T.Ray()
  const where=new T.Vector3()
  let offsetX=0,offsetY=0
  const rotate=(dx:number,dy:number)=>{
    offsetX=actor?dx:ratio(dx,talent?-.212:-.396,talent?.212:.674)
    offsetY=ratio(dy,-.485,.685)
  }
  const glance=actor?(x?:number,y?:number)=>{
    if(!bounds||x===undefined||y===undefined){art.gaze=undefined;return}
    const px=ratio((x-bounds.x-.5*bounds.width)*2.87/bounds.width,-1,1)
    const py=ratio((y-bounds.y-.40*bounds.height)*2/bounds.height,-1,1)
    art.gaze??=new T.Vector2()
    art.gaze.set(px,py)
  }:undefined
  const pick=(u:number,v:number)=>{
    if(!bounds||bounds.width===0||bounds.height===0)return
    ndc.set((u-bounds.x)*2/bounds.width-1,1-(v-bounds.y)*2/bounds.height)
    raycaster.setFromCamera(ndc,camera)
    if(actor){
      return Math.abs(ndc.x)*bounds.width<bounds.height*.64&&Math.abs(ndc.y)<.81?targets[0]:undefined
    }
    localRay.copy(raycaster.ray).applyMatrix4(inverse.copy(group.matrixWorld).invert())
    let near=Infinity,index=-1
    for(const [i,c] of coords.entries()){
      if(!localRay.intersectBox(c.volume,where))continue
      const length=where.distanceToSquared(localRay.origin)
      if(length<near){index=i;near=length}
    }
    return targets[index]
  }
  const draw:Instrument=(renderer,dt,time,still,w,h)=>{
    if(!bounds||bounds.width<2||bounds.height<2)return
    const {width,height}=bounds
    const aspect=width/height
    elapsed=still?10:elapsed+dt
    const f=still?1:1-Math.exp(-7.3*dt)
    const above=model.lens==='above'
    const down=actor?(above?.714:model.lens==='front'?.052:.202):talent?(above?1.531:model.lens==='front'?1.12:.9):above?1.057:model.lens==='front'?.195:.489
    const turn=(model.lens==='orbit'?talent?-.134:-.37:above?.065:0)*Math.min(1,aspect*.66)
    pitch=mix(pitch,ratio(down+offsetY,talent?.769:.176,talent?1.531:1.298),f)
    yaw=mix(yaw,actor?turn+offsetX:ratio(turn+offsetX,talent?-.235:-.555,talent?.224:.595),f)
    const spanX=talent?9.35:n*2.59+1.62
    const spanY=talent?7.53:7.25
    const size=actor?Math.max(3.43,3.8/aspect):Math.max(spanY,spanX/aspect)
    const range=Math.max(15.7,size*1.88)
    const start=still?0:Math.pow(1-Math.min(elapsed*1.55,1),3)
    const d=range*(1+.268*start)
    camera.position.set(Math.sin(yaw)*Math.cos(pitch)*d,Math.sin(pitch)*d,Math.cos(yaw)*Math.cos(pitch)*d)
    const base=model.kind==='award'?1.188:actor?.961:talent?.38:1.55
    camera.position.y+=base
    camera.lookAt(0,base,0)
    camera.aspect=aspect
    camera.far=d+35
    camera.fov=T.MathUtils.radToDeg(2*Math.atan(size/(2*range)))
    camera.updateProjectionMatrix();camera.updateMatrixWorld()
    const gain=talent?ratio(size*aspect/10.69,.84,1.91):1
    group.scale.set(gain,1,1)
    group.rotation.y=start*.461
    if(actor&&model.look)actor(model.look,still?0:time,still)
    const focus=coords[model.focus]
    marker.visible=!!focus
    if(focus){
      marker.position.copy(focus.pt);marker.scale.setScalar(talent?.751:1)
      marker.rotation.y=time*1.181
    }
    for(let i=0;i<n;i++){
      const {pt,shape}=coords[i]
      const open=still?1:T.MathUtils.smootherstep(elapsed-i*.034,0,.573)
      const value=ratio(model.ratios[i]||0,0,1)
      const r=coords[i].progress=mix(coords[i].progress,value,still||prev!==n?1:f)
      const high=talent?.673+.177*r+.044*Math.sin(time*1.32+i):3.87*r*open
      if(talent){
        shape.position.y=high
        shape.rotation.y=time*.501+i
        const scale=open*(i===model.focus?1.16:.965)
        shape.scale.set(scale/gain,scale,scale)
      }else{
        shape.visible=high>.001
        shape.scale.y=Math.max(.001,high)
        coords[i].glint?.(high,model.focus===i,dt,still)
      }
      const base=talent?.627:high<=.001?.928:.642
      coords[i].volume.min.set(pt.x-base,-.215,pt.z-base)
      coords[i].volume.max.set(pt.x+base,high+(talent?.551:.126),pt.z+base)
      const pin=targets[i]
      if(!pin)continue
      group.localToWorld(point.set(pt.x,high+(talent?0:.60),pt.z))
      point.project(camera)
      const margin=talent?width*.151:Math.min(width/(2*n),45)
      const ax=ratio((point.x+1)*width*.5,margin,width-margin)
      const pad=talent?Math.min(28,height*.125):19
      const ay=ratio((1-point.y)*height*.5+(talent?Math.min(36,height*.112):0),pad,height-pad)
      screens[i].set(ax,ay)
      const css='translate3d('+ax.toFixed(1)+'px,'+ay.toFixed(1)+'px,0) translate(-50%,-50%)'
      placePin(pin,css)
    }
    if(guide&&model.look)guide(model.look,button,model.focus,width,height,dt,time,still)
    prev=n
    paint(renderer,bounds,h)
  }
  return {draw,set,rotate,pick,glance,dispose:()=>art.dispose()}
}
