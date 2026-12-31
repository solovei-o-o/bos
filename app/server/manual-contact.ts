// A withdrawal anywhere in this workspace applies to the destination on
// either carrier, even when today's lead has a different project or ID.
export function noContactWithdrawal(alias?:'l') {
  const workspace=alias?'l.workspace_id':'?',phone=alias?'l.phone':'?'
  return `NOT EXISTS(SELECT 1 FROM lg_leads d WHERE d.workspace_id=${workspace} AND d.phone=${phone} AND d.is_test=0
    AND (json_type(d.consent_json,'$.allowed')='false' OR json_extract(d.consent_json,'$.withdrawnAt') IS NOT NULL))`
}

/** A verified inbound form permits manual work. It never grants consent for outbound automation. */
export function manualContactSql(alias:string) {
  return `(${alias}.quality_status='valid' AND ${alias}.duplicate_of IS NULL AND (
    (${alias}.consent_allowed=1 AND coalesce(json_extract(${alias}.consent_json,'$.allowed'),0)=1)
    OR (${alias}.facebook_form_id IS NOT NULL AND ${alias}.is_test=0 AND ${alias}.consent_allowed=0
      AND coalesce(${alias}.consent_json,'null')='null')))`;
}

export function manualContactAllowed(lead:Record<string,unknown>) {
  if(lead.quality_status!=='valid'||lead.duplicate_of)return false;
  const consent=JSON.parse(String(lead.consent_json??'null')) as {allowed?:boolean}|null;
  if(lead.consent_allowed===1&&consent?.allowed===true)return true;
  return Boolean(lead.facebook_form_id)&&lead.is_test===0&&lead.consent_allowed===0&&consent===null;
}
