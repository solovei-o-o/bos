export function agentSchema(db){
  db.exec(`CREATE TABLE IF NOT EXISTS bos_ai_providers(
    workspace TEXT NOT NULL,id TEXT PRIMARY KEY,kind TEXT NOT NULL,label TEXT NOT NULL,
    model TEXT NOT NULL,credential TEXT NOT NULL,cap INTEGER NOT NULL,enabled INTEGER NOT NULL,
    created TEXT NOT NULL,updated TEXT NOT NULL,revision INTEGER NOT NULL,
    UNIQUE(workspace,kind,model)
  );
  CREATE TABLE IF NOT EXISTS bos_ai_group(
    workspace TEXT NOT NULL,agent TEXT NOT NULL,priority INTEGER NOT NULL,
    PRIMARY KEY(workspace,agent),UNIQUE(workspace,priority),
    FOREIGN KEY(workspace,agent) REFERENCES bos_ai_agents(workspace,id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS bos_ai_agents(
    workspace TEXT NOT NULL,id TEXT NOT NULL,kind TEXT NOT NULL,module TEXT NOT NULL,
    member TEXT NOT NULL,binding TEXT NOT NULL,provider TEXT NOT NULL,skill TEXT NOT NULL,
    label TEXT NOT NULL,days INTEGER NOT NULL,enabled INTEGER NOT NULL,created TEXT NOT NULL,
    updated TEXT NOT NULL,revision INTEGER NOT NULL,PRIMARY KEY(workspace,id)
  );
  CREATE INDEX IF NOT EXISTS bos_ai_seats ON bos_ai_agents(workspace,member,binding);
  CREATE TABLE IF NOT EXISTS bos_ai_runs(
    workspace TEXT NOT NULL,id TEXT PRIMARY KEY,person TEXT NOT NULL,scope TEXT NOT NULL,agent TEXT NOT NULL,
    state TEXT NOT NULL,flow TEXT,prompt TEXT NOT NULL,started TEXT NOT NULL,ended TEXT,error TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS bos_ai_jobs ON bos_ai_runs(workspace,person,scope,started DESC);
  CREATE INDEX IF NOT EXISTS bos_ai_expire ON bos_ai_runs(workspace,ended);
  CREATE TABLE IF NOT EXISTS bos_ai_threads(
    job TEXT PRIMARY KEY REFERENCES bos_ai_runs(id) ON DELETE CASCADE,
    marker TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS bos_ai_in_thread ON bos_ai_threads(marker,job);
  CREATE TABLE IF NOT EXISTS bos_ai_steps(
    job TEXT NOT NULL REFERENCES bos_ai_runs(id) ON DELETE CASCADE,ordinal INTEGER NOT NULL,
    agent TEXT NOT NULL,provider TEXT NOT NULL,kind TEXT NOT NULL,model TEXT NOT NULL,
    label TEXT NOT NULL,module TEXT NOT NULL,skill TEXT NOT NULL,phase TEXT NOT NULL,
    started TEXT,ended TEXT,input INTEGER,output INTEGER,packet TEXT NOT NULL DEFAULT '',
    PRIMARY KEY(job,ordinal),UNIQUE(job,agent)
  );
  CREATE INDEX IF NOT EXISTS bos_ai_branch ON bos_ai_steps(agent,job);
  CREATE TABLE IF NOT EXISTS bos_ai_watches(
    workspace TEXT NOT NULL,person TEXT NOT NULL,scope TEXT NOT NULL,agent TEXT NOT NULL,
    id TEXT NOT NULL UNIQUE,enabled_at TEXT NOT NULL,checked_at TEXT,
    PRIMARY KEY(workspace,person,scope,agent),
    FOREIGN KEY(workspace,agent) REFERENCES bos_ai_agents(workspace,id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS bos_ai_sampling(
    watch TEXT PRIMARY KEY REFERENCES bos_ai_watches(id) ON DELETE CASCADE,
    expires TEXT NOT NULL,proof TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS bos_ai_sampling_until ON bos_ai_sampling(expires);
  CREATE TABLE IF NOT EXISTS bos_ai_memory(
    workspace TEXT NOT NULL,id TEXT PRIMARY KEY,agent TEXT NOT NULL,person TEXT NOT NULL,
    scope TEXT NOT NULL,observation TEXT NOT NULL,at TEXT NOT NULL,expires TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS bos_ai_recall ON bos_ai_memory(workspace,person,scope,agent,at DESC);
  CREATE INDEX IF NOT EXISTS bos_ai_lifetime ON bos_ai_memory(workspace,expires);
  CREATE TABLE IF NOT EXISTS bos_ai_assignments(
    workspace TEXT NOT NULL,id TEXT PRIMARY KEY,agent TEXT NOT NULL,member TEXT NOT NULL,
    recipient TEXT NOT NULL,sender TEXT NOT NULL,task TEXT NOT NULL,answer TEXT,
    state TEXT NOT NULL,job TEXT,revision INTEGER NOT NULL,created TEXT NOT NULL,updated TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS bos_ai_dispatches(
    assignment TEXT PRIMARY KEY REFERENCES bos_ai_assignments(id) ON DELETE CASCADE,
    dispatch TEXT NOT NULL,participants INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS bos_ai_dispatch ON bos_ai_dispatches(dispatch,assignment);
  CREATE INDEX IF NOT EXISTS bos_ai_inbox ON bos_ai_assignments(workspace,member,state,updated DESC);
  CREATE INDEX IF NOT EXISTS bos_ai_outbox ON bos_ai_assignments(workspace,sender,state,updated DESC);
  CREATE TABLE IF NOT EXISTS bos_ai_costs(
    workspace TEXT NOT NULL,provider TEXT NOT NULL,day TEXT NOT NULL,
    priced INTEGER NOT NULL,nanos INTEGER NOT NULL,PRIMARY KEY(workspace,provider,day)
  );
  CREATE TABLE IF NOT EXISTS bos_ai_usage(
    workspace TEXT NOT NULL,provider TEXT NOT NULL,day TEXT NOT NULL,used INTEGER NOT NULL DEFAULT 0,
    reported INTEGER NOT NULL DEFAULT 0,tokens INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(workspace,provider,day)
  );`)
}
