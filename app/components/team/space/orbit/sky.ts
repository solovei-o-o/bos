import * as T from 'three'
import {random,type Art} from '../kit'

// A seamless octave table keeps the sky to one pass with no external assets,
// frame buffers or post-processing. Coordinates stay in the camera's sky.
function grain(){
  const n=256,roll=random(771708),v=new Uint8Array(n*n*4)
  for(let i=0;i<v.length;i++)v[i]=Math.floor(roll()*256)
  const map=new T.DataTexture(v,n,n)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.magFilter=map.minFilter=T.LinearFilter
  map.needsUpdate=true
  return map
}

const background=/*glsl*/`
  uniform sampler2D grain;
  uniform float seconds;
  uniform float aspect;
  uniform vec2 atmosphere;
  uniform float motion;
  varying vec2 vUV;
  float ss(float x){return clamp(x,0.,1.);}
  const mat2 bend=mat2(.80,.6,-.6,.8);
  float veil(vec2 p){
    vec2 a=texture2D(grain,p/256.).rg;
    p=bend*p*2.35;
    vec2 b=texture2D(grain,p/256.).ba;
    p=bend*p*2.41;
    float c=texture2D(grain,p/256.).r;
    return a.x*.43+b.x*.28+c*.17+texture2D(grain,p*(6.4/256.)).g*.12;
  }
  vec3 gasGiant(vec2 p,vec3 sky){
    float d=length(p);
    if(d>2.65)return sky;
    float atmosphere=exp(-abs(d-1.)*7.);
    vec2 s=mat2(.935,.354,-.354,.935)*p;
    float light=ss(.44+dot(normalize(p+.00001),vec2(-.9,.45))*.55);
    vec3 col=sky+vec3(.16,.27,.68)*(atmosphere*.57+exp(-d*d*.57)*.43)*light;
    float ring=length(vec2(s.x,s.y*5.2));
    float bands=.19*ss(1.-abs(ring-1.6)*6.)+.71*ss(1.-abs(ring-1.47)*27.)+.29*ss(1.-abs(ring-1.858)*42.);
    if(d<1.){
      float z=sqrt(max(0.,1.-d*d));
      float side=ss(dot(vec3(p,z),vec3(-.84,.5,-.294)));
      float v=.58+veil(vec2(s.x*.73,s.y*12.+z*1.12)+34.3)*.65;
      vec3 dark=vec3(.037,.053,.155)+vec3(.073,.063,.17)*side;
      vec3 sun=mix(vec3(.48,.29,.85),vec3(.47,.78,.99),ss(side*1.65+.083))*v;
      col=dark+sun*pow(side,1.28)*.74+vec3(.33,.63,.94)*pow(1.-z,3.8)*light;
      col+=vec3(.33,.32,.6)*atmosphere*light*.4;
    }
    if(d>=1.||s.y<0.)col+=vec3(.84,.72,1.)*bands*(1.-ss(s.x*.37+.15))*.77;
    return col;
  }
  void main(){
    vec2 uv=vUV-.5;
    vec2 p=uv*vec2(aspect,1.);
    vec2 drift=vec2(viewMatrix[2].x*.042,viewMatrix[1].y*.033);
    vec2 q=p+drift;
    float clock=sin(seconds*.042)*.12;
    vec2 twist=texture2D(grain,q*vec2(.015,.01)+.63).ba-.5;
    vec2 x=q+twist*.125;
    float n=veil(x*6.2+vec2(24.4+clock,5.1));
    float m=veil(x*18.+vec2(15.,31.-clock*.72));
    float dy=q.y-.28+.193*sin(q.x*2.9+.38)+n*.176;
    float band=exp(-dy*dy*8.6);
    float fog=ss((n-.26)*1.44)*ss((m+.16)*1.42);
    vec3 col=mix(vec3(.012,.024,.079),vec3(.062,.065,.185),fog*.74+.15);
    col+=mix(vec3(.078,.149,.38),vec3(.244,.105,.389),ss(.48-.88*q.x+n*.39))*band*fog*fog;
    float stripe=dy+(m-.53)*.245;
    col+=vec3(.093,.18,.33)*exp(-stripe*stripe*87.)*fog*fog;
    col+=vec3(.074,.05,.19)*exp(-abs(dy+.09)*12.)*m;
    col+=vec3(.039,.099,.19)*exp(-4.2*(p.x*p.x+(p.y+.15)*(p.y+.15)));
    if(atmosphere.x>.002){
      // Fold the curtain above the horizon. Narrow vertical rays combine
      // with a broad, slowly moving band of scattered light.
      float u=q.x+.144*clock;
      float curve=q.y-.19+.142*sin(3.38*u+clock*3.)+.057*cos(11.25*u-clock*4.);
      float k=.43+texture2D(grain,vec2(u*.68+.27+clock*.12,.711)).r*.54;
      float falloff=exp(-abs(curve)*mix(7.,42.,step(curve,.0)));
      vec3 mint=vec3(.018,.58,.427),indigo=vec3(.34,.24,.68);
      vec3 ribbon=mix(mint,indigo,smoothstep(.03,.25,curve))*k*falloff*(n*.86+.17);
      col=mix(col,col.ggb*vec3(.3,1.,.85)+vec3(.007,.045,.045)+ribbon,atmosphere.x);
    }
    if(atmosphere.y>.002){
      float dawn=exp(-length((p-vec2(-.32,-.24))*vec2(.79,1.19))*2.);
      vec3 light=mix(vec3(.168,.055,.14),vec3(.99,.48,.21),dawn)*(.28+fog);
      col+=light*atmosphere.y;
    }
    // Occasional silent meteors are purely environmental. They move behind
    // the rooms and never connect a seat to an object.
    float cycle=mod(seconds+2.6,16.);
    if(cycle<1.38 && motion>.5){
      float pass=floor((seconds+2.6)/16.);
      vec2 dif=p-vec2((.36-.51*cycle)*aspect,.42-.167*cycle-.12*fract(pass*.53));
      float l=dif.y-dif.x*.327/aspect;
      float shine=exp(-abs(l)*1100.)*exp(-abs(dif.x)*15.);
      float glow=exp(-length(dif)*140.);
      col+=vec3(.67,.85,1.)*(shine*.68*step(0.,dif.x)+glow)*sin(cycle*2.276);
    }
    // Cool rim under the low orbit. The planet belongs to the scenery only.
    float limb=p.y+.506+p.x*p.x*.34;
    col+=vec3(.067,.154,.354)*exp(-abs(limb)*14.)*(.44+fog*.59);
    // Thin atmosphere on the night side and scattered light from the ground.
    // Neither the lights nor the weather represent workspace activity.
    float edge=p.y+.422-p.x*p.x*.229-drift.y*.3;
    float rim=exp(-abs(edge)*104.);
    float night=1.-smoothstep(-.082,.0,edge);
    vec2 sea=vec2(q.x*1.35,edge*2.7+drift.x*.12);
    vec4 dust=texture2D(grain,sea*1.7);
    float shore=ss((veil(sea*8.+22.)-.41)*5.);
    float sparks=step(.73,dust.y)*pow(dust.x,6.)*shore;
    vec3 surface=vec3(.009,.021,.071)+vec3(.026,.049,.097)*n*shore;
    surface+=sparks*vec3(.71,.431,.273)+vec3(.19,.132,.104)*shore*shore*.33;
    col=mix(col,surface,night);
    col+=vec3(.04,.082,.226)*exp(-abs(edge)*17.)+vec3(.097,.181,.35)*rim;
    col+=vec3(.314,.531,.93)*exp(-abs(edge)*458.)*(.29+m);
    col+=vec3(.51,.224,.103)*atmosphere.y*exp(-abs(edge)*13.);
    col+=vec3(.042,.274,.148)*atmosphere.x*exp(-abs(edge)*19.);
    float d=clamp(aspect*.17,.091,.156);
    vec2 body=vec2(p.x-.345*aspect,p.y-.298)+drift*.52;
    col=gasGiant(body/d,col);
    vec2 twin=p-vec2(-.327*aspect,.338)+drift*.61;
    float radius=length(twin);
    col+=vec3(.29,.384,.87)*.26*exp(-radius*24.);
    if(radius<.025){
      vec2 s=twin/.025;
      float day=ss(dot(vec3(s,sqrt(max(0.,1.-dot(s,s)))),vec3(.756,.511,-.548)));
      col=vec3(.089,.087,.234)+day*vec3(.814,.734,1.)+vec3(.227,.229,.59)*smoothstep(.022,.025,radius);
    }
    float vignette=dot(uv,uv);
    col*=1.-.51*vignette;
    float grainValue=texture2D(grain,gl_FragCoord.xy/256.).a;
    gl_FragColor=vec4(col+(grainValue-.5)*.009,1.);
  }`

