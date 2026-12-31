import type { ImgHTMLAttributes, CSSProperties } from 'react'
type Props = Omit<ImgHTMLAttributes<HTMLImageElement>,'src'> & {
  src: string
  fill?: boolean
  priority?: boolean
  unoptimized?: boolean
  quality?: number
  placeholder?: string
  loader?: unknown
}
export default function Image({unoptimized,fill,priority,quality,placeholder,loader,...props}:Props){
  const style:CSSProperties | undefined=fill?{position:'absolute',inset:0,width:'100%',height:'100%',...props.style}:props.style
  if(!props.src.startsWith('/')||props.src.startsWith('//'))return null
  return <img {...props} style={style} loading={priority?'eager':'lazy'} decoding="async" referrerPolicy="no-referrer"/>
}
