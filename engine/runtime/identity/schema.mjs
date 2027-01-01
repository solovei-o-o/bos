// Stored inside the existing encrypted company database. Session proofs
// and private browser keys are deliberately not part of the ERP projection.
export function accessSchema(db){
  db.exec(`CREATE TABLE IF NOT EXISTS bos_access_groups(
    workspace TEXT NOT NULL,id TEXT PRIMARY KEY, label TEXT NOT NULL,fold TEXT NOT NULL, UNIQUE(workspace,fold)
  );
  CREATE TABLE IF NOT EXISTS bos_access_people(
    workspace TEXT NOT NULL,category TEXT NOT NULL REFERENCES bos_access_groups(id) ON DELETE CASCADE,
    member TEXT NOT NULL,PRIMARY KEY(workspace,category,member)
  );
  CREATE INDEX IF NOT EXISTS bos_access_member ON bos_access_people(workspace,member);
  CREATE TABLE IF NOT EXISTS bos_access_rules(
    workspace TEXT NOT NULL,target TEXT NOT NULL CHECK(target IN ('all','role','group','member','device')),
    ref TEXT NOT NULL,value TEXT NOT NULL,PRIMARY KEY(workspace,target,ref)
  );
  CREATE TABLE IF NOT EXISTS bos_access_devices(
    workspace TEXT NOT NULL,id TEXT PRIMARY KEY,member TEXT NOT NULL,actor TEXT NOT NULL,
    name TEXT NOT NULL,public TEXT NOT NULL,fingerprint TEXT NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('pending','approved','revoked')),
    created TEXT NOT NULL,seen TEXT NOT NULL,UNIQUE(workspace,fingerprint)
  );
  CREATE INDEX IF NOT EXISTS bos_access_device_person ON bos_access_devices(workspace,member);
  CREATE TABLE IF NOT EXISTS bos_access_challenges(
    workspace TEXT NOT NULL,subject TEXT NOT NULL,issuer TEXT NOT NULL,nonce TEXT PRIMARY KEY,
    fingerprint TEXT NOT NULL,purpose TEXT NOT NULL,expires INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS bos_access_deadline ON bos_access_challenges(expires);
  CREATE TABLE IF NOT EXISTS bos_access_proofs(
    workspace TEXT NOT NULL,subject TEXT NOT NULL,issuer TEXT PRIMARY KEY,
    device TEXT NOT NULL REFERENCES bos_access_devices(id) ON DELETE CASCADE,expires INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS bos_access_proof_time ON bos_access_proofs(expires);
  CREATE TABLE IF NOT EXISTS bos_access_audit(
    seq INTEGER PRIMARY KEY AUTOINCREMENT, workspace TEXT NOT NULL,member TEXT NOT NULL,
    action TEXT NOT NULL,target TEXT NOT NULL,ref TEXT NOT NULL,at TEXT NOT NULL,summary TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS bos_access_history ON bos_access_audit(workspace,seq);
`)
}
