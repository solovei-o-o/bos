import * as T from 'three'
import type {Art,Parts} from '../kit'

// A broad, soft sky reflection with two strip lights and cool bounce on the
// shaded edge. This runs within the existing standard material pass, including
// on instanced props. No extra shadow maps, environment textures or post FX.
const reflection=/* glsl */`
  vec3 bView=normalize(vViewPosition);
  if(isOrthographic)bView=vec3(0.,0.,1.);
  vec3 bReflected=reflect(-bView,normal);
  float bEdge=1.-clamp(dot(bView,normal),0.,1.);
  float bRim=bEdge*bEdge;
  float bMetal=smoothstep(.04,.31,metalnessFactor);
  float bBand=abs(bReflected.y+bReflected.x*.23-.59);
  float bFill=abs(bReflected.x-bReflected.y*.38-.88);
  vec3 bSky=mix(vec3(.112,.064,.30),vec3(.11,.40,.73),smoothstep(-.83,.77,bReflected.y));
  vec3 bWindows=vec3(.65,.67,1.)*(1.-smoothstep(.0,.137,bBand))
              +vec3(.32,.68,1.)*(1.-smoothstep(.0,.082,bFill));
  float bRound=smoothstep(.03,.31,bEdge);
  outgoingLight+=bSky*(bRim*.26+bMetal*.032)+bWindows*bRound*(.021+.197*bMetal);
  #include <opaque_fragment>
`
export function studio(art:Art){
  const done=new Set<T.Material>()
  const circle={value:new T.Vector3(0,0,5000)}
  const openSky={value:new T.Vector3(0,0,5000)}
  art.scene.traverse(obj=>{
    if(!(obj instanceof T.Mesh)||done.has(obj.material)||!(obj.material instanceof T.MeshStandardMaterial||
      obj.material instanceof T.MeshBasicMaterial||obj.material instanceof T.MeshPhongMaterial))return
    const paint:T.Material=obj.material
    done.add(paint)
    paint.customProgramCacheKey=()=>'orbit-studio-2'
    paint.onBeforeCompile=shader=>{
      if(paint instanceof T.MeshStandardMaterial)shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',reflection)
      // Remove distant deck hardware at the vertex stage as the observer
      // crosses the threshold. This preserves batching, the real seats and
      // their shadows. The center of a fitting is clipped as one unit.
      shader.uniforms.deckRadius=paint.userData.airborne?openSky:circle
      shader.vertexShader='uniform vec3 deckRadius;\n'+shader.vertexShader.replace('#include <project_vertex>',`
        #include <project_vertex>
        #ifdef USE_INSTANCING
          if(deckRadius.z<1024.){
            vec2 where=(modelMatrix*instanceMatrix[3]).xz-deckRadius.xy;
            if(dot(where,where)>deckRadius.z)gl_Position=vec4(-2.,-2.,0.,1.);
          }
        #endif
      `)
    }
  })
  return circle
}

// Embossed frame, pencil rail and magnetic grid are hardware. Empty boards
// never receive sample cards. The only task models come from workpieces().
export function draftingBoard(bench:Parts,c:string){
  const p=bench.at([0,.102,-.16],0,1.066).at([-.025,0,-.406],.099)
  p.soft([0,2.526,.054],[2.978,.097,.097],'#434e7e','metal')
  p.box([.02,2.527,.11],[2.67,.019,.019],c,'lamp')
  p.light([-.21,2.441,.14],2.65,.32,c,'shine',[0,0,0])
  for(const x of [-1.469,1.469]){
    const trim=p.at([x,1.72,.117])
    for(const y of [-.64,.64])trim.dot([0,y,.001],.034,'#7f8cad','metal')
    trim.soft([0,0,0],[.024,.973,.024],'#bfbed7')
  }
  for(const x of [-1.038,-.508,.022,.552,1.082]){
    p.box([x,2.313,.102],[.303,.021,.009],'#b1b1cb')
    for(let i=0;i<5;i++)p.box([x,2.232-.254*i,.103],[.01,.082,.009],'#c5c6e1')
  }
  const rack=p.at([.811,.928,.157])
  for(let i=0;i<2;i++){
    const ink=['#394378','#8658a2'][i]
    rack.soft([-.028+i*.081,.094,.051],[.051,.193,.054],ink)
    rack.soft([-.028+i*.081,.21,.051],[.05,.05,.052],c)
  }
  rack.soft([.02,.04,.064],[.265,.121,.129],'#63618c','metal')
  p.soft([-.927,.931,.147],[.393,.082,.103],'#81869a')
  p.soft([-.927,.98,.147],[.36,.026,.097],c)
}
