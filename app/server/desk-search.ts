import { phoneSearchDigits } from '../lib/phone-search.ts';

export function deskSearch(columns:readonly string[], search:string) {
  const plain=textSearch(columns,search);
  const digits=phoneSearchDigits(search);
  if(digits.length<4||digits.length>15)return plain;
  // Reuse only phone fields already exposed to this role by the caller.
  // Wrap the entire OR, so the workspace and role predicates still apply.
  const phones=columns.filter(field=>['l.phone','phone','line'].includes(field));
  if(!phones.length)return plain;
  const matches=phones.map(field=>{
    const cleaned=[' ','+','(',')','-','.','\u00a0','\u202f','\u2010','\u2011','\u2012','\u2013','\u2014','\u2015','\u2212']
      .reduce((sql,ch)=>`replace(${sql},'${ch}','')`,field);
    return `instr(${cleaned},?)>0`;
  });
  return {sql:'('+[plain.sql,...matches].join(' OR ')+')',values:[...plain.values,...phones.map(()=>digits)]};
}

// SQLite lower() folds ASCII. Fold the other case pairs needed by this term
// before instr(), which treats wildcards literally and accepts full-length input.
function textSearch(columns:readonly string[], search:string):{sql:string;values:string[]}{
  const term=search.toLowerCase();
  if(!term)return {sql:'1',values:[]};
  const text=columns.map(c=>"CASE WHEN nullif("+c+",'') IS NULL THEN '' ELSE "+c+"||' ' END").join('||');
  const pairs=Array.from(new Set(term)).flatMap(c=>{
    const upper=c.toUpperCase();
    return c.codePointAt(0)!>127 && c!==upper && upper.toLowerCase()===c ? [[upper,c]] : [];
  });
  const value='lower('+text+')';
  if(pairs.length<=8){
    const folded=pairs.reduce(expression=>'replace('+expression+',?,?)',value);
    return {sql:'instr('+folded+',?)>0',values:[...pairs.flat(),term]};
  }
  // Flat SQL and two bound values even for many distinct non-ASCII letters.
  const sql=`(WITH RECURSIVE substitutions(step,upper_char,lower_char) AS (
    SELECT CAST(key AS INTEGER),json_extract(value,'$[0]'),json_extract(value,'$[1]') FROM json_each(?)
  ), folded(step,str) AS (
    SELECT 0,${value} UNION ALL
    SELECT f.step+1,replace(f.str,s.upper_char,s.lower_char) FROM folded f JOIN substitutions s ON s.step=f.step
  ) SELECT instr(str,?)>0 FROM folded ORDER BY step DESC LIMIT 1)`;
  return {sql,values:[JSON.stringify(pairs),term]};
}
