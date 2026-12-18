// A single initializer for local databases, private offices and in-memory rehearsals.
export const workspace='leadgen-sites-v1'
export function seedCompany(db,{id,created,subject,email,company}){
  db.prepare('INSERT INTO bos_instance VALUES(?,?)').run(id,created)
  db.prepare('INSERT INTO lg_owner_chatgpt_identity(workspace_id,email,subject) VALUES(?,?,?)').run(workspace,email,subject)
  db.prepare("INSERT INTO lg_core_nodes(workspace_id,id,title) VALUES(?,'core',?)").run(workspace,company.company)
  db.prepare('INSERT INTO bos_documents VALUES(1,?,?,?)').run(subject,created,JSON.stringify(company))
}
