// Render in the sender's browser. Only PNG pages selected in the preview
// can be shared. No PDF JavaScript, automatic URL opening or remote fonts.
function canvas(width:number,height:number,scale=1){
  if(!isFinite(width+height)||width<1||height<1||width*height>45e6)throw Error()
  const ratio=Math.min(scale,1560/width,1560/height,Math.sqrt(1720000/(width*height)))
  const el=document.createElement('canvas')
  el.width=Math.max(8,Math.round(width*ratio))
  el.height=Math.max(8,Math.round(height*ratio))
  return {el,ratio}
}
function raster(el:HTMLCanvasElement){
  const result=el.toDataURL('image/png').split(',')[1]
  el.width=el.height=1
  if(!result)throw Error()
  return result
}
async function pdf(file:File){
  const [{getDocument,GlobalWorkerOptions,AnnotationMode},worker]=await Promise.all([import('pdfjs-dist'),import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
  GlobalWorkerOptions.workerSrc=worker.default
  const loading=getDocument({data:new Uint8Array(await file.arrayBuffer()),useWasm:false,useWorkerFetch:false,maxImageSize:16e6,
    enableXfa:false,disableAutoFetch:true,disableStream:true,stopAtErrors:true,useSystemFonts:true})
  const kill=setTimeout(()=>void loading.destroy(),30000)
  try{
    const doc=await loading.promise
    if(doc.numPages<1||doc.numPages>12)throw Error()
    const result:string[]=[]
    let size=0,area=0
    for(let i=1;i<=doc.numPages;i++){
      const page=await doc.getPage(i),rect=page.getViewport({scale:1})
      const {el,ratio}=canvas(rect.width,rect.height,Math.min(2.45,Math.sqrt(13.5e6/(doc.numPages*rect.width*rect.height))))
      if((area+=el.width*el.height)>14e6)throw Error()
      await page.render({canvas:el,viewport:page.getViewport({scale:ratio}),background:'#fff',annotationMode:AnnotationMode.DISABLE}).promise
      const png=raster(el)
      if((size+=png.length)>5_450_000)throw Error()
      result.push(png)
      page.cleanup()
    }
    return result
  }finally{clearTimeout(kill);await loading.destroy()}
}
export async function flatten(file:File){
  if(!file.size||file.size>10*1024*1024)throw Error()
  const bytes=new Uint8Array(await file.slice(0,8).arrayBuffer())
  if(file.type==='application/pdf'&&/\.pdf$/i.test(file.name)&&new TextDecoder().decode(bytes).startsWith('%PDF-'))return pdf(file)
  if(!(file.type==='image/png'&&/\.png$/i.test(file.name)&&bytes[0]===137&&bytes[1]===80||
    file.type==='image/jpeg'&&/\.jpe?g$/i.test(file.name)&&bytes[0]===255&&bytes[1]===216))throw Error()
  const bitmap=await createImageBitmap(file)
  try{
    const {el}=canvas(bitmap.width,bitmap.height)
    const ctx=el.getContext('2d',{alpha:false})
    if(!ctx)throw Error()
    ctx.fillStyle='#fff';ctx.fillRect(0,0,el.width,el.height)
    ctx.drawImage(bitmap,0,0,el.width,el.height)
    const base=raster(el)
    if(base.length>5_450_000)throw Error()
    return [base]
  }finally{bitmap.close()}
}