export function sky(art:Art){
  const time={value:0},ratio={value:1},texture=grain(),motion={value:0}
  const atmosphere={value:new T.Vector2()},desired=new T.Vector2()
  const skyMaterial=new T.ShaderMaterial({
    uniforms:{seconds:time,grain:{value:texture},aspect:ratio,atmosphere,motion},
    depthTest:false,depthWrite:false,toneMapped:false,
    vertexShader:`varying vec2 vUV;
      void main(){vUV=uv;gl_Position=vec4(position.xy*2.,.9999,1.);}`,
    fragmentShader:background
  })
  const backdrop=new T.Mesh(art.select('plane'),skyMaterial)
  backdrop.frustumCulled=false;backdrop.renderOrder=-200
  art.scene.add(backdrop)

  const dice=random(22577),count=1517
  const offset=new Float32Array(count*3),mag=new Float32Array(count*3)
  for(let k=0;k<count;k++){
    const seed=dice()
    offset.set([dice()*1.28-.64,dice()*1.22-.61,seed],k*3)
    mag.set([dice()**11,dice()*6.28,dice()],k*3)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.BufferAttribute(offset,3))
  geo.setAttribute('aStar',new T.BufferAttribute(mag,3))
  const size={value:1}
  const sparks=new T.ShaderMaterial({
    uniforms:{seconds:time,density:size,aspect:ratio},transparent:true,
    depthWrite:false,toneMapped:false,blending:T.AdditiveBlending,
    vertexShader:`uniform float seconds,density,aspect;
      attribute vec3 aStar;
      varying vec3 vStar;
      void main(){
        float z=position.z;
        vec2 p=position.xy-vec2(viewMatrix[2].x/aspect,viewMatrix[1].y)*(.015+z*.035);
        vec2 moon=(p-vec2(.345,.298))*vec2(aspect,1.)+vec2(viewMatrix[2].x*.042,viewMatrix[1].y*.033)*.52;
        float dim=smoothstep(.98,1.08,length(moon)/clamp(aspect*.17,.091,.156));
        dim*=smoothstep(.024,.027,length((p-vec2(-.327,.338))*vec2(aspect,1.)+vec2(viewMatrix[2].x*.042,viewMatrix[1].y*.033)*.61));
        dim*=smoothstep(-.05,.02,p.y+.422-p.x*p.x*aspect*aspect*.229);
        gl_Position=vec4(p*2.,.9998,1.);
        gl_PointSize=clamp((1.85+1.6*z+13.*aStar.x*aStar.x)*density,1.,32.);
        vStar=vec3(aStar.x,(.65+.35*sin(aStar.y+seconds*(.58+1.7*z)))*dim,aStar.z);
      }`,
    fragmentShader:`varying vec3 vStar;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        float r=dot(p,p);
        float star=.41*exp(-r*9.)+exp(-r*118.);
        star+=vStar.x*vStar.x*.56*(exp(-abs(p.x)*45.)+exp(-abs(p.y)*45.))*(1.-smoothstep(.0,.93,r));
        vec3 c=mix(vec3(.48,.68,1.),vec3(.97,.79,1.),vStar.z);
        gl_FragColor=vec4(c,star*vStar.y*(.39+vStar.x));
      }`
  })
  const stars=new T.Points(geo,sparks)
  stars.renderOrder=-180;stars.frustumCulled=false
  art.scene.add(stars)
  const resolution=new T.Vector2()
  backdrop.onBeforeRender=renderer=>{
    renderer.getDrawingBufferSize(resolution)
    ratio.value=resolution.x/Math.max(1,resolution.y)
    size.value=Math.min(2,Math.max(.7,resolution.y/840))
  }
  art.onFree(()=>{skyMaterial.dispose();texture.dispose();sparks.dispose();geo.dispose()})
  return (t:number,dt:number,still:boolean)=>{
    time.value=t
    motion.value=+!still
    desired.set(+(art.mission?.sky==='aurora'),+(art.mission?.sky==='dawn'))
    atmosphere.value.lerp(desired,still?1:1-Math.exp(-4.2*dt))
    return atmosphere.value
  }
}
