// Additive extension to the same encrypted company DB. Existing identities,
// GL, AP, projects, lead IDs and funnel versions remain the system of record.
export function enterpriseSchema(db){
  db.exec(`
    CREATE TABLE IF NOT EXISTS bos_erp_master(
      id TEXT PRIMARY KEY, workspace TEXT NOT NULL, kind TEXT NOT NULL,
      code TEXT NOT NULL, name TEXT NOT NULL, canonical TEXT NOT NULL,
      parent TEXT REFERENCES bos_erp_master(id), anchor TEXT,
      state TEXT NOT NULL, revision INTEGER NOT NULL, updated TEXT NOT NULL,
      UNIQUE(workspace,kind,code), UNIQUE(workspace,kind,anchor)
    );
    CREATE INDEX IF NOT EXISTS bos_erp_children ON bos_erp_master(workspace,parent,state);
    CREATE INDEX IF NOT EXISTS bos_erp_search ON bos_erp_master(workspace,canonical);
    CREATE TABLE IF NOT EXISTS bos_erp_designs(
      id TEXT PRIMARY KEY, workspace TEXT NOT NULL, author TEXT NOT NULL, identity TEXT NOT NULL,
      kind TEXT NOT NULL, head INTEGER NOT NULL, submitted INTEGER, live INTEGER, rev INTEGER NOT NULL,
      archived INTEGER NOT NULL DEFAULT 0, updated TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS bos_erp_catalogue ON bos_erp_designs(workspace,kind,updated DESC);
    CREATE TABLE IF NOT EXISTS bos_erp_versions(
      design TEXT NOT NULL REFERENCES bos_erp_designs(id), version INTEGER NOT NULL,
      body TEXT NOT NULL, signature TEXT NOT NULL, by_key TEXT NOT NULL, at TEXT NOT NULL,
      PRIMARY KEY(design,version)
    );
    CREATE TABLE IF NOT EXISTS bos_erp_tests(
      seq INTEGER PRIMARY KEY AUTOINCREMENT, design TEXT NOT NULL, version INTEGER NOT NULL,
      dependency TEXT NOT NULL, request TEXT NOT NULL, result TEXT NOT NULL, outcome TEXT NOT NULL,
      author TEXT NOT NULL, at TEXT NOT NULL,
      FOREIGN KEY(design,version) REFERENCES bos_erp_versions(design,version)
    );
    CREATE INDEX IF NOT EXISTS bos_erp_trials ON bos_erp_tests(design,version,seq DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS bos_erp_organization ON bos_erp_designs(workspace)
      WHERE kind='organization' AND live IS NOT NULL;
    CREATE TABLE IF NOT EXISTS bos_erp_runs(
      id TEXT PRIMARY KEY, workspace TEXT NOT NULL, code TEXT NOT NULL, subject TEXT NOT NULL,
      design TEXT NOT NULL, version INTEGER NOT NULL, cycle TEXT NOT NULL,
      owner TEXT NOT NULL, identity TEXT NOT NULL, state TEXT NOT NULL, cursor TEXT NOT NULL,
      revision INTEGER NOT NULL, inputs TEXT NOT NULL, results TEXT NOT NULL,
      created TEXT NOT NULL, updated TEXT NOT NULL, UNIQUE(workspace,code),
      FOREIGN KEY(design,version) REFERENCES bos_erp_versions(design,version)
    );
    CREATE INDEX IF NOT EXISTS bos_erp_pipeline ON bos_erp_runs(workspace,state,updated DESC);
    CREATE TABLE IF NOT EXISTS bos_erp_steps(
      run TEXT NOT NULL REFERENCES bos_erp_runs(id), revision INTEGER NOT NULL, step TEXT NOT NULL,
      op TEXT NOT NULL, decision TEXT NOT NULL, actor TEXT NOT NULL, member TEXT NOT NULL,
      note TEXT NOT NULL, evidence TEXT NOT NULL, result TEXT NOT NULL, at TEXT NOT NULL,
      PRIMARY KEY(run,revision)
    );
    CREATE TABLE IF NOT EXISTS bos_erp_links(
      workspace TEXT NOT NULL, source TEXT NOT NULL, ref TEXT NOT NULL, run TEXT NOT NULL REFERENCES bos_erp_runs(id),
      step TEXT NOT NULL, PRIMARY KEY(workspace,source,ref)
    );
    CREATE INDEX IF NOT EXISTS bos_erp_related ON bos_erp_links(run);
    CREATE TABLE IF NOT EXISTS bos_erp_dimensions(
      event TEXT PRIMARY KEY REFERENCES bos_fin_events(id), workspace TEXT NOT NULL, run TEXT REFERENCES bos_erp_runs(id),
      entity TEXT NOT NULL, unit TEXT, center TEXT, project TEXT, party TEXT, service TEXT
    );
    CREATE INDEX IF NOT EXISTS bos_erp_analytic ON bos_erp_dimensions(workspace,entity,center,project);
    CREATE TABLE IF NOT EXISTS bos_erp_journals(
      id TEXT PRIMARY KEY, workspace TEXT NOT NULL, run TEXT REFERENCES bos_erp_runs(id),
      author TEXT NOT NULL, member TEXT NOT NULL, day TEXT NOT NULL, ref TEXT NOT NULL, signature TEXT NOT NULL,
      currency TEXT NOT NULL, note TEXT NOT NULL, lines TEXT NOT NULL, dimensions TEXT NOT NULL,
      reverses TEXT REFERENCES bos_fin_events(id), state TEXT NOT NULL, reviewer TEXT, event TEXT REFERENCES bos_fin_events(id),
      reason TEXT, at TEXT NOT NULL, updated TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS bos_erp_reversals ON bos_erp_journals(workspace,reverses) WHERE state IN ('pending','posted');
    CREATE UNIQUE INDEX IF NOT EXISTS bos_erp_refs ON bos_erp_journals(workspace,signature) WHERE state IN ('pending','posted');
    CREATE INDEX IF NOT EXISTS bos_erp_journal_queue ON bos_erp_journals(workspace,state,day);
    CREATE VIEW IF NOT EXISTS bos_erp_holds AS
      SELECT workspace,day,'draft' reason,id FROM bos_erp_journals WHERE state='pending'
      UNION ALL SELECT workspace,day,'unbalanced',id FROM bos_fin_lines
        GROUP BY workspace,id HAVING SUM(delta)<>0
      UNION ALL SELECT workspace,due,'pending_order',id FROM bos_fin_orders
        WHERE state='requested' AND EXISTS (SELECT 1 FROM bos_erp_links l
          WHERE l.workspace=bos_fin_orders.workspace AND l.source='finance' AND l.ref=bos_fin_orders.id);
    CREATE TABLE IF NOT EXISTS bos_erp_plans(
      workspace TEXT NOT NULL, center TEXT NOT NULL, month TEXT NOT NULL, currency TEXT NOT NULL,
      version INTEGER NOT NULL, run TEXT UNIQUE NOT NULL REFERENCES bos_erp_runs(id),
      base TEXT NOT NULL, revenue INTEGER NOT NULL, cost INTEGER NOT NULL, by_key TEXT NOT NULL, at TEXT NOT NULL,
      PRIMARY KEY(workspace,center,month,currency,version)
    );
    CREATE TABLE IF NOT EXISTS bos_erp_employment(
      workspace TEXT NOT NULL, employee TEXT NOT NULL REFERENCES bos_erp_master(id), run TEXT NOT NULL REFERENCES bos_erp_runs(id),
      action TEXT NOT NULL, day TEXT NOT NULL, role TEXT NOT NULL, by_key TEXT NOT NULL, at TEXT NOT NULL,
      PRIMARY KEY(workspace,run,action)
    );
    CREATE TABLE IF NOT EXISTS bos_erp_audit(
      seq INTEGER PRIMARY KEY AUTOINCREMENT, workspace TEXT NOT NULL, member TEXT NOT NULL,
      event TEXT NOT NULL, target TEXT NOT NULL, revision INTEGER NOT NULL, details TEXT NOT NULL,
      at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS bos_erp_handoffs ON bos_erp_audit(workspace,seq DESC);
    CREATE INDEX IF NOT EXISTS bos_erp_timeline ON bos_erp_audit(workspace,target,seq DESC);
    CREATE TABLE IF NOT EXISTS bos_erp_notes(
      seq INTEGER PRIMARY KEY AUTOINCREMENT, design TEXT NOT NULL REFERENCES bos_erp_designs(id),
      version INTEGER NOT NULL, kind TEXT NOT NULL, member TEXT NOT NULL, text TEXT NOT NULL, at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS bos_erp_thread ON bos_erp_notes(design,seq DESC);
  `)
  for(const name of ['versions','tests','steps','links','dimensions','plans','employment','audit','notes']){
    for(const op of ['UPDATE','DELETE']){
      db.exec(`CREATE TRIGGER IF NOT EXISTS bos_erp_${name}_deny_${op} BEFORE ${op} ON bos_erp_${name}
        BEGIN SELECT RAISE(ABORT,'erp_history_is_append_only'); END;`)
    }
  }
}
