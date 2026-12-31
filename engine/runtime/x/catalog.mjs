// Data files only. Pin the exact revision, file, byte length and digest.
// Never fetch model code or resolve a mutable "latest" tag.
export const models={
  "4b": {
    "id": "HauhauCS/Qwen3.5-4B-Uncensored-HauhauCS-Aggressive",
    "ref": "c09cdbcdb1fefad6d335809d445621b5f5ba0c6e",
    "file": "Qwen3.5-4B-Uncensored-HauhauCS-Aggressive-Q4_K_M.gguf",
    "sha": "79e28ecacf84e75b6056cf4059636d435aa9eb67795780f7b7dbc7d32a962741",
    "size": 2707513696,
    "label": "Qwen3.5-4B",
    "ram": 7,
    "vram": 8
  },
  "9b": {
    "id": "HauhauCS/Qwen3.5-9B-Uncensored-HauhauCS-Aggressive",
    "ref": "0a41c68809d375475f954be12ba7c40efa56c2a9",
    "file": "Qwen3.5-9B-Uncensored-HauhauCS-Aggressive-Q4_K_M.gguf",
    "sha": "2ca636d9e81d3d23ca9b60c234fe185d30ec082eeba69ce770fdb0c76559a4f5",
    "size": 5627044224,
    "label": "Qwen3.5-9B",
    "ram": 12,
    "vram": 12
  },
  "35b": {
    "id": "HauhauCS/Qwen3.6-35B-A3B-Uncensored-HauhauCS-Aggressive",
    "ref": "f12a584fecbeb5f20001130d8ecd66c9327ae685",
    "file": "Qwen3.6-35B-A3B-Uncensored-HauhauCS-Aggressive-Q4_K_M.gguf",
    "sha": "bbef58c37ce88820be9d98b6437f1cf4bac890c947bd55fc7b68e22098574231",
    "size": 21166758016,
    "label": "Qwen3.6-35B-A3B",
    "ram": 32,
    "vram": 32
  }
}
export function modelProgress(model,emit){
  const wanted=profile(model).file
  return (file,loaded,total)=>{if(file===wanted&&total>0)emit(Math.floor(100*loaded/total))}
}
export function diskFor(model){
  if(!Object.hasOwn(models,model))throw Error('Unknown model')
  return model==='35b'?60:40
}
// The anonymous preview and the authenticated private order must ask for
// identical machines. No visitor-supplied filter or provider key enters here.
export function gpuQuery(model){
  const disk=diskFor(model)
  return {
    type:'ondemand',limit:32,order:[['dph_total','asc']],num_gpus:{eq:1},
    gpu_ram:{gte:models[model].vram*1000},cuda_max_good:{gte:12.8},compute_cap:{gte:800},reliability:{gte:.99},
    verified:{eq:true},rentable:{eq:true},rented:{eq:false},disk_space:{gte:disk},
    duration:{gte:86400},allocated_storage:disk
  }
}
export const runners={
  "darwin-arm64": {
    "file": "llama-b13368-bin-macos-arm64.tar.gz",
    "sha": "615d610946ca893197d29d6fe4fced29db4a65aafc06c6883617902cdf8b066c",
    "size": 17629551
  },
  "linux-arm64": {
    "file": "llama-b13368-bin-ubuntu-arm64.tar.gz",
    "sha": "d8d87879ea308f4f3e6bfcd2ed2b913e39da20d1da890958607be6aa51494580",
    "size": 19904357
  },
  "linux-x64": {
    "file": "llama-b13368-bin-ubuntu-x64.tar.gz",
    "sha": "20bc773e5520fd593df1cd7f51d9845f4b7e565296fbda940db739727358ba83",
    "size": 24501903
  },
  "cuda": {
    "file": "llama-b13368-bin-ubuntu-cuda-12.8-x64.tar.gz",
    "sha": "ded84158a9ea5af84349398dee449a17ab266584a2aa77ddfd1cf8dd7729cf82",
    "size": 242645820
  }
}
export const profile=id=>{
  if(!Object.hasOwn(models,id))throw Error('Unknown Qwen profile')
  const row=models[id]
  return {...row,url:'https://huggingface.co/'+row.id+'/resolve/'+row.ref+'/'+row.file}
}
export const runtime=id=>{
  if(!Object.hasOwn(runners,id))throw Error('Unsupported runtime')
  const row=runners[id]
  return {...row,url:'https://github.com/ggml-org/llama.cpp/releases/download/b13368/'+row.file}
}
export const machine=()=>process.platform+'-'+process.arch
export function describe(model,device=machine()){
  const entry=profile(model),bin=runtime(device)
  return {model:entry.id,format:'GGUF Q4_K_M',ref:entry.ref,sha256:entry.sha,license:'Apache-2.0',
    transfer:entry.size+bin.size,runtime:bin.file,device,ramGiB:device==='cuda'?null:entry.ram,
    vramGiB:device==='cuda'?entry.vram:null}
}
