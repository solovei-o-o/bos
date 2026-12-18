// Use within the installation/upgrade transaction only. The old flight
// game, one-time importer and former vault never feed the active ledger.
// Preserve every populated table (the historical vault is an indivisible pair).
const cleanup=`CREATE TRIGGER lg_astra_member_removed AFTER DELETE ON lg_members
BEGIN
  DELETE FROM lg_team_provider_state WHERE workspace_id=OLD.workspace_id AND member_id=OLD.id;
  DELETE FROM lg_astra_companions WHERE workspace_id=OLD.workspace_id AND member_id=OLD.id;
END;`
export function currentTables(db){
  const existing=new Set(db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name IN ('corporation_import_receipts','corp_vault_entries','corp_vault_audit','lg_astra_flights')").all().map(x=>x.name))
  const empty=t=>!db.prepare('SELECT 1 FROM '+t+' LIMIT 1').get()
  const remove=names=>{
    const tables=names.filter(t=>existing.has(t))
    if(tables.every(empty))for(const t of tables)db.exec('DROP TABLE '+t)
  }
  remove(['corporation_import_receipts'])
  remove(['corp_vault_audit','corp_vault_entries'])
  let rule=db.prepare("SELECT sql FROM sqlite_schema WHERE type='trigger' AND name='lg_astra_member_removed'").get()
  if(existing.has('lg_astra_flights')&&empty('lg_astra_flights')){
    // Leave a custom extension in place if it has its own dependent objects.
    const links=db.prepare("SELECT name FROM sqlite_schema WHERE type IN ('trigger','view') AND lower(sql) LIKE '%lg_astra_flights%'").all()
    const normalized=sql=>sql.replace(/\s/g,'').toLowerCase().replace(/;$/,'')
    const original=rule?.sql.replace(/DELETE FROM lg_astra_flights WHERE workspace_id=OLD\.workspace_id AND member_id=OLD\.id;/i,'')
    if(links.every(r=>r.name==='lg_astra_member_removed')&&(!rule||normalized(original)===normalized(cleanup))){
      if(rule)db.exec('DROP TRIGGER lg_astra_member_removed')
      db.exec('DROP TABLE lg_astra_flights')
      rule=null
    }
  }
  if(!rule)db.exec(cleanup)
}
