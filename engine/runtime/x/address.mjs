export function publicIPv4(input){
  if(typeof input!=='string'||!/^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){3}$/.test(input))return false
  const octets=input.split('.').map(Number)
  const [a,b,c]=octets
  return octets.every(n=>n<256)&&a>0&&a<224&&a!==10&&a!==127&&
    !(a===100&&b>=64&&b<=127||a===169&&b===254||a===172&&b>=16&&b<=31||
      a===192&&(b===168||b===0&&(c===0||c===2)||b===88&&c===99)||
      a===198&&(b===18||b===19||b===51&&c===100)||a===203&&b===0&&c===113)
}
