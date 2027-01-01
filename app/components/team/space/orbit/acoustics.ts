// Short, synthesized, non-musical foley. We build each stereo sample once per
// audio session. No downloads, microphone, timer loop or background track.
export type Sound='engage'|'lift'|'snap'|'stamp'|'link'|'glass'|'award'|'rank'|'unlock'|'warn'|'dock'|'send'
const length:Record<Sound,number>={engage:.29,lift:.63,snap:.146,stamp:.32,link:.28,glass:.39,
  award:.66,rank:1.55,unlock:.81,warn:.28,dock:.34,send:.31}
const scale=(n:number)=>Math.max(0,Math.min(1,n))
export function foley(c:Sound,hz:number){
  const n=Math.ceil(length[c]*hz)
  const l=new Float32Array(n),r=new Float32Array(n)
  let seed=45103+c.charCodeAt(0)
  const noise=()=>{seed=(Math.imul(seed,1664525)+1013904223)|0;return seed/2147483648}
  // A damped resonator with an exponential pitch drift and a soft attack.
  function hit(at:number,duration:number,h:number,bend:number,amount:number,pan:number,attack=.002,rough=0){
    let a=0
    const base=Math.round(at*hz)
    for(let i=base;i<Math.min(n,base+duration*hz);i++){
      const t=(i-base)/hz,u=t/duration
      a+=2*Math.PI/hz*(h+bend*Math.exp(-11*u))
      const q=scale(t/attack)
      const x=(Math.sin(a)+rough*noise())*q*q*(3-2*q)*Math.exp(-5.65*u)*amount*scale((1-u)*30)
      l[i]+=x*(1-pan);r[i]+=x*(1+pan)
    }
  }
  // Narrow, filtered jets widen as the portal opens.
  function air(at:number,duration:number,low:number,high:number,amount:number,pan:number){
    let y=0,d=0
    const start=Math.round(at*hz)
    for(let i=start;i<Math.min(n,start+duration*hz);i++){
      const u=(i-start)/(duration*hz),env=Math.sin(Math.PI*u)
      const f=2*Math.sin(Math.PI*Math.min(hz*.115,low+(high-low)*u*u)/hz)
      y+=f*d
      d+=f*(noise()-y-.56*d)
      const x=amount*env*env*d
      l[i]+=x*(1-pan);r[i]+=x*(1+pan)
    }
  }
  switch(c){
    case 'lift':
    case 'send':{
      const k=c==='send'?.51:1
      hit(0,.29*k,261,-172,.175,0,.026)
      air(0,.44*k,291,2535,.188,-.31)
      air(.044*k,.49*k,714,3480,.094,.36)
      hit(.146*k,.41*k,781,-478,.054,.21,.076)
      hit(.31*k,.245*k,1125,-207,.039,-.2,.014)
      break
    }
    case 'dock':
    case 'stamp':
      hit(0,.2,125,108,.25,0,.006,.08)
      hit(.043,.08,357,-47,.074,.21,.004,.26)
      hit(.072,.24,c==='stamp'?1088:813,84,.086,-.14,.005)
      air(0,.12,2450,475,.164,.04)
      break
    case 'snap':
      hit(0,.064,577,404,.182,0,.001,.1)
      hit(.021,.11,1217,-186,.059,.14)
      air(0,.038,2845,988,.146,-.15)
      break
    case 'warn':
      hit(0,.238,206,140,.193,0,.013,.105)
      air(.02,.21,1571,443,.092,.02)
      break
    case 'link':
    case 'engage':
    case 'glass':{
      const h=c==='link'?962:c==='glass'?673:783
      hit(0,.188,h,-h*.54,.141,0,.004)
      hit(.016,.253,h*2.39,46,.047,-.27,.011)
      if(c==='glass')air(.042,.291,2893,398,.072,.15)
      break
    }
    case 'award':
    case 'unlock':
    case 'rank':{
      const rank=c==='rank',k=rank?1:c==='unlock'?.53:.42
      hit(0,.56*k,144,-76,.219,0,.021)
      hit(.099*k,.58*k,593,-365,.127,.1,.036)
      air(0,.74*k,310,4257,.107,-.17)
      if(rank)air(.22,1.27,3182,512,.078,.15)
      // Glancing reflections from one glass impact, with a bright tail.
      for(let j=0;j<(rank?13:7);j++){
        const pan=noise()*.53
        hit(k*(.21+j*.04+noise()*.028),(.89-.032*j)*k,913+noise()*510+j*116,
          -143+noise()*65,.073/(1+j*.29),pan,.005)
      }
      break
    }
  }
  return {l,r}
}
export function mixer(audio:AudioContext,volume:number){
  const bank=new Map<Sound,AudioBuffer>()
  const now=new Map<AudioBufferSourceNode,GainNode>()
  const master=audio.createGain()
  const gain=(v:number)=>Math.pow(scale(v/100),1.25)*.66
  master.gain.value=gain(volume)
  master.connect(audio.destination)
  function quiet(){
    for(const [source,trim] of now){
      trim.gain.cancelScheduledValues(audio.currentTime)
      trim.gain.setTargetAtTime(0,audio.currentTime,.004)
      source.stop(audio.currentTime+.019)
    }
    now.clear()
  }
  return {quiet,volume:(v:number)=>master.gain.setTargetAtTime(gain(v),audio.currentTime,.018),
    play(c:Sound,pan=0){
      if(now.size>=5)quiet()
      let buffer=bank.get(c)
      if(!buffer){
        const {l,r}=foley(c,audio.sampleRate)
        buffer=audio.createBuffer(2,l.length,audio.sampleRate)
        buffer.copyToChannel(l,0);buffer.copyToChannel(r,1)
        bank.set(c,buffer)
      }
      const source=audio.createBufferSource(),trim=audio.createGain()
      source.buffer=buffer
      const axis=pan&&typeof audio.createStereoPanner==='function'?audio.createStereoPanner():undefined
      if(axis){axis.pan.value=Math.min(.56,Math.max(-.56,pan));source.connect(axis).connect(trim)}
      else source.connect(trim)
      trim.connect(master)
      now.set(source,trim)
      source.onended=()=>{source.disconnect();axis?.disconnect();trim.disconnect();now.delete(source)}
      source.start()
    }}
}
