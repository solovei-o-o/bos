import {greetingSchema} from './greeting.mjs'
import {contactSchema} from './contact.mjs'
import {browseSchema} from './browse.mjs'
import {careSchema} from './care.mjs'
// One database per company. A case is an extension of the CRM inquiry.
// Customer sessions, staff seats and per-person assistant notes stay distinct.
export function roomSchema(db){
  contactSchema(db)
  greetingSchema(db)
  db.exec(`
    CREATE TABLE IF NOT EXISTS bos_reception(
      singleton INTEGER PRIMARY KEY CHECK(singleton=1),rev INTEGER NOT NULL,source TEXT,headline TEXT NOT NULL,
      intro TEXT NOT NULL, enabled INTEGER NOT NULL, trading INTEGER NOT NULL, modified TEXT NOT NULL);
    INSERT OR IGNORE INTO bos_reception VALUES(1,0,NULL,'','',0,0,'');
    CREATE TABLE IF NOT EXISTS bos_rooms(
      id TEXT PRIMARY KEY,workspace TEXT NOT NULL, lead TEXT NOT NULL UNIQUE REFERENCES lg_leads(id),
      name TEXT NOT NULL,title TEXT NOT NULL,stage TEXT NOT NULL,created TEXT NOT NULL,updated TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 1,follow_at TEXT,next_step TEXT NOT NULL DEFAULT '',
      seen INTEGER,suspended INTEGER NOT NULL DEFAULT 0,epoch INTEGER NOT NULL DEFAULT 1);
    CREATE INDEX IF NOT EXISTS bos_room_followups ON bos_rooms(workspace,follow_at,id) WHERE follow_at IS NOT NULL;
    CREATE INDEX IF NOT EXISTS bos_room_queue ON bos_rooms(workspace,stage,updated DESC);
    CREATE INDEX IF NOT EXISTS bos_room_recent ON bos_rooms(workspace,updated DESC,id);
    CREATE TABLE IF NOT EXISTS bos_guest_sessions(
      hash TEXT PRIMARY KEY,room TEXT NOT NULL REFERENCES bos_rooms(id),expires INTEGER NOT NULL,
      epoch INTEGER NOT NULL,created INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS bos_guest_active ON bos_guest_sessions(room,expires);
    CREATE TABLE IF NOT EXISTS bos_client_keys(
      room TEXT PRIMARY KEY REFERENCES bos_rooms(id),hash TEXT UNIQUE,updated TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS bos_invitations(
      hash TEXT PRIMARY KEY,room TEXT NOT NULL UNIQUE REFERENCES bos_rooms(id),
      issuer TEXT NOT NULL,epoch INTEGER NOT NULL,expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS bos_events(
      seq INTEGER PRIMARY KEY AUTOINCREMENT,room TEXT NOT NULL REFERENCES bos_rooms(id),
      visibility TEXT NOT NULL CHECK(visibility IN ('shared','staff')),author TEXT NOT NULL,
      side TEXT NOT NULL,label TEXT NOT NULL,kind TEXT NOT NULL,body TEXT NOT NULL,at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS bos_event_index ON bos_events(room,visibility,seq);
    CREATE INDEX IF NOT EXISTS bos_event_timeline ON bos_events(room,seq);
    CREATE INDEX IF NOT EXISTS bos_room_client_seq ON bos_events(room,seq DESC,kind) WHERE visibility='shared' AND side='client';
    CREATE INDEX IF NOT EXISTS bos_wait_rooms ON bos_rooms(workspace,suspended,id,lead);
    CREATE INDEX IF NOT EXISTS bos_wait_leads ON lg_leads(workspace_id,id,team_id,source_id,project_id,operator_id)
      WHERE is_test=0 AND duplicate_of IS NULL AND quality_status='valid';
    CREATE INDEX IF NOT EXISTS bos_wait_open ON bos_events(room,seq,at) WHERE visibility='shared' AND side='client' AND kind='message';
    CREATE INDEX IF NOT EXISTS bos_wait_end ON bos_events(room,seq) WHERE visibility='shared' AND side='staff'
      AND (kind IN ('message','proposed') OR (kind='stage' AND json_extract(body,'$.stage') IN ('closed','resolved')));
    CREATE INDEX IF NOT EXISTS bos_room_question ON bos_events(room,at) WHERE visibility='shared' AND side='client' AND kind='message';
    CREATE INDEX IF NOT EXISTS bos_room_answer ON bos_events(room,at) WHERE visibility='shared' AND side='staff' AND kind IN ('message','proposed');
    CREATE TABLE IF NOT EXISTS bos_reads(
      room TEXT NOT NULL,person TEXT NOT NULL,seq INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(room,person));
    CREATE TABLE IF NOT EXISTS bos_personal(
      room TEXT NOT NULL,person TEXT NOT NULL,revision INTEGER NOT NULL,
      body TEXT NOT NULL,updated TEXT NOT NULL,PRIMARY KEY(room,person));
    CREATE TABLE IF NOT EXISTS bos_appointments(
      room TEXT PRIMARY KEY REFERENCES bos_rooms(id),id TEXT NOT NULL UNIQUE,subject TEXT NOT NULL,
      minutes INTEGER NOT NULL,slots TEXT NOT NULL,starts TEXT,until TEXT NOT NULL,
      host TEXT NOT NULL,member TEXT NOT NULL,grant_rev INTEGER NOT NULL,role TEXT NOT NULL,
      app_role TEXT NOT NULL,revision INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS bos_visit_start ON bos_appointments(starts) WHERE starts IS NOT NULL;
    CREATE TABLE IF NOT EXISTS bos_decisions(
      id TEXT PRIMARY KEY,room TEXT NOT NULL REFERENCES bos_rooms(id),author TEXT NOT NULL,
      initiator TEXT NOT NULL,question TEXT NOT NULL,choices TEXT NOT NULL,choice INTEGER,reason TEXT,
      result TEXT,rate INTEGER,feedback TEXT,state TEXT NOT NULL,
      revision INTEGER NOT NULL,created TEXT NOT NULL,updated TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS bos_decision_index ON bos_decisions(room,state);
    CREATE TABLE IF NOT EXISTS bos_result_links(
      decision TEXT PRIMARY KEY REFERENCES bos_decisions(id),room TEXT NOT NULL REFERENCES bos_rooms(id),
      kind TEXT NOT NULL CHECK(kind IN ('meeting','document')),item TEXT NOT NULL,
      details TEXT NOT NULL,cancelled INTEGER NOT NULL DEFAULT 0);
    CREATE INDEX IF NOT EXISTS bos_result_links_by_item ON bos_result_links(room,kind,item);
    CREATE TABLE IF NOT EXISTS bos_result_feedback(
      decision TEXT NOT NULL REFERENCES bos_decisions(id),person TEXT NOT NULL,
      verdict TEXT NOT NULL CHECK(verdict IN ('helpful','improve')),updated TEXT NOT NULL,PRIMARY KEY(decision,person));
    CREATE TABLE IF NOT EXISTS bos_commands(
      principal TEXT NOT NULL,request_id TEXT NOT NULL,scope TEXT NOT NULL,digest TEXT NOT NULL,
      receipt TEXT NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(principal,request_id));
    CREATE INDEX IF NOT EXISTS bos_old_commands ON bos_commands(at);
    CREATE TABLE IF NOT EXISTS bos_doc_templates(
      id TEXT PRIMARY KEY,workspace TEXT NOT NULL,author TEXT NOT NULL,
      scope TEXT NOT NULL CHECK(scope IN ('mine','staff')),revision INTEGER NOT NULL,
      title TEXT NOT NULL,body TEXT NOT NULL,updated TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS bos_doc_template_seat ON bos_doc_templates(workspace,scope,author);
    CREATE TABLE IF NOT EXISTS bos_doc_drafts(
      room TEXT NOT NULL,owner TEXT NOT NULL,revision INTEGER NOT NULL,title TEXT NOT NULL,body TEXT NOT NULL,
      file TEXT,updated TEXT NOT NULL,PRIMARY KEY(room,owner));
    CREATE TABLE IF NOT EXISTS bos_files(
      id TEXT PRIMARY KEY,room TEXT NOT NULL,author TEXT NOT NULL,side TEXT NOT NULL,label TEXT NOT NULL,
      created TEXT NOT NULL,title TEXT NOT NULL,bytes INTEGER NOT NULL,hash TEXT NOT NULL,pages INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS bos_file_room ON bos_files(room,created);
    CREATE TABLE IF NOT EXISTS bos_pages(
      file TEXT NOT NULL REFERENCES bos_files(id),page INTEGER NOT NULL,content BLOB NOT NULL,
      PRIMARY KEY(file,page));
    CREATE TABLE IF NOT EXISTS bos_documents_issued(
      id TEXT PRIMARY KEY,room TEXT NOT NULL,revision INTEGER NOT NULL,author TEXT NOT NULL,
      issued TEXT NOT NULL,content TEXT NOT NULL,hash TEXT NOT NULL,status TEXT NOT NULL,receipt TEXT,
      UNIQUE(room,revision));
    CREATE UNIQUE INDEX IF NOT EXISTS bos_pending ON bos_documents_issued(room) WHERE status='pending';
    CREATE TABLE IF NOT EXISTS bos_seal(
      singleton INTEGER PRIMARY KEY CHECK(singleton=1),verify_key TEXT NOT NULL,signing_key TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS bos_practice_books(
      id TEXT PRIMARY KEY,person TEXT NOT NULL,label TEXT NOT NULL,cash INTEGER NOT NULL CHECK(cash>=0),
      fee INTEGER NOT NULL DEFAULT 0,slip INTEGER NOT NULL DEFAULT 0,revision INTEGER NOT NULL DEFAULT 1,
      created TEXT NOT NULL,UNIQUE(person,label));
    CREATE TABLE IF NOT EXISTS bos_practice_holdings(
      book TEXT NOT NULL REFERENCES bos_practice_books(id),symbol TEXT NOT NULL,
      units INTEGER NOT NULL CHECK(units>=0),basis INTEGER NOT NULL CHECK(basis>=0),PRIMARY KEY(book,symbol));
    CREATE TABLE IF NOT EXISTS bos_practice_orders(
      id TEXT PRIMARY KEY,book TEXT NOT NULL REFERENCES bos_practice_books(id),symbol TEXT NOT NULL,
      side TEXT NOT NULL,kind TEXT NOT NULL,units INTEGER NOT NULL,price INTEGER NOT NULL,reserve INTEGER NOT NULL,
      fee INTEGER NOT NULL,slip INTEGER NOT NULL,status TEXT NOT NULL,created TEXT NOT NULL,expires INTEGER NOT NULL,
      updated TEXT,fill INTEGER);
    CREATE INDEX IF NOT EXISTS bos_practice_pending ON bos_practice_orders(book,status);
    CREATE TABLE IF NOT EXISTS bos_practice_preferences(
      book TEXT NOT NULL REFERENCES bos_practice_books(id),symbol TEXT NOT NULL,watch INTEGER NOT NULL DEFAULT 0,
      scenario INTEGER,alert INTEGER,direction TEXT,hit TEXT,PRIMARY KEY(book,symbol));
    CREATE TABLE IF NOT EXISTS bos_paper_quotes(
      id TEXT PRIMARY KEY,book TEXT NOT NULL UNIQUE REFERENCES bos_practice_books(id),
      expires INTEGER NOT NULL,terms TEXT NOT NULL,revision INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS bos_practice_journal(
      seq INTEGER PRIMARY KEY AUTOINCREMENT,book TEXT NOT NULL REFERENCES bos_practice_books(id),
      operation TEXT NOT NULL,kind TEXT NOT NULL,symbol TEXT,units INTEGER NOT NULL,price INTEGER,
      delta INTEGER NOT NULL,basis INTEGER NOT NULL,capital INTEGER NOT NULL,gain INTEGER NOT NULL,fee INTEGER NOT NULL,
      balance INTEGER NOT NULL CHECK(balance>=0),created TEXT NOT NULL,
      UNIQUE(book,operation),CHECK(delta+basis+fee=capital+gain));
    CREATE INDEX IF NOT EXISTS bos_practice_entries ON bos_practice_journal(book,seq);
    CREATE TRIGGER IF NOT EXISTS bos_fixed_entries BEFORE UPDATE ON bos_practice_journal
      BEGIN SELECT RAISE(ABORT,'posted practice journal'); END;
    CREATE TRIGGER IF NOT EXISTS bos_fixed_history BEFORE DELETE ON bos_practice_journal
      BEGIN SELECT RAISE(ABORT,'posted practice journal'); END;
  `)
  careSchema(db)
  browseSchema(db)
}
