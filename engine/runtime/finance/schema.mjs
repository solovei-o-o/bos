// The journal is local to the encrypted company database. Records are never
// updated in place. Requests, confirmations and clearings are separate facts.
export function financeSchema(db){
  db.exec(`
    CREATE TABLE IF NOT EXISTS bos_fin_events(
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      id TEXT UNIQUE NOT NULL, workspace TEXT NOT NULL, actor TEXT NOT NULL,
      member TEXT NOT NULL, role TEXT NOT NULL, kind TEXT NOT NULL,
      currency TEXT NOT NULL, day TEXT NOT NULL, due TEXT,
      ref TEXT NOT NULL, sig TEXT, node TEXT NOT NULL, project TEXT, source TEXT, buyer TEXT,
      geo TEXT, peer TEXT, account TEXT, counter TEXT, target TEXT REFERENCES bos_fin_events(id),
      amount INTEGER NOT NULL CHECK(typeof(amount)='integer' AND amount>=0),
      fee INTEGER NOT NULL DEFAULT 0, qty INTEGER NOT NULL DEFAULT 0,
      note TEXT NOT NULL, at TEXT NOT NULL, UNIQUE(workspace,sig)
    );
    CREATE INDEX IF NOT EXISTS bos_fin_calendar ON bos_fin_events(workspace,currency,day,kind);
    CREATE INDEX IF NOT EXISTS bos_fin_dimensions ON bos_fin_events(workspace,node,day);
    CREATE INDEX IF NOT EXISTS bos_fin_relationship ON bos_fin_events(workspace,target,kind);
    CREATE INDEX IF NOT EXISTS bos_fin_owner ON bos_fin_events(workspace,buyer,currency,day);
    CREATE UNIQUE INDEX IF NOT EXISTS bos_fin_review ON bos_fin_events(workspace,target)
      WHERE kind IN ('approve','decline');
    CREATE UNIQUE INDEX IF NOT EXISTS bos_fin_complete ON bos_fin_events(workspace,target,kind)
      WHERE kind IN ('paid','credit','reverse','cancel');
    CREATE UNIQUE INDEX IF NOT EXISTS bos_fin_matched ON bos_fin_events(workspace,target,account)
      WHERE kind='match';
    CREATE TABLE IF NOT EXISTS bos_fin_legs(
      event TEXT NOT NULL REFERENCES bos_fin_events(id), line INTEGER NOT NULL, code TEXT NOT NULL,
      pocket TEXT, delta INTEGER NOT NULL CHECK(typeof(delta)='integer' AND delta<>0),
      PRIMARY KEY(event,line)
    );
    CREATE INDEX IF NOT EXISTS bos_fin_balances ON bos_fin_legs(pocket,code,event);
    CREATE TABLE IF NOT EXISTS bos_fin_feed(
      workspace TEXT NOT NULL, account TEXT NOT NULL, fingerprint TEXT NOT NULL,
      bank_id TEXT NOT NULL, day TEXT NOT NULL, delta INTEGER NOT NULL CHECK(delta<>0),
      ref TEXT NOT NULL, actor TEXT NOT NULL, at TEXT NOT NULL,
      PRIMARY KEY(workspace,account,fingerprint)
    );
    CREATE VIEW IF NOT EXISTS bos_fin_orders AS
      SELECT r.*,review.actor reviewer,payment.id payment,receipt.id receipt,
        CASE WHEN cancel.id IS NOT NULL THEN 'cancelled' WHEN receipt.id IS NOT NULL THEN 'credited'
          WHEN payment.id IS NOT NULL THEN 'paid' WHEN review.kind='approve' THEN 'approved'
          WHEN review.kind='decline' THEN 'declined' ELSE 'requested' END state
        FROM bos_fin_events r
        LEFT JOIN bos_fin_events review ON review.target=r.id AND review.kind IN ('approve','decline')
        LEFT JOIN bos_fin_events cancel ON cancel.target=r.id AND cancel.kind='cancel'
        LEFT JOIN bos_fin_events payment ON payment.target=r.id AND payment.kind='paid'
        LEFT JOIN bos_fin_events receipt ON receipt.target=r.id AND receipt.kind='credit'
        WHERE r.kind IN ('topup','settle','transfer');
    -- One indexed pocket holds the opening and each posted instalment.
    -- Pending approvals have no legs. Payables are credits, hence the sign.
    CREATE VIEW IF NOT EXISTS bos_fin_open AS
      SELECT r.*,CASE r.kind WHEN 'invoice' THEN 1 ELSE -1 END *
        COALESCE((SELECT SUM(l.delta) FROM bos_fin_legs l WHERE l.pocket=r.id
          AND l.code=CASE r.kind WHEN 'invoice' THEN 'receivable' ELSE 'payable' END),0) remaining
      FROM bos_fin_events r WHERE r.kind IN ('invoice','bill','payroll');
    CREATE VIEW IF NOT EXISTS bos_fin_lines AS
      SELECT e.*,l.code,l.delta,l.pocket,l.line FROM bos_fin_events e JOIN bos_fin_legs l ON e.id=l.event;`)
  for(const table of ['bos_fin_events','bos_fin_legs','bos_fin_feed']){
    for(const op of ['UPDATE','DELETE']){
      db.exec(`CREATE TRIGGER IF NOT EXISTS ${table}_deny_${op} BEFORE ${op} ON ${table}
        BEGIN SELECT RAISE(ABORT,'journal_is_append_only'); END;`)
    }
  }
}
