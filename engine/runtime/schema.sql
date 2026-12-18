CREATE TABLE corporation_import_receipts (
  installation INTEGER PRIMARY KEY CHECK(installation = 1),
  digest TEXT NOT NULL CHECK(length(digest) = 64),
  completed_at TEXT NOT NULL,
  validation INTEGER NOT NULL CHECK(validation = 1)
);
CREATE TABLE `lg_access_audit` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`action` text NOT NULL,
	`target_id` text NOT NULL,
	`data_json` text NOT NULL,
	`created_at` text NOT NULL
);
CREATE TABLE lg_ad_balance_changes (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL, node_id TEXT NOT NULL,
  buyer TEXT NOT NULL, buyer_key TEXT NOT NULL,
  currency TEXT NOT NULL, delta_minor INTEGER NOT NULL CHECK(delta_minor != 0),
  booked_on TEXT NOT NULL, reference TEXT NOT NULL, reference_key TEXT NOT NULL,
  request_id TEXT NOT NULL, payload TEXT NOT NULL, created_by TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE `lg_aios_runner_heartbeat` (
	`workspace_id` text PRIMARY KEY NOT NULL,
	`last_seen_at` text NOT NULL
);
CREATE TABLE `lg_client_handoff_links` (
	`workspace_id` text NOT NULL,
	`delivery_id` text NOT NULL,
	`lead_id` text NOT NULL,
	`client_id` text NOT NULL,
	`project_id` text NOT NULL,
	`source_id` text NOT NULL,
	`team_id` text NOT NULL,
	`digest` text,
	`revision` integer NOT NULL,
	`expires_at` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `delivery_id`)
);
CREATE TABLE `lg_contacts` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`first_name` text NOT NULL,
	`last_name` text NOT NULL,
	`phone` text NOT NULL,
	`email` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
CREATE TABLE `lg_core_action_log` (
	`workspace_id` text NOT NULL,
	`run_id` text NOT NULL,
	`phase` text NOT NULL,
	`actor_id` text NOT NULL,
	`actor_name` text NOT NULL,
	`app_role` text NOT NULL,
	`channel` text NOT NULL,
	`operation` text NOT NULL,
	`http_status` integer,
	`created_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `run_id`, `phase`)
);
CREATE TABLE `lg_core_budget_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`plan_id` text NOT NULL,
	`version` integer NOT NULL,
	`title` text NOT NULL,
	`status` text NOT NULL,
	`action` text NOT NULL,
	`node_id` text,
	`project_id` text,
	`source_id` text,
	`start_date` text,
	`end_date` text,
	`currency` text,
	`revenue` integer,
	`media` integer,
	`expense` integer,
	`accrued` integer,
	`assumptions` text NOT NULL,
	`decision_note` text NOT NULL,
	`actor_id` text NOT NULL,
	`actor_role` text NOT NULL,
	`request_id` text NOT NULL,
	`request_hash` text NOT NULL,
	`created_at` text NOT NULL,
	CONSTRAINT "lg_budget_status" CHECK("lg_core_budget_versions"."status" IN ('draft','submitted','approved')),
	CONSTRAINT "lg_budget_version_positive" CHECK("lg_core_budget_versions"."version">0)
);
CREATE TABLE `lg_core_comms_drafts` (
	`workspace_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`scope` text NOT NULL,
	`revision` integer NOT NULL,
	`recipient_id` text,
	`recipient_revision` integer,
	`thread_id` text,
	`subject` text NOT NULL,
	`body` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `actor_id`, `scope`)
);
CREATE TABLE `lg_core_comms_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`kind` text NOT NULL,
	`thread_id` text NOT NULL,
	`sender_id` text NOT NULL,
	`sender_revision` integer NOT NULL,
	`recipient_id` text NOT NULL,
	`recipient_revision` integer NOT NULL,
	`actor_id` text NOT NULL,
	`request_id` text NOT NULL,
	`fingerprint` text NOT NULL,
	`subject` text,
	`body` text NOT NULL,
	`created_at` text NOT NULL,
	`read_at` text
, `reply` text, `search_text` text, `revision` integer DEFAULT 1 NOT NULL, `edited_at` text, `removed_at` text, `attachment` text);
CREATE TABLE `lg_core_control_runs` (
	`workspace_id` text NOT NULL,
	`day` text NOT NULL,
	`actor_id` text NOT NULL,
	`created_at` text NOT NULL,
	`summary_json` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `day`)
);
CREATE TABLE `lg_core_conversations` (
	`workspace_id` text NOT NULL,
	`user_id` text NOT NULL,
	`request_id` text NOT NULL,
	`prompt` text NOT NULL,
	`reply` text,
	`created_at` text NOT NULL,
	`answered_at` text, `access_scope` text, `context` text, `intent` text, `locale` text, `reply_source` text, `automation_job` text, `automation_state` text, `automation_member` text, `automation_role` text, `automation_grants` text, `automation_expires` text, `automation_lease` text, `automation_until` text, `automation_facts` text, `automation_attempts` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`workspace_id`, `user_id`, `request_id`)
);
CREATE TABLE `lg_core_directions` (
	`workspace_id` text NOT NULL,
	`revision` integer NOT NULL,
	`goal_id` text NOT NULL,
	`selected_by` text NOT NULL,
	`selected_at` text NOT NULL
);
CREATE TABLE `lg_core_form_requests` (
	`workspace_id` text NOT NULL,
	`page_id` text NOT NULL,
	`id` text NOT NULL,
	`bucket` text NOT NULL,
	`accepted_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `page_id`, `id`)
);
CREATE TABLE `lg_core_goal_changes` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`goal_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`request_id` text NOT NULL,
	`payload_hash` text NOT NULL,
	`revision` integer NOT NULL,
	`stage` text NOT NULL,
	`title` text NOT NULL,
	`outcome` text NOT NULL,
	`completion_note` text NOT NULL,
	`created_at` text NOT NULL
);
CREATE TABLE `lg_core_goals` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`node_id` text NOT NULL,
	`title` text NOT NULL,
	`outcome` text NOT NULL,
	`stage` text NOT NULL,
	`completion_note` text DEFAULT '' NOT NULL,
	`revision` integer NOT NULL,
	`mutation_id` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
, `content_revision` integer DEFAULT 1 NOT NULL);
CREATE TABLE `lg_core_handoffs` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`subject_id` text NOT NULL,
	`sender_id` text NOT NULL,
	`recipient_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`channel` text NOT NULL,
	`code` text NOT NULL,
	`reply_to` text,
	`request_id` text NOT NULL,
	`created_at` text NOT NULL
);
CREATE TABLE `lg_core_inbox_snoozes` (
	`workspace_id` text NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`entity_id` text NOT NULL,
	`revision` text NOT NULL,
	`wake_at` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `user_id`, `kind`, `entity_id`)
);
CREATE TABLE `lg_core_likes` (
	`workspace_id` text NOT NULL,
	`post_id` text NOT NULL,
	`user_id` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `post_id`, `user_id`)
);
CREATE TABLE lg_core_node_projects (
  workspace_id TEXT NOT NULL, project_id TEXT NOT NULL, node_id TEXT NOT NULL, mutation_id TEXT,
  PRIMARY KEY (workspace_id,project_id)
);
CREATE TABLE `lg_core_node_work` (
	`workspace_id` text NOT NULL,
	`author_id` text NOT NULL,
	`project_id` text NOT NULL,
	`scope_key` text NOT NULL,
	`id` text NOT NULL,
	`private_note` text NOT NULL,
	`team_update` text NOT NULL,
	`revision` integer NOT NULL,
	`post_id` text,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `author_id`, `project_id`, `scope_key`, `id`)
);
CREATE TABLE `lg_core_node_work_receipts` (
	`workspace_id` text NOT NULL,
	`author_id` text NOT NULL,
	`request_id` text NOT NULL,
	`scope_key` text NOT NULL,
	`payload_hash` text NOT NULL,
	`nonce` text NOT NULL,
	`draft_id` text NOT NULL,
	`revision` integer NOT NULL,
	`post_id` text,
	PRIMARY KEY(`workspace_id`, `author_id`, `request_id`)
);
CREATE TABLE lg_core_nodes (
  workspace_id TEXT NOT NULL, id TEXT NOT NULL, parent_id TEXT, title TEXT NOT NULL, mutation_id TEXT,
  PRIMARY KEY (workspace_id,id)
);
CREATE TABLE `lg_core_onboarding_events` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`principal_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`scope_key` text NOT NULL,
	`step` text NOT NULL,
	`goal_revision` integer,
	`created_at` text NOT NULL
);
CREATE TABLE `lg_core_owner_decisions` (
	`workspace_id` text NOT NULL,
	`owner_id` text NOT NULL,
	`id` text NOT NULL,
	`kind` text NOT NULL,
	`state` text NOT NULL,
	`digest` text NOT NULL,
	`sealed` text,
	`expires_at` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `owner_id`, `id`)
);
CREATE TABLE `lg_core_pages` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`project_id` text NOT NULL,
	`slug` text NOT NULL,
	`draft` text NOT NULL,
	`live` text,
	`revision` integer NOT NULL,
	`published_revision` integer,
	`updated_at` text NOT NULL
);
CREATE TABLE `lg_core_payment_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`plan_id` text NOT NULL,
	`revision` integer NOT NULL,
	`action` text NOT NULL,
	`state` text NOT NULL,
	`title` text NOT NULL,
	`node_id` text NOT NULL,
	`category` text NOT NULL,
	`amount_minor` integer NOT NULL,
	`currency` text NOT NULL,
	`due_from` text NOT NULL,
	`due_to` text NOT NULL,
	`note` text NOT NULL,
	`entry_id` text,
	`reversed_entry_id` text,
	`reason` text NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	`request_id` text NOT NULL,
	`request_hash` text NOT NULL,
	CONSTRAINT "lg_payment_values" CHECK("lg_core_payment_versions"."revision" >= 1 AND "lg_core_payment_versions"."amount_minor" > 0 AND "lg_core_payment_versions"."due_from" <= "lg_core_payment_versions"."due_to"),
	CONSTRAINT "lg_payment_state" CHECK("lg_core_payment_versions"."state" IN ('planned','recorded','cancelled')),
	CONSTRAINT "lg_payment_category" CHECK("lg_core_payment_versions"."category" IN ('payroll','media','other'))
);
CREATE TABLE lg_core_plan_changes (
  id TEXT PRIMARY KEY NOT NULL, workspace_id TEXT NOT NULL, actor_id TEXT NOT NULL, request_id TEXT NOT NULL,
  payload_hash TEXT NOT NULL, node_id TEXT NOT NULL, entity_id TEXT NOT NULL, kind TEXT NOT NULL,
  title TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE lg_core_plan_entries (
  id TEXT PRIMARY KEY NOT NULL, workspace_id TEXT NOT NULL, node_id TEXT NOT NULL, kind TEXT NOT NULL,
  title TEXT NOT NULL, body TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL, sprint_id TEXT,
  assignee_id TEXT NOT NULL, status TEXT NOT NULL, progress TEXT NOT NULL, revision INTEGER NOT NULL,
  mutation_id TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
, `goal_id` text, `clickup_source` text);
CREATE TABLE `lg_core_posts` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`project_id` text NOT NULL,
	`parent_id` text,
	`author_id` text NOT NULL,
	`author` text NOT NULL,
	`body` text NOT NULL,
	`at` text NOT NULL
, `page_id` text, `campaign_json` text);
CREATE TABLE `lg_core_read_receipts` (
	`workspace_id` text NOT NULL,
	`user_id` text NOT NULL,
	`event_key` text NOT NULL,
	`read_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `user_id`, `event_key`)
);
CREATE TABLE `lg_core_shared_mail_connections` (
	`workspace_id` text PRIMARY KEY NOT NULL,
	`binding` text NOT NULL,
	`mailbox` text NOT NULL,
	`delegate` text NOT NULL,
	`tenant` text NOT NULL,
	`client_id` text NOT NULL,
	`token_cipher` text NOT NULL,
	`connected_at` text NOT NULL,
	`connected_by` text NOT NULL
);
CREATE TABLE `lg_core_shared_mail_drafts` (
	`workspace_id` text NOT NULL,
	`binding` text NOT NULL,
	`id` text NOT NULL,
	`created_by` text NOT NULL,
	`recipient` text NOT NULL,
	`subject` text NOT NULL,
	`body` text NOT NULL,
	`reply_id` text,
	`status` text NOT NULL,
	`revision` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`sent_at` text,
	`provider_id` text,
	PRIMARY KEY(`workspace_id`, `binding`, `id`)
);
CREATE TABLE `lg_core_shared_mail_oauth` (
	`state_hash` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`mailbox` text NOT NULL,
	`expected_binding` text,
	`verifier_cipher` text NOT NULL,
	`redirect_uri` text NOT NULL,
	`expires_at` integer NOT NULL
);
CREATE TABLE lg_corporate_cash_movements (
  workspace_id TEXT NOT NULL,
  receipt TEXT NOT NULL,
  booked_on TEXT NOT NULL,
  currency TEXT NOT NULL CHECK(length(currency) = 3),
  delta_minor INTEGER NOT NULL CHECK(typeof(delta_minor) = 'integer' AND delta_minor != 0),
  confirmed_by TEXT NOT NULL,
  PRIMARY KEY (workspace_id, receipt)
);
CREATE TABLE `lg_dot_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`owner_user_id` text NOT NULL,
	`request_id` text NOT NULL,
	`payload_hash` text NOT NULL,
	`title` text NOT NULL,
	`prompt` text NOT NULL,
	`status` text NOT NULL,
	`result_text` text,
	`failure_reason` text,
	`claimed_by` text,
	`claim_token_hash` text,
	`lease_expires_at` text,
	`attempts` integer DEFAULT 0 NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
, `automatic` integer DEFAULT 0 NOT NULL);
CREATE TABLE `lg_dot_settings` (
	`workspace_id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`language` text NOT NULL,
	`instructions` text NOT NULL,
	`enabled` integer NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`updated_at` text NOT NULL,
	`updated_by` text NOT NULL
);
CREATE TABLE `lg_field_job_links` (
	`workspace_id` text NOT NULL,
	`job_id` text NOT NULL,
	`worker_key` text NOT NULL,
	`digest` text,
	`expires_at` text NOT NULL,
	`revision` integer NOT NULL,
	`updated_at` text NOT NULL,
	`updated_by` text NOT NULL,
	`whatsapp_state` text,
	PRIMARY KEY(`workspace_id`, `job_id`)
);
CREATE TABLE `lg_members` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`email` text NOT NULL,
	`name` text NOT NULL,
	`app_role` text NOT NULL,
	`status` text NOT NULL,
	`user_id` text,
	`project_ids_json` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`last_mutation_id` text,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
, `chatgpt_email` text, `chatgpt_subject` text);
CREATE TABLE `lg_ops_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`request_id` text NOT NULL,
	`created_by` text NOT NULL,
	`action` text NOT NULL,
	`payload_hash` text NOT NULL,
	`target_id` text NOT NULL,
	`created_at` text NOT NULL
);
CREATE TABLE `lg_owner_chatgpt_identity` (
	`workspace_id` text NOT NULL,
	`email` text NOT NULL,
	`subject` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `email`)
);
CREATE TABLE `lg_password_attempts` (
	`bucket` text PRIMARY KEY NOT NULL,
	`hits` integer NOT NULL,
	`expires_at` integer NOT NULL
);
CREATE TABLE `lg_password_credentials` (
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`login` text NOT NULL,
	`salt` text NOT NULL,
	`verifier` text NOT NULL,
	`version` text NOT NULL,
	`owner_email` text,
	`owner_user_id` text,
	PRIMARY KEY(`workspace_id`, `member_id`)
);
CREATE TABLE `lg_password_sessions` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`version` text NOT NULL,
	`expires_at` integer NOT NULL
);
CREATE TABLE `lg_projects` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`name` text NOT NULL,
	`niche` text NOT NULL,
	`active` integer NOT NULL,
	`qualification_json` text NOT NULL,
	`duplicate_window_days` integer NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
CREATE TABLE `lg_properties` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`zip` text NOT NULL,
	`address` text NOT NULL,
	`normalized_address` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
CREATE TABLE `lg_sales_results` (
	`workspace_id` text NOT NULL,
	`lead_id` text NOT NULL,
	`meeting` text NOT NULL,
	`feedback` text NOT NULL,
	`currency` text NOT NULL,
	`quote_minor` integer,
	`estimate_cost_minor` integer,
	`collected_minor` integer,
	`final_price_minor` integer,
	`actual_cost_minor` integer,
	`revision` integer NOT NULL,
	`updated_by` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `lead_id`)
);
CREATE TABLE `lg_sales_routing` (
	`workspace_id` text NOT NULL,
	`project_id` text NOT NULL,
	`member_id` text,
	`revision` integer NOT NULL,
	PRIMARY KEY(`workspace_id`, `project_id`)
);
CREATE TABLE `lg_staff_display_preferences` (
	`workspace_id` text NOT NULL,
	`user_id` text NOT NULL,
	`theme` text DEFAULT 'dark' NOT NULL,
	`tour_role` text,
	`tour_version` integer DEFAULT 0 NOT NULL,
	`tour_state` text,
	PRIMARY KEY(`workspace_id`, `user_id`)
);
CREATE TABLE `lg_symbiotic_advice` (
	`case_id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`brief` text NOT NULL,
	`base_revision` integer NOT NULL,
	`actor_id` text NOT NULL,
	`issued_at` text NOT NULL
);
CREATE TABLE `lg_symbiotic_cases` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`kind` text NOT NULL,
	`source_id` text NOT NULL,
	`source_due` text NOT NULL,
	`assignee_id` text NOT NULL,
	`node_id` text NOT NULL,
	`opened_day` text NOT NULL,
	`opened_at` text NOT NULL,
	`opened_run` text NOT NULL,
	`cleared_at` text,
	`cleared_run` text
);
CREATE TABLE `lg_symbiotic_control` (
	`workspace_id` text PRIMARY KEY NOT NULL,
	`enabled` integer DEFAULT 1 NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`last_run_at` text
);
CREATE TABLE `lg_teams` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`name` text NOT NULL,
	`active` integer NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
CREATE TABLE `lg_technical_tools` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`name` text NOT NULL,
	`category` text NOT NULL,
	`url` text NOT NULL,
	`description` text NOT NULL,
	`active` integer NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`last_mutation_id` text,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
CREATE TABLE `lg_visit_drafts` (
	`workspace_id` text NOT NULL,
	`lead_id` text NOT NULL,
	`details_json` text NOT NULL,
	`revision` integer NOT NULL,
	`updated_by` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `lead_id`)
);
CREATE TABLE platinum_audit(id INTEGER PRIMARY KEY,project_id TEXT NOT NULL,actor_id TEXT NOT NULL,request_id TEXT,action TEXT NOT NULL,revision INTEGER NOT NULL,recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE platinum_members(project_id TEXT NOT NULL,actor_id TEXT NOT NULL,role TEXT NOT NULL,changed_by TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 1, PRIMARY KEY(project_id,actor_id));
CREATE TABLE platinum_projects(project_id TEXT PRIMARY KEY,version INTEGER NOT NULL,payload TEXT NOT NULL,last_actor TEXT NOT NULL,last_request TEXT NOT NULL,last_command TEXT NOT NULL);
CREATE TABLE platinum_tickets(ticket TEXT PRIMARY KEY,actor_id TEXT NOT NULL,project_id TEXT NOT NULL,payload TEXT NOT NULL,expires_at INTEGER NOT NULL);
CREATE TABLE `lg_clients` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`project_id` text NOT NULL,
	`name` text NOT NULL,
	`zip_codes_json` text NOT NULL,
	`daily_cap` integer NOT NULL,
	`hourly_cap` integer NOT NULL,
	`timezone` text NOT NULL,
	`working_hours_json` text NOT NULL,
	`priority` integer NOT NULL,
	`active` integer NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `lg_projects`(`id`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE `lg_operator_grants` (
	`workspace_id` text NOT NULL,
	`user_id` text NOT NULL,
	`project_id` text NOT NULL,
	`active` integer NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `lg_projects`(`id`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE `lg_phone_groups` (
	`workspace_id` text NOT NULL,
	`project_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	PRIMARY KEY(`workspace_id`, `project_id`),
	FOREIGN KEY (`workspace_id`,`provider_id`) REFERENCES `lg_phone_providers`(`workspace_id`,`id`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE `lg_phone_lines` (
	`workspace_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`extension` text NOT NULL,
	`project_id` text NOT NULL,
	`user_id` text,
	`enabled` integer DEFAULT 1 NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	PRIMARY KEY(`workspace_id`, `provider_id`, `extension`),
	FOREIGN KEY (`workspace_id`,`provider_id`) REFERENCES `lg_phone_providers`(`workspace_id`,`id`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE `lg_phone_snapshots` (
	`workspace_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`observed_at` integer NOT NULL,
	`lines_json` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `provider_id`),
	FOREIGN KEY (`workspace_id`,`provider_id`) REFERENCES `lg_phone_providers`(`workspace_id`,`id`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE `lg_sources` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`project_id` text NOT NULL,
	`team_id` text NOT NULL,
	`name` text NOT NULL,
	`mode` text NOT NULL,
	`zip_codes_json` text NOT NULL,
	`active` integer NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `lg_projects`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`team_id`) REFERENCES `lg_teams`(`id`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE `lg_team_dot_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`request_id` text NOT NULL,
	`recipient_member_id` text NOT NULL,
	`created_by` text NOT NULL,
	`title` text NOT NULL,
	`instruction` text NOT NULL,
	`status` text DEFAULT 'queued' NOT NULL,
	`result` text,
	`revision` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`completed_at` text,
	FOREIGN KEY (`recipient_member_id`) REFERENCES `lg_members`(`id`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE lg_core_finance_entries (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL,
  node_id TEXT,
  project_id TEXT REFERENCES lg_projects(id),
  source_id TEXT REFERENCES lg_sources(id),
  kind TEXT NOT NULL CHECK(kind IN ('revenue','media_spend','expense','accrual','settlement')),
  amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
  currency TEXT NOT NULL CHECK(length(currency) = 3),
  booked_on TEXT NOT NULL,
  reference TEXT NOT NULL,
  reference_key TEXT NOT NULL,
  accrual_id TEXT REFERENCES lg_core_finance_entries(id),
  request_id TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  CHECK(node_id IS NULL OR project_id IS NULL),
  CHECK(source_id IS NULL OR project_id IS NOT NULL),
  CHECK(kind NOT IN ('media_spend','accrual','settlement') OR source_id IS NOT NULL),
  CHECK((kind = 'settlement') = (accrual_id IS NOT NULL))
);
CREATE TABLE lg_core_materials (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL,
  source_id TEXT NOT NULL REFERENCES lg_sources(id),
  name TEXT NOT NULL, channel TEXT NOT NULL, kind TEXT NOT NULL,
  asset_url TEXT NOT NULL, ad_copy TEXT NOT NULL, creative_key TEXT NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT NOT NULL, last_mutation_id TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE `lg_event_destinations` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`name` text NOT NULL,
	`scope_type` text NOT NULL,
	`project_id` text NOT NULL,
	`source_id` text,
	`client_id` text,
	`endpoint` text NOT NULL,
	`events_json` text NOT NULL,
	`secret_ciphertext` text NOT NULL,
	`active` integer DEFAULT 0 NOT NULL,
	`retry_safe` integer DEFAULT 0 NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`created_by` text NOT NULL,
	`creator_member_id` text,
	`creator_revision` integer,
	`last_mutation_id` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `lg_projects`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`source_id`) REFERENCES `lg_sources`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`client_id`) REFERENCES `lg_clients`(`id`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE `lg_intake_keys` (
	`workspace_id` text NOT NULL,
	`source_id` text NOT NULL,
	`key_hash` text NOT NULL,
	`key_suffix` text NOT NULL,
	`active` integer DEFAULT 1 NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `source_id`),
	FOREIGN KEY (`source_id`) REFERENCES `lg_sources`(`id`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE `lg_leads` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`project_id` text NOT NULL,
	`team_id` text NOT NULL,
	`source_id` text NOT NULL,
	`contact_id` text NOT NULL,
	`property_id` text NOT NULL,
	`external_id` text NOT NULL,
	`payload_hash` text NOT NULL,
	`first_name` text NOT NULL,
	`last_name` text NOT NULL,
	`phone` text NOT NULL,
	`email` text,
	`zip` text NOT NULL,
	`address` text NOT NULL,
	`normalized_address` text NOT NULL,
	`campaign` text NOT NULL,
	`creative` text NOT NULL,
	`subid` text NOT NULL,
	`quality_status` text NOT NULL,
	`quality_reason` text,
	`duplicate_of` text,
	`confirmation_status` text NOT NULL,
	`operator_id` text,
	`answers_json` text DEFAULT '{}' NOT NULL,
	`callback_at` text,
	`first_call_at` text,
	`is_test` integer NOT NULL,
	`cost_minor` integer,
	`currency` text NOT NULL,
	`consent_allowed` integer NOT NULL,
	`consent_json` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`last_mutation_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL, `submission_key` text DEFAULT '' NOT NULL, `questionnaire_count` integer DEFAULT 0 NOT NULL, facebook_form_id text,
	FOREIGN KEY (`project_id`) REFERENCES `lg_projects`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`team_id`) REFERENCES `lg_teams`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`source_id`) REFERENCES `lg_sources`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`contact_id`) REFERENCES `lg_contacts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`property_id`) REFERENCES `lg_properties`(`id`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE "lg_ops_partners" (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`project_id` text NOT NULL,
	`affiliate_member_id` text NOT NULL,
	`manager_member_id` text,
	`team_id` text NOT NULL,
	`source_id` text NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `lg_projects`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`affiliate_member_id`) REFERENCES `lg_members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`manager_member_id`) REFERENCES `lg_members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`team_id`) REFERENCES `lg_teams`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`source_id`) REFERENCES `lg_sources`(`id`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE `lg_spend` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`project_id` text NOT NULL,
	`source_id` text,
	`request_id` text NOT NULL,
	`payload_hash` text NOT NULL,
	`amount_minor` integer NOT NULL,
	`currency` text NOT NULL,
	`occurred_at` text NOT NULL,
	`note` text NOT NULL,
	`created_at` text NOT NULL, `buyer_cabinet` text, `buyer_funding_id` text, `buyer_report_day` text, `buyer_report_label` text, `buyer_revision` integer, `buyer_recorded_by` text,
	FOREIGN KEY (`project_id`) REFERENCES `lg_projects`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`source_id`) REFERENCES `lg_sources`(`id`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE `lg_calls` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`lead_id` text NOT NULL,
	`operator_id` text NOT NULL,
	`request_id` text NOT NULL,
	`payload_hash` text NOT NULL,
	`outcome` text NOT NULL,
	`duration_seconds` integer NOT NULL,
	`note` text NOT NULL,
	`occurred_at` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`lead_id`) REFERENCES `lg_leads`(`id`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE `lg_deliveries` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`lead_id` text NOT NULL,
	`client_id` text NOT NULL,
	`project_id` text NOT NULL,
	`state` text NOT NULL,
	`outcome` text,
	`outcome_at` text,
	`reason` text,
	`accepted_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`lead_id`) REFERENCES `lg_leads`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`client_id`) REFERENCES `lg_clients`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`project_id`) REFERENCES `lg_projects`(`id`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE `lg_events` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`lead_id` text NOT NULL,
	`type` text NOT NULL,
	`data_json` text NOT NULL,
	`actor_id` text NOT NULL,
	`occurred_at` text NOT NULL,
	FOREIGN KEY (`lead_id`) REFERENCES `lg_leads`(`id`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE "lg_field_jobs" (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`lead_id` text NOT NULL,
	`project_id` text NOT NULL,
	`worker_member_id` text,
	`external_worker_name` text,
	`order_json` text,
	`title` text NOT NULL,
	`location` text NOT NULL,
	`status` text DEFAULT 'assigned' NOT NULL,
	`report` text DEFAULT '' NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`completed_at` text,
	FOREIGN KEY (`lead_id`) REFERENCES `lg_leads`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`project_id`) REFERENCES `lg_projects`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`worker_member_id`) REFERENCES `lg_members`(`id`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE `lg_lead_comments` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`lead_id` text NOT NULL,
	`request_id` text NOT NULL,
	`payload_hash` text NOT NULL,
	`body` text NOT NULL,
	`author_id` text NOT NULL,
	`author_name` text NOT NULL,
	`created_at` text NOT NULL, audience TEXT NOT NULL DEFAULT 'internal'
  CHECK (audience IN ('internal','worker','buyer','shared')),
	FOREIGN KEY (`lead_id`) REFERENCES `lg_leads`(`id`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE `lg_lead_questionnaires` (
	`lead_id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`form_id` text NOT NULL,
	`questionnaire_json` text NOT NULL,
	FOREIGN KEY (`lead_id`) REFERENCES `lg_leads`(`id`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE `lg_lead_tags` (
	`workspace_id` text NOT NULL,
	`lead_id` text NOT NULL,
	`tag` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`lead_id`) REFERENCES `lg_leads`(`id`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE `lg_outbound_events` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`lead_id` text NOT NULL,
	`project_id` text NOT NULL,
	`source_id` text NOT NULL,
	`team_id` text NOT NULL,
	`client_id` text,
	`type` text NOT NULL,
	`payload_json` text NOT NULL,
	`attribution_json` text NOT NULL,
	`occurred_at` text NOT NULL,
	FOREIGN KEY (`lead_id`) REFERENCES `lg_leads`(`id`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE `lg_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`lead_id` text NOT NULL,
	`request_id` text NOT NULL,
	`kind` text NOT NULL,
	`payload_hash` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`lead_id`) REFERENCES `lg_leads`(`id`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE `lg_event_queue` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`destination_id` text NOT NULL,
	`event_id` text NOT NULL,
	`destination_revision` integer NOT NULL,
	`state` text DEFAULT 'queued' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`next_attempt_at` text NOT NULL,
	`lease_token` text,
	`lease_expires_at` text,
	`http_status` integer,
	`error_code` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`destination_id`) REFERENCES `lg_event_destinations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`event_id`) REFERENCES `lg_outbound_events`(`id`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE `lg_feedback` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`delivery_id` text NOT NULL,
	`client_id` text NOT NULL,
	`event_id` text NOT NULL,
	`payload_hash` text NOT NULL,
	`status` text NOT NULL,
	`reason` text,
	`amount_minor` integer,
	`currency` text,
	`occurred_at` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`delivery_id`) REFERENCES `lg_deliveries`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`client_id`) REFERENCES `lg_clients`(`id`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE `lg_event_attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`queue_id` text NOT NULL,
	`attempt` integer NOT NULL,
	`lease_token` text NOT NULL,
	`state` text NOT NULL,
	`http_status` integer,
	`error_code` text,
	`started_at` text NOT NULL,
	`finished_at` text,
	FOREIGN KEY (`queue_id`) REFERENCES `lg_event_queue`(`id`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE `lg_mobile_dot_grants` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text NOT NULL,
	`credential_version` text NOT NULL,
	`member_revision` integer,
	`origin` text NOT NULL,
	`subject_hash` text NOT NULL,
	`created_at` text NOT NULL
);
CREATE TABLE `lg_mobile_dot_pairing` (
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text NOT NULL,
	`credential_version` text NOT NULL,
	`member_revision` integer,
	`origin` text NOT NULL,
	`purpose` text NOT NULL,
	`code_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	PRIMARY KEY(`workspace_id`, `member_id`),
	CONSTRAINT "mobile_pairing_purpose" CHECK("lg_mobile_dot_pairing"."purpose" IN ('code','site_owner'))
);
CREATE TABLE `corp_vault_audit` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`channel` text NOT NULL,
	`event` text NOT NULL,
	`entry_id` text NOT NULL,
	`revision` integer NOT NULL,
	`recorded_at` text NOT NULL,
	CONSTRAINT "vault_channels" CHECK("corp_vault_audit"."channel" IN ('owner','dot')),
	CONSTRAINT "vault_events" CHECK("corp_vault_audit"."event" IN ('create','update','reveal'))
);
CREATE TABLE `corp_vault_entries` (
	`workspace_id` text NOT NULL,
	`id` text NOT NULL,
	`revision` integer NOT NULL,
	`key_version` integer NOT NULL,
	`label_box` text NOT NULL,
	`value_box` text NOT NULL,
	`write_id` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `id`),
	CONSTRAINT "vault_revision" CHECK("corp_vault_entries"."revision" > 0),
	CONSTRAINT "vault_key_version" CHECK("corp_vault_entries"."key_version" > 0)
);
CREATE TABLE `corporation_usage_days` (
	`workspace_id` text NOT NULL,
	`subject_key` text NOT NULL,
	`day` text NOT NULL,
	`workflow` text NOT NULL,
	`saved` integer DEFAULT 0 NOT NULL,
	`invalid` integer DEFAULT 0 NOT NULL,
	`conflict` integer DEFAULT 0 NOT NULL,
	`unavailable` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`workspace_id`, `subject_key`, `day`, `workflow`),
	FOREIGN KEY (`workspace_id`,`subject_key`) REFERENCES `corporation_usage_preferences`(`workspace_id`,`subject_key`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "corporation_usage_workflow" CHECK("corporation_usage_days"."workflow" IN ('planning','goals','handoffs')),
	CONSTRAINT "corporation_usage_saved" CHECK("corporation_usage_days"."saved" >= 0),
	CONSTRAINT "corporation_usage_invalid" CHECK("corporation_usage_days"."invalid" >= 0),
	CONSTRAINT "corporation_usage_conflict" CHECK("corporation_usage_days"."conflict" >= 0),
	CONSTRAINT "corporation_usage_unavailable" CHECK("corporation_usage_days"."unavailable" >= 0)
);
CREATE TABLE `corporation_usage_preferences` (
	`workspace_id` text NOT NULL,
	`subject_key` text NOT NULL,
	`consent` integer NOT NULL,
	`shortcut` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `subject_key`),
	CONSTRAINT "corporation_usage_consent" CHECK("corporation_usage_preferences"."consent" IN (0,1)),
	CONSTRAINT "corporation_usage_shortcut" CHECK("corporation_usage_preferences"."shortcut" IN ('automatic','planning','goals','handoffs','hidden'))
);
CREATE TABLE `lg_clickup_sync_state` (
	`workspace_id` text NOT NULL,
	`list_id` text NOT NULL,
	`next_page` integer DEFAULT 0 NOT NULL,
	`generation` text DEFAULT '' NOT NULL,
	`lease_until` integer DEFAULT 0 NOT NULL,
	`completed_at` text, `attempted_at` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`workspace_id`, `list_id`)
);
CREATE TABLE lg_phone_providers (
  workspace_id text NOT NULL,
  id text NOT NULL,
  name text NOT NULL,
  domain text NOT NULL,
  wss text,
  kind text NOT NULL,
  enabled integer DEFAULT 1 NOT NULL,
  revision integer DEFAULT 1 NOT NULL,
  PRIMARY KEY (workspace_id, id),
  CONSTRAINT lg_phone_provider_kind CHECK(kind IN ('sip','voicemom','twilio'))
);
CREATE TABLE `lg_garage_campaigns` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`buyer_member_id` text NOT NULL,
	`source_id` text NOT NULL,
	`name` text NOT NULL,
	`hostname` text NOT NULL,
	`variant` text NOT NULL,
	`google_ads_destination` text,
	`meta_pixel_id` text,
	`revision` integer DEFAULT 1 NOT NULL, `qualified_value_cents` integer, `archived_at` text, `chatgpt_pixel_id` text, `landing_variants` text, `rotation_cursor` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`hostname`) REFERENCES `lg_garage_domains`(`hostname`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE `lg_garage_domains` (
	`hostname` text PRIMARY KEY NOT NULL,
	`active` integer DEFAULT 1 NOT NULL
, `workspace_id` text DEFAULT 'leadgen-sites-v1' NOT NULL, `revision` integer DEFAULT 1 NOT NULL);
CREATE TABLE `lg_garage_lead_conversions` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`lead_id` text NOT NULL,
	`campaign_id` text NOT NULL,
	`source_id` text NOT NULL,
	`provider` text NOT NULL,
	`destination` text NOT NULL,
	`landing_origin` text NOT NULL,
	`click_kind` text NOT NULL,
	`click_id` text NOT NULL,
	`captured_at` text NOT NULL,
	`confirmed_at` text,
	`state` text DEFAULT 'awaiting_confirmation' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`next_attempt_at` text,
	`lease_token` text,
	`lease_until` text,
	`receipt_id` text,
	`sent_at` text,
	`last_error` text
, `first_attempt_at` text, `qualified_value_cents` integer, `event_stage` text DEFAULT 'legacy_qualification' NOT NULL, `submitted_at` text);
CREATE TABLE `lg_garage_browser_conversions` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`page_id` text NOT NULL,
	`submission_id` text NOT NULL,
	`lead_id` text NOT NULL,
	`landing_origin` text NOT NULL,
	`created_at` text NOT NULL,
	`expires_at` text NOT NULL,
	`confirmed_at` text,
	`state` text DEFAULT 'pending' NOT NULL
, `qualified_value_cents` integer, `google_ads_destination` text, `chatgpt_pixel_id` text);
CREATE TABLE `lg_garage_campaign_credentials` (
	`workspace_id` text NOT NULL,
	`campaign_id` text NOT NULL,
	`source_id` text NOT NULL,
	`provider` text NOT NULL,
	`destination` text NOT NULL,
	`binding` text NOT NULL,
	`secret_ciphertext` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `campaign_id`, `source_id`, `provider`, `destination`)
);
CREATE TABLE `lg_garage_analytics_coverage` (
	`workspace_id` text PRIMARY KEY NOT NULL,
	`started_at` text NOT NULL
);
CREATE TABLE `lg_garage_campaign_leads` (
	`workspace_id` text NOT NULL,
	`lead_id` text NOT NULL,
	`campaign_id` text NOT NULL,
	`submitted_at` text NOT NULL,
	`confirmed_at` text, `landing_variant` text,
	PRIMARY KEY(`workspace_id`, `lead_id`)
);
CREATE TABLE `lg_garage_campaign_visits` (
	`workspace_id` text NOT NULL,
	`campaign_id` text NOT NULL,
	`visit_id` text NOT NULL,
	`visited_at` text NOT NULL,
	`utm_source` text,
	`utm_medium` text,
	`utm_content` text,
	`device` text NOT NULL, `landing_variant` text,
	PRIMARY KEY(`workspace_id`, `campaign_id`, `visit_id`)
);
CREATE TABLE `lg_buyer_channel_members` (
	`workspace_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`member_id` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `channel_id`, `member_id`)
);
CREATE TABLE `lg_buyer_channel_sources` (
	`workspace_id` text NOT NULL,
	`project_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`source_id` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `project_id`, `channel_id`)
);
CREATE TABLE `lg_garage_chat_limits` (
	`key` text PRIMARY KEY NOT NULL,
	`count` integer NOT NULL,
	`expires` integer NOT NULL
);
CREATE TABLE `lg_garage_chat_threads` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`project_id` text NOT NULL,
	`origin` text NOT NULL,
	`is_test` integer NOT NULL,
	`room` text NOT NULL,
	`token_hash` text NOT NULL,
	`revision` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`visible` integer NOT NULL,
	`state` text NOT NULL,
	`summary` text NOT NULL
);
CREATE TABLE `lg_garage_chat_visits` (
	`id` text NOT NULL,
	`workspace_id` text NOT NULL,
	`project_id` text NOT NULL,
	`origin` text NOT NULL,
	`is_test` integer NOT NULL,
	`room` text NOT NULL,
	`started_at` text NOT NULL,
	`attribution` text NOT NULL,
	`thread` text,
	PRIMARY KEY(`workspace_id`, `project_id`, `is_test`, `room`, `origin`, `id`)
);
CREATE TABLE `lg_agent_shift_calls` (
	`workspace_id` text NOT NULL,
	`project_id` text NOT NULL,
	`user_id` text NOT NULL,
	`call_id` text NOT NULL,
	`shift_id` text,
	`direction` text NOT NULL,
	`state` text NOT NULL,
	`offered_at` text NOT NULL,
	`answered_at` text,
	`verified_answered` integer,
	`ended_at` text,
	`eligible_offer` integer NOT NULL,
	`disposition` text,
	`disposed_at` text,
	`revision` integer NOT NULL,
	PRIMARY KEY(`workspace_id`, `user_id`, `call_id`)
);
CREATE TABLE `lg_agent_shift_events` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`project_id` text NOT NULL,
	`user_id` text NOT NULL,
	`shift_id` text,
	`call_id` text,
	`receipt` text NOT NULL,
	`signature` text NOT NULL,
	`kind` text NOT NULL,
	`state` text,
	`at` text NOT NULL
);
CREATE TABLE `lg_agent_shifts` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`project_id` text NOT NULL,
	`user_id` text NOT NULL,
	`state` text NOT NULL,
	`started_at` text NOT NULL,
	`state_since` text NOT NULL,
	`ended_at` text,
	`missed_streak` integer NOT NULL,
	`auto_away` integer NOT NULL,
	`revision` integer NOT NULL
);
CREATE TABLE `lg_shift_outbound_attempts` (
	`workspace_id` text NOT NULL,
	`call_id` text NOT NULL,
	`project_id` text NOT NULL,
	`user_id` text NOT NULL,
	`lead_id` text NOT NULL,
	`attempt_id` text NOT NULL,
	`extension` text NOT NULL,
	`phone` text NOT NULL,
	`offered_at` text NOT NULL,
	`provider_call_id` text,
	`next_check_at` text NOT NULL,
	`checked_final` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`workspace_id`, `call_id`)
);
CREATE TABLE `lg_native_meta_events` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`source_id` text NOT NULL,
	`form_id` text NOT NULL,
	`lead_id` text NOT NULL,
	`facebook_lead_id` text NOT NULL,
	`event_name` text NOT NULL,
	`event_time` text NOT NULL,
	`dataset_id` text,
	`state` text DEFAULT 'pending' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`next_attempt_at` text,
	`lease_token` text,
	`lease_until` text,
	`first_attempt_at` text,
	`sent_at` text,
	`last_error` text
);
CREATE TABLE `lg_staff_password_copies` (
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`salt` text NOT NULL,
	`key_version` integer NOT NULL,
	`ciphertext` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `member_id`),
	FOREIGN KEY (`workspace_id`,`member_id`) REFERENCES `lg_password_credentials`(`workspace_id`,`member_id`) ON UPDATE no action ON DELETE cascade
);
CREATE TABLE `lg_buyer_funding_sources` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`cabinet` text NOT NULL,
	`name` text NOT NULL,
	`name_key` text NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL
);
CREATE TABLE `lg_buyer_funding_topups` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`funding_id` text NOT NULL,
	`amount_minor` integer NOT NULL,
	`booked_on` text NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`funding_id`) REFERENCES `lg_buyer_funding_sources`(`id`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE `lg_doorway_callbacks` (
	`reference` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`project_id` text NOT NULL,
	`campaign_id` text,
	`phone` text NOT NULL,
	`topic` text NOT NULL,
	`consent_at` text NOT NULL,
	`consent_version` text NOT NULL,
	`claimed_by` text
, `full_name` text, `description` text, `qualified_at` text);
CREATE TABLE `lg_doorway_measurement_receipts` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`reference` text NOT NULL,
	`workspace_id` text NOT NULL,
	`campaign_id` text NOT NULL,
	`destination` text NOT NULL,
	`expires_at` text NOT NULL,
	`qualified_at` text
);
CREATE TABLE `lg_traffic_intake_status` (
	`workspace_id` text NOT NULL,
	`source_id` text NOT NULL,
	`last_event_at` text NOT NULL,
	`last_success_at` text,
	`last_error_at` text,
	`last_error_code` text,
	PRIMARY KEY(`workspace_id`, `source_id`)
);
CREATE TABLE `lg_traffic_report_events` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`report_id` text NOT NULL,
	`cabinet` text NOT NULL,
	`kind` text NOT NULL,
	`version` integer NOT NULL,
	`actor_id` text NOT NULL,
	`actor_name` text NOT NULL,
	`actor_role` text NOT NULL,
	`occurred_at` text NOT NULL,
	`body` text NOT NULL,
	`fingerprint` text NOT NULL,
	`write_nonce` text NOT NULL
);
CREATE TABLE `lg_traffic_report_seen` (
	`workspace_id` text NOT NULL,
	`user_id` text NOT NULL,
	`event_id` text NOT NULL,
	`seen_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `user_id`, `event_id`),
	FOREIGN KEY (`event_id`) REFERENCES `lg_traffic_report_events`(`id`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE `lg_telnyx_calls` (
	`workspace_id` text NOT NULL,
	`id` text NOT NULL,
	`provider_id` text NOT NULL,
	`project_id` text NOT NULL,
	`user_id` text NOT NULL,
	`extension` text NOT NULL,
	`line_number` text NOT NULL,
	`remote_number` text,
	`lead_id` text,
	`direction` text NOT NULL,
	`offered_at` text NOT NULL,
	`answered_at` text,
	`ended_at` text,
	`outcome` text NOT NULL,
	`recording_ready` integer DEFAULT 0 NOT NULL,
	`voicemail` integer DEFAULT 0 NOT NULL,
	`seen` integer DEFAULT 0 NOT NULL, human_confirmed INTEGER NOT NULL DEFAULT 0, call_kind TEXT, forward_from TEXT, forward_reason TEXT, forward_at TEXT, advances_rotation INTEGER NOT NULL DEFAULT 0,
	PRIMARY KEY(`workspace_id`, `id`)
);
CREATE TABLE `lg_telnyx_consumed` (
	`workspace_id` text NOT NULL,
	`call_id` text NOT NULL,
	`started_at` text NOT NULL,
	`number` text NOT NULL,
	`destination` text NOT NULL,
	`contact_day` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `call_id`)
);
CREATE TABLE `lg_telnyx_pool` (
	`workspace_id` text NOT NULL,
	`extension` text NOT NULL,
	`number` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `extension`)
);
CREATE TABLE `lg_campaign_landing_routes` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`campaign_id` text NOT NULL,
	`variant` text NOT NULL
);
CREATE TABLE `lg_buyer_cabinet_preferences` (
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`channel_id` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `member_id`)
);
CREATE TABLE `lg_buyer_report_sources` (
	`workspace_id` text NOT NULL,
	`project_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`source_id` text NOT NULL,
	`form_id` text NOT NULL,
	`subid` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `project_id`, `source_id`, `form_id`, `subid`)
);
CREATE TABLE lg_line_review_call_audit (
  workspace_id TEXT NOT NULL,
  id TEXT NOT NULL,
  step TEXT NOT NULL,
  at TEXT NOT NULL,
  data TEXT,
  PRIMARY KEY (workspace_id,id,step)
);
CREATE TABLE lg_telnyx_line_incidents (
  workspace_id TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  call_id TEXT NOT NULL,
  reason TEXT CHECK (reason IN ('no_contact','unreachable')),
  first_reason TEXT CHECK (first_reason IN ('no_contact','unreachable')),
  CHECK (reason IS NOT NULL OR first_reason IS NOT NULL),
  PRIMARY KEY (workspace_id,provider_id,call_id),
  FOREIGN KEY (workspace_id,call_id) REFERENCES lg_telnyx_calls(workspace_id,id) ON DELETE CASCADE
);
CREATE TABLE `lg_missed_call_reviews` (
	`workspace_id` text NOT NULL,
	`call_id` text NOT NULL,
	`revision` integer NOT NULL,
	`reviewer` text NOT NULL,
	`at` text NOT NULL,
	`decision` text NOT NULL,
	`request_id` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `call_id`, `revision`),
	FOREIGN KEY (`workspace_id`,`call_id`) REFERENCES `lg_telnyx_calls`(`workspace_id`,`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "missed_review_decision" CHECK("lg_missed_call_reviews"."decision" in ('handled','no_return','spam','reopen'))
);
CREATE TABLE `lg_phone_attempt_signals` (
	`workspace_id` text NOT NULL,
	`user_id` text NOT NULL,
	`id` text NOT NULL,
	`project_id` text NOT NULL,
	`received_at` text NOT NULL,
	`pressed` integer NOT NULL,
	`stage` text NOT NULL,
	`reason` text,
	PRIMARY KEY(`workspace_id`, `user_id`, `id`),
	CONSTRAINT "phone_signal_stage" CHECK("lg_phone_attempt_signals"."stage" in ('pressed','blocked','sip_sent','fallback')),
	CONSTRAINT "phone_signal_pressed" CHECK("lg_phone_attempt_signals"."pressed" in (0,1))
);
CREATE TABLE `lg_adu_territories` (
	`workspace_id` text NOT NULL,
	`project_id` text NOT NULL,
	`revision` integer NOT NULL,
	`areas_json` text NOT NULL,
	`partner_id` text NOT NULL,
	`changed_by` text NOT NULL,
	`changed_at` text NOT NULL,
	`added` integer NOT NULL,
	`removed` integer NOT NULL,
	`restored_from` integer,
	`request_id` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `project_id`, `revision`)
);
CREATE TABLE `lg_telnyx_line_holds` (
	`workspace_id` text NOT NULL,
	`number` text NOT NULL,
	`revision` integer NOT NULL,
	`extension` text NOT NULL,
	`manager_id` text NOT NULL,
	`changed_by` text NOT NULL,
	`author` text NOT NULL,
	`at` text NOT NULL,
	`days` integer NOT NULL,
	`until_at` text,
	`reason` text NOT NULL,
	`request_id` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `number`, `revision`)
);
CREATE TABLE `lg_buyer_spend_seen` (
	`workspace_id` text NOT NULL,
	`user_id` text NOT NULL,
	`change_id` text NOT NULL,
	`seen_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `user_id`, `change_id`),
	FOREIGN KEY (`change_id`) REFERENCES `lg_buyer_spend_changes`(`id`) ON UPDATE no action ON DELETE no action
);
CREATE TABLE `lg_buyer_spend_changes` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`entry_id` text NOT NULL,
	`revision` integer NOT NULL,
	`cabinet` text NOT NULL,
	`actor_id` text NOT NULL,
	`actor_name` text NOT NULL,
	`actor_role` text NOT NULL,
	`before_json` text NOT NULL,
	`after_json` text NOT NULL,
	`occurred_at` text NOT NULL
);
CREATE TABLE `lg_shift_deadlines` (
	`shift_id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`project_id` text NOT NULL,
	`user_id` text NOT NULL,
	`plan_revision` integer NOT NULL,
	`planned_start` text,
	`planned_end` text,
	`due_at` text,
	`observed_end` text,
	`auto_closed` integer DEFAULT 0 NOT NULL,
	`pending` integer DEFAULT 0 NOT NULL,
	`reviewed_at` text
);
CREATE TABLE `lg_shift_edits` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`project_id` text NOT NULL,
	`user_id` text NOT NULL,
	`shift_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`request_id` text NOT NULL,
	`kind` text NOT NULL,
	`at` text NOT NULL,
	`before_start` text NOT NULL,
	`before_end` text,
	`after_start` text NOT NULL,
	`after_end` text,
	`before_revision` integer NOT NULL,
	`after_revision` integer NOT NULL
);
CREATE TABLE `lg_shift_plans` (
	`workspace_id` text NOT NULL,
	`project_id` text NOT NULL,
	`user_id` text NOT NULL,
	`revision` integer NOT NULL,
	`days_json` text NOT NULL,
	`grace_minutes` integer NOT NULL,
	`actor_id` text NOT NULL,
	`saved_at` text NOT NULL,
	`request_id` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `project_id`, `user_id`, `revision`)
);
CREATE TABLE `lg_voice_release` (
	`id` integer PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`until` integer NOT NULL,
	`stamp` integer NOT NULL
);
CREATE TABLE `lg_team_calendars` (
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`hash` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `member_id`)
);
CREATE TABLE `lg_team_delivery` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`kind` text NOT NULL,
	`digest` text NOT NULL,
	`status` text NOT NULL,
	`created_at` text NOT NULL
);
CREATE TABLE `lg_team_google` (
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`email` text NOT NULL,
	`subject` text NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `member_id`)
);
CREATE TABLE `lg_team_grants` (
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`purpose` text NOT NULL,
	`subject` text NOT NULL,
	`sealed` text NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `member_id`, `purpose`)
);
CREATE TABLE `lg_team_icloud` (
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`binding` text NOT NULL,
	`version` text NOT NULL,
	`sealed` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `member_id`)
);
CREATE TABLE `lg_team_login_state` (
	`state` text PRIMARY KEY NOT NULL,
	`origin` text NOT NULL,
	`tab` text NOT NULL,
	`browser` text NOT NULL,
	`verifier` text NOT NULL,
	`nonce` text NOT NULL,
	`provider` text NOT NULL,
	`purpose` text NOT NULL,
	`member_id` text,
	`session` text,
	`expires` integer NOT NULL,
	`handoff` text,
	`subject` text,
	`email` text
);
CREATE TABLE `lg_team_meetings` (
	`workspace_id` text NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`member_id` text NOT NULL,
	`title` text NOT NULL,
	`starts` text NOT NULL,
	`ends` text NOT NULL,
	`link` text,
	`guests` text NOT NULL,
	`provider` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
CREATE TABLE `lg_team_messages` (
	`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`id` text NOT NULL,
	`workspace_id` text NOT NULL,
	`channel` text NOT NULL,
	`member_id` text NOT NULL,
	`author` text NOT NULL,
	`body` text NOT NULL,
	`reply` text,
	`created_at` text NOT NULL
, `fingerprint` text, `sender_scope` text, `search_text` text, `revision` integer DEFAULT 1 NOT NULL, `edited_at` text, `removed_at` text, `attachment` text, `mentions` text);
CREATE TABLE `lg_team_profiles` (
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`department` text NOT NULL,
	`approver` integer NOT NULL,
	`google_email` text,
	`revision` integer DEFAULT 1 NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `member_id`)
);
CREATE TABLE `lg_team_read` (
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`channel` text NOT NULL,
	`seq` integer NOT NULL,
	PRIMARY KEY(`workspace_id`, `member_id`, `channel`)
);
CREATE TABLE `lg_team_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`requester` text NOT NULL,
	`department` text NOT NULL,
	`purpose` text NOT NULL,
	`category` text NOT NULL,
	`amount` text NOT NULL,
	`currency` text NOT NULL,
	`due` text NOT NULL,
	`state` text NOT NULL,
	`reviewer` text,
	`reviewer_name` text,
	`comment` text,
	`reviewed_at` text,
	`created_at` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`transfer` text,
	`matched_by` text,
	`matched_at` text
);
CREATE TABLE `lg_team_sessions` (
	`hash` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`user_id` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`provider` text NOT NULL,
	`expires` integer NOT NULL,
	`email` text NOT NULL,
	`subject` text NOT NULL
);
CREATE TABLE `lg_team_traffic_costs` (
	`workspace_id` text NOT NULL,
	`campaign_id` text NOT NULL,
	`day` text NOT NULL,
	`spend` integer NOT NULL,
	`revenue` integer,
	`member_id` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `campaign_id`, `day`)
);
CREATE TABLE `lg_team_transfers` (
	`workspace_id` text NOT NULL,
	`id` text NOT NULL,
	`tx` text NOT NULL,
	`block_time` integer NOT NULL,
	`sender` text NOT NULL,
	`recipient` text NOT NULL,
	`amount` text NOT NULL,
	`contract` text DEFAULT 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t' NOT NULL,
	PRIMARY KEY(`workspace_id`, `id`)
);
CREATE TABLE `lg_team_wallets` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`address` text NOT NULL,
	`name` text NOT NULL,
	`contract` text DEFAULT 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t' NOT NULL,
	`symbol` text,
	`decimals` integer,
	`created_at` text NOT NULL,
	`member_id` text NOT NULL,
	`active` integer DEFAULT 1 NOT NULL,
	`since` integer NOT NULL,
	`through` integer,
	`cursor` text,
	`until` integer,
	`balance` text,
	`checked` text,
	`error` text,
	`lease` text,
	`lease_until` integer DEFAULT 0 NOT NULL
);
CREATE TABLE `lg_team_preferences` (
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`language` text NOT NULL,
	`pins` text NOT NULL,
	`layout` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `member_id`)
);
CREATE TABLE `lg_team_task_links` (
	`workspace_id` text NOT NULL,
	`task_id` text NOT NULL,
	`kind` text NOT NULL,
	`record_id` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `task_id`)
);
CREATE TABLE `lg_team_task_steps` (
	`workspace_id` text NOT NULL,
	`task_id` text NOT NULL,
	`id` text NOT NULL,
	`label` text NOT NULL,
	`done` integer DEFAULT 0 NOT NULL,
	`removed` integer DEFAULT 0 NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`member_id` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `task_id`, `id`)
);
CREATE TABLE `lg_team_alert_devices` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`identity` text NOT NULL,
	`sealed` text NOT NULL,
	`cursor` text NOT NULL,
	`topics` text NOT NULL,
	`quiet_until` integer NOT NULL,
	`next_check` integer NOT NULL,
	`expires` integer NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL
);
CREATE TABLE `lg_team_alert_reads` (
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`event` text NOT NULL,
	`seen_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `member_id`, `event`)
);
CREATE TABLE `lg_astra_companions` (
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`identity` text NOT NULL,
	`name` text NOT NULL,
	`skin` text NOT NULL,
	`color` text NOT NULL,
	`focus` text,
	`started` integer,
	`minutes` integer DEFAULT 25 NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `member_id`, `identity`)
);
CREATE TABLE `lg_astra_flights` (
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`identity` text NOT NULL,
	`day` text NOT NULL,
	`moves` text NOT NULL,
	`best` text,
	`rival` text,
	`pace` text,
	`attempts` integer DEFAULT 0 NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `day`, `member_id`, `identity`)
);
CREATE TABLE `lg_team_provider_state` (
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`provider` text NOT NULL,
	`proof` text NOT NULL,
	`address` text NOT NULL,
	`stamp` text NOT NULL,
	`disconnected` integer NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `member_id`, `provider`)
);
CREATE TABLE `lg_astra_actions` (
	`workspace_id` text NOT NULL,
	`identity` text NOT NULL,
	`nonce` text NOT NULL,
	`digest` text NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `identity`, `nonce`)
);
CREATE TABLE `lg_astra_firsts` (
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`task_id` text NOT NULL,
	`step_id` text NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `task_id`, `step_id`)
);
CREATE TABLE `lg_astra_journeys` (
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`identity` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`stamp` text NOT NULL,
	`state_json` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `member_id`, `identity`)
);
CREATE TABLE `lg_astra_devices` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`identity` text NOT NULL,
	`device` text NOT NULL,
	`proof` text NOT NULL,
	`parent` text NOT NULL,
	`child` text,
	`expires` integer NOT NULL,
	`created_at` text NOT NULL
);
CREATE TABLE `lg_astra_digest_settings` (
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`identity` text NOT NULL,
	`language` text,
	`revision` integer DEFAULT 1 NOT NULL,
	PRIMARY KEY(`workspace_id`, `member_id`, `identity`)
);
CREATE TABLE `lg_astra_grades` (
	`workspace_id` text NOT NULL,
	`task_id` text NOT NULL,
	`tier` text DEFAULT 'standard' NOT NULL,
	`urgent` integer DEFAULT 0 NOT NULL,
	`outside` integer DEFAULT 0 NOT NULL,
	`closed_at` text,
	`due` text,
	`member_id` text,
	`subject` text,
	`receipt` text,
	PRIMARY KEY(`workspace_id`, `task_id`)
);
CREATE TABLE `lg_astra_hours` (
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`subject` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`week_json` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `member_id`, `subject`)
);
CREATE TABLE `lg_astra_reviews` (
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`identity` text NOT NULL,
	`day` text NOT NULL,
	`language` text NOT NULL,
	`digest` text NOT NULL,
	`stamp` text NOT NULL,
	`result_json` text,
	`attempts` integer DEFAULT 1 NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `member_id`, `identity`, `day`, `language`)
);
CREATE TABLE `lg_astra_guides` (
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`identity` text NOT NULL,
	`prefs_json` text NOT NULL,
	`settings_revision` integer NOT NULL,
	`day` text NOT NULL,
	`journal_json` text NOT NULL,
	`seen_at` text,
	`revision` integer DEFAULT 1 NOT NULL,
	`stamp` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `member_id`, `identity`)
);
CREATE TABLE `lg_astra_studio` (
	`workspace_id` text NOT NULL,
	`draft_id` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`version` text NOT NULL,
	`project_id` text NOT NULL,
	`author` text NOT NULL,
	`editor` text NOT NULL,
	`title` text NOT NULL,
	`kind` text NOT NULL,
	`stage` text NOT NULL,
	`document_json` text NOT NULL,
	`note` text NOT NULL,
	`signature` text NOT NULL,
	`nonce` text NOT NULL,
	`checksum` text NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `draft_id`, `revision`)
);
CREATE TABLE `lg_astra_usage` (
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`identity` text NOT NULL,
	`day` text NOT NULL,
	`provider` text NOT NULL,
	`model` text NOT NULL,
	`requests` integer NOT NULL,
	`failures` integer NOT NULL,
	`metered` integer NOT NULL,
	`input` integer NOT NULL,
	`output` integer NOT NULL,
	`duration_ms` integer NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `day`, `member_id`, `identity`, `provider`, `model`)
);
CREATE TABLE `lg_chat_activity` (
	`workspace_id` text NOT NULL,
	`channel` text NOT NULL,
	`member_id` text NOT NULL,
	`grant_rev` integer NOT NULL,
	`name` text NOT NULL,
	`expires` integer NOT NULL,
	PRIMARY KEY(`workspace_id`, `channel`, `member_id`)
);
CREATE TABLE `lg_chat_state` (
	`workspace_id` text NOT NULL,
	`seat` text NOT NULL,
	`target` text NOT NULL,
	`pinned_at` text,
	`muted` integer DEFAULT 0 NOT NULL,
	`draft` text DEFAULT '' NOT NULL,
	`reply` text,
	`nonce` text,
	`updated_at` text,
	`version` integer DEFAULT 0 NOT NULL, `archived_through` integer, `draft_mentions` text,
	PRIMARY KEY(`workspace_id`, `seat`, `target`)
);
CREATE TABLE `lg_chat_marks` (
	`workspace_id` text NOT NULL,
	`seat` text NOT NULL,
	`kind` text NOT NULL,
	`message_id` text NOT NULL,
	`reaction` text,
	`saved_at` text,
	PRIMARY KEY(`workspace_id`, `kind`, `message_id`, `seat`)
);
CREATE TABLE `lg_chat_highlights` (
	`workspace_id` text NOT NULL,
	`channel` text NOT NULL,
	`message_id` text NOT NULL,
	`revision` integer NOT NULL,
	`pinned_by` text NOT NULL,
	`pinned_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `channel`, `message_id`)
);
CREATE TABLE `lg_astra_windows` (
	`proof` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`user_id` text NOT NULL,
	`member_revision` integer NOT NULL,
	`profile_revision` integer NOT NULL,
	`mode` text NOT NULL,
	`parent` text NOT NULL,
	`child` text,
	`path` text NOT NULL,
	`language` text NOT NULL,
	`section` text,
	`expires` integer NOT NULL
);
CREATE TABLE `lg_work_cards` (
	`workspace_id` text NOT NULL,
	`task_id` text NOT NULL,
	`priority` text NOT NULL,
	`minutes` integer NOT NULL,
	`tags` text NOT NULL,
	`parent` text,
	`blockers` text NOT NULL,
	`fields` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `task_id`)
);
CREATE TABLE `lg_work_fields` (
	`workspace_id` text NOT NULL,
	`id` text NOT NULL,
	`author` text NOT NULL,
	`revision` integer NOT NULL,
	`updated_at` text NOT NULL,
	`name` text NOT NULL,
	`kind` text NOT NULL,
	`choices` text NOT NULL,
	`unit` text NOT NULL,
	`archived` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`workspace_id`, `id`)
);
CREATE TABLE `lg_work_history` (
	`workspace_id` text NOT NULL,
	`id` text NOT NULL,
	`author` text NOT NULL,
	`revision` integer NOT NULL,
	`updated_at` text NOT NULL,
	`task_id` text NOT NULL,
	`action` text NOT NULL,
	`changed` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `id`)
);
CREATE TABLE `lg_work_selection` (
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`view_id` text,
	`pinned` text NOT NULL,
	`revision` integer NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `member_id`)
);
CREATE TABLE `lg_work_views` (
	`workspace_id` text NOT NULL,
	`id` text NOT NULL,
	`author` text NOT NULL,
	`revision` integer NOT NULL,
	`updated_at` text NOT NULL,
	`name` text NOT NULL,
	`visibility` text NOT NULL,
	`options` text NOT NULL,
	`archived` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`workspace_id`, `id`)
);
CREATE TABLE `lg_work_time` (
	`workspace_id` text NOT NULL,
	`id` text NOT NULL,
	`author` text NOT NULL,
	`revision` integer NOT NULL,
	`updated_at` text NOT NULL,
	`task_id` text NOT NULL,
	`seat` text,
	`started` integer NOT NULL,
	`seconds` integer,
	`note` text NOT NULL,
	`voided` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`workspace_id`, `id`)
);
CREATE TABLE `lg_astra_connections` (
	`workspace_id` text NOT NULL,
	`seat` text NOT NULL,
	`device` text NOT NULL,
	`proof` text NOT NULL,
	`engines` text NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`workspace_id`, `seat`)
);
CREATE TABLE `lg_astra_turns` (
	`workspace_id` text NOT NULL,
	`seat` text NOT NULL,
	`id` text NOT NULL,
	`member_id` text NOT NULL,
	`device` text NOT NULL,
	`engine` text NOT NULL,
	`state` text NOT NULL,
	`prompt` text NOT NULL,
	`context` text NOT NULL,
	`answer` text,
	`model` text,
	`input` integer,
	`output` integer,
	`cached` integer,
	`requested_at` integer NOT NULL,
	`started_at` integer,
	`finished_at` integer,
	`hidden` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`workspace_id`, `seat`, `id`)
);
CREATE TABLE `lg_chat_ballots` (
	`workspace_id` text NOT NULL,
	`seat` text NOT NULL,
	`message_id` text NOT NULL,
	`choice` integer NOT NULL,
	PRIMARY KEY(`workspace_id`, `message_id`, `seat`, `choice`)
);
CREATE TABLE `lg_chat_folders` (
	`workspace_id` text NOT NULL,
	`seat` text NOT NULL,
	`id` text NOT NULL,
	`title` text NOT NULL,
	`targets` text NOT NULL,
	`revision` integer NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `seat`, `id`)
);
CREATE TABLE `lg_chat_outbox` (
	`workspace_id` text NOT NULL,
	`seat` text NOT NULL,
	`target` text NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`member_id` text NOT NULL,
	`binding` text NOT NULL,
	`grant_rev` integer NOT NULL,
	`created_at` text NOT NULL,
	`due_at` text NOT NULL,
	`state` text NOT NULL,
	`body` text NOT NULL,
	`reply` text,
	`revision` integer NOT NULL,
	`lease` text,
	`lease_until` integer
);
CREATE TABLE `lg_chat_participants` (
	`workspace_id` text NOT NULL,
	`channel` text NOT NULL,
	`member_id` text NOT NULL,
	`grant_rev` integer NOT NULL,
	`principal` text NOT NULL,
	`role` text NOT NULL,
	`since` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `channel`, `member_id`)
);
CREATE TABLE `lg_chat_polls` (
	`workspace_id` text NOT NULL,
	`channel` text NOT NULL,
	`message_id` text PRIMARY KEY NOT NULL,
	`options` text NOT NULL,
	`mode` text NOT NULL,
	`closed_at` text
);
CREATE TABLE `lg_chat_spaces` (
	`workspace_id` text NOT NULL,
	`channel` text NOT NULL,
	`parent_channel` text,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`description` text NOT NULL,
	`accent` text NOT NULL,
	`writers` text NOT NULL,
	`revision` integer NOT NULL,
	`mutation` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`closed_at` text,
	PRIMARY KEY(`workspace_id`, `channel`)
);
CREATE TABLE `lg_astra_highlights` (
	`workspace_id` text NOT NULL,
	`identity` text NOT NULL,
	`id` text NOT NULL,
	`day` text NOT NULL,
	`note` text NOT NULL,
	`revision` integer NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `identity`, `id`)
);
CREATE TABLE `lg_astra_profile` (
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`identity` text NOT NULL,
	`preferences` text NOT NULL,
	`revision` integer NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `member_id`, `identity`)
);
CREATE TABLE `lg_ap_entries` (
	`workspace_id` text NOT NULL,
	`id` text NOT NULL,
	`request_id` text NOT NULL,
	`revision` integer NOT NULL,
	`day` text NOT NULL,
	`currency` text NOT NULL,
	`units` text NOT NULL,
	`debit` text NOT NULL,
	`credit` text NOT NULL,
	`reverses` text,
	`actor` text NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `id`)
);
CREATE TABLE `lg_ap_cases` (
	`workspace_id` text NOT NULL,
	`request_id` text NOT NULL,
	`revision` integer NOT NULL,
	`mutation` text NOT NULL,
	`stage` text NOT NULL,
	`invoice_key` text NOT NULL,
	`bank_key` text,
	`booked` text NOT NULL,
	`content` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `request_id`)
);
CREATE TABLE `lg_ap_periods` (
	`workspace_id` text NOT NULL,
	`month` text NOT NULL,
	`status` text NOT NULL,
	`revision` integer NOT NULL,
	`proposal` text,
	`actor` text NOT NULL,
	`fingerprint` text NOT NULL,
	`mutation` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `month`)
);
CREATE TABLE `lg_ap_proof` (
	`workspace_id` text NOT NULL,
	`request_id` text NOT NULL,
	`id` text NOT NULL,
	`kind` text NOT NULL,
	`location` text NOT NULL,
	`digest` text NOT NULL,
	`stamp` text NOT NULL,
	`metadata` text NOT NULL,
	`author` text NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `request_id`, `id`)
);
CREATE TABLE `lg_ap_trail` (
	`workspace_id` text NOT NULL,
	`target` text NOT NULL,
	`revision` integer NOT NULL,
	`action` text NOT NULL,
	`intent` text NOT NULL,
	`token` text NOT NULL,
	`stamp` text NOT NULL,
	`previous` text NOT NULL,
	`digest` text NOT NULL,
	`content` text NOT NULL,
	`actor` text NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `target`, `revision`)
);
CREATE TABLE `lg_wallet_links` (
	`workspace_id` text NOT NULL,
	`wallet_id` text NOT NULL,
	`family` text NOT NULL,
	`slot` integer NOT NULL,
	`source` text NOT NULL,
	`receipt` text NOT NULL,
	`actor` text NOT NULL,
	`created_at` text NOT NULL,
	`proof` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `wallet_id`)
);
CREATE TABLE `lg_wallet_orders` (
	`workspace_id` text NOT NULL,
	`id` text NOT NULL,
	`request_id` text NOT NULL,
	`wallet_id` text NOT NULL,
	`reserved` text,
	`revision` integer NOT NULL,
	`phase` text NOT NULL,
	`mutation` text NOT NULL,
	`tx_id` text,
	`updated_at` text NOT NULL,
	`content` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `id`)
);
CREATE TABLE `lg_bos_operations` (
	`workspace_id` text NOT NULL,
	`seat` text NOT NULL,
	`id` text NOT NULL,
	`revision` integer NOT NULL,
	`phase` text NOT NULL,
	`updated_at` text NOT NULL,
	`mutation` text NOT NULL,
	`content` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `seat`, `id`)
);
CREATE TABLE `lg_bos_slack_grants` (
	`workspace_id` text NOT NULL,
	`seat` text NOT NULL,
	`stamp` text NOT NULL,
	`external_id` text NOT NULL,
	`grant_version` text NOT NULL,
	`payload` text NOT NULL,
	`lease_until` integer DEFAULT 0 NOT NULL,
	`lease` text,
	PRIMARY KEY(`workspace_id`, `seat`)
);
CREATE TABLE `lg_bos_slack_writes` (
	`workspace_id` text NOT NULL,
	`seat` text NOT NULL,
	`id` text NOT NULL,
	`fingerprint` text NOT NULL,
	`started_at` integer NOT NULL,
	`result` text,
	PRIMARY KEY(`workspace_id`, `seat`, `id`)
);
CREATE TABLE `lg_bos_mirrors` (
	`workspace_id` text NOT NULL,
	`seat` text NOT NULL,
	`stamp` text NOT NULL,
	`mode` text NOT NULL,
	`version` text NOT NULL,
	`box` text NOT NULL,
	`status` text NOT NULL,
	`synced_at` integer,
	`item_count` integer DEFAULT 0 NOT NULL,
	`skipped` integer DEFAULT 0 NOT NULL,
	`due` integer DEFAULT 0 NOT NULL,
	`lease` text,
	`lease_until` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`workspace_id`, `seat`)
);
CREATE TABLE `lg_bos_key_challenges` (
	`hash` text PRIMARY KEY NOT NULL,
	`expires` integer NOT NULL
);
CREATE TABLE `lg_bos_login_keys` (
	`workspace_id` text NOT NULL,
	`id` text NOT NULL,
	`seat` text NOT NULL,
	`stamp` text NOT NULL,
	`provider` text NOT NULL,
	`reference` text NOT NULL,
	`box` text NOT NULL,
	`created_at` integer NOT NULL,
	`last_use` integer,
	`counter` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`workspace_id`, `id`)
);
CREATE TABLE `lg_buyer_zap_checks` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`member_id` text NOT NULL,
	`cabinet` text NOT NULL,
	`source_id` text NOT NULL,
	`project_id` text NOT NULL,
	`intake_id` text NOT NULL,
	`subid` text NOT NULL,
	`zap_id` text NOT NULL,
	`form_id` text NOT NULL,
	`title` text NOT NULL,
	`settings_json` text NOT NULL,
	`updated_at` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`config` integer DEFAULT 1 NOT NULL,
	`approval` text NOT NULL,
	`reviewer` text,
	`reviewed_at` text,
	`receipt_id` text,
	`received_at` text,
	`fields_json` text,
	`last_live_at` text
);
CREATE TABLE `lg_telnyx_line_days` (
	`workspace_id` text NOT NULL,
	`number` text NOT NULL,
	`day` text NOT NULL,
	`basis` text NOT NULL,
	`summary` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `number`, `day`)
);
CREATE TABLE `lg_telnyx_line_limits` (
	`workspace_id` text NOT NULL,
	`number` text NOT NULL,
	`revision` integer NOT NULL,
	`extension` text NOT NULL,
	`manager_id` text NOT NULL,
	`project_id` text NOT NULL,
	`changed_by` text NOT NULL,
	`author` text NOT NULL,
	`at` text NOT NULL,
	`previous_limit` integer NOT NULL,
	`daily_limit` integer NOT NULL,
	`request_id` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `number`, `revision`),
	CONSTRAINT "telnyx_daily_limit" CHECK("lg_telnyx_line_limits"."daily_limit" BETWEEN 20 AND 100 AND "lg_telnyx_line_limits"."daily_limit" % 10 = 0)
);
CREATE TABLE `lg_customer_numbers` (
	`number` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`workspace_id` text NOT NULL,
	`contact_id` text NOT NULL
);
CREATE TABLE `lg_sale_prompts` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`sender` text NOT NULL,
	`message_id` integer NOT NULL,
	`lead_id` text NOT NULL,
	`lead_revision` integer NOT NULL,
	`result_revision` integer NOT NULL,
	`report_json` text NOT NULL,
	`expires_at` text NOT NULL
);
CREATE TABLE `lg_sales_bookings` (
	`workspace_id` text NOT NULL,
	`lead_id` text NOT NULL,
	`project_id` text NOT NULL,
	`manager_id` text NOT NULL,
	`manager_name` text NOT NULL,
	`recorded_by` text NOT NULL,
	`basis` text NOT NULL,
	`recorded_at` text NOT NULL,
	PRIMARY KEY(`workspace_id`, `lead_id`)
);
CREATE TABLE `lg_sales_telegram` (
	`workspace_id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`secret_hash` text NOT NULL,
	`invite_hash` text,
	`invite_until` text,
	`applicant` text,
	`challenge_hash` text,
	`attempts` integer DEFAULT 0 NOT NULL,
	`sender` text,
	`updated_at` text NOT NULL,
	`updated_by` text NOT NULL,
	`revision` integer NOT NULL
);
CREATE TABLE `lg_sold_orders` (
	`workspace_id` text NOT NULL,
	`lead_id` text NOT NULL,
	`project_id` text NOT NULL,
	`manager_id` text NOT NULL,
	`manager_name` text NOT NULL,
	`reported_by` text NOT NULL,
	`reporter_name` text NOT NULL,
	`channel` text NOT NULL,
	`sold_at` text NOT NULL,
	`receipt` text NOT NULL,
	`total_minor` integer,
	`payment` text,
	`parts_minor` integer,
	`work_report` text,
	`priced_by` text,
	`priced_at` text,
	PRIMARY KEY(`workspace_id`, `lead_id`)
);
CREATE TABLE `ym_frontier_events` (
	`id` text PRIMARY KEY NOT NULL,
	`seat` text NOT NULL,
	`grant_id` text NOT NULL,
	`client` text NOT NULL,
	`action` text NOT NULL,
	`area` text NOT NULL,
	`at` integer NOT NULL,
	`decision` text,
	`reviewed` integer
);
CREATE TABLE `ym_frontier_grants` (
	`id` text PRIMARY KEY NOT NULL,
	`seat` text NOT NULL,
	`bound` text NOT NULL,
	`created` integer NOT NULL,
	`expires` integer NOT NULL,
	`closed` integer,
	`uses` integer DEFAULT 0 NOT NULL,
	`last` integer DEFAULT 0 NOT NULL
);
CREATE TABLE `ym_native_inbox` (
	`channel` text NOT NULL,
	`kind` text NOT NULL,
	`item` text NOT NULL,
	`at` integer NOT NULL,
	`revision` integer NOT NULL,
	`box` text NOT NULL,
	PRIMARY KEY(`channel`, `kind`, `item`)
);
CREATE TABLE `ym_native_returns` (
	`seat` text PRIMARY KEY NOT NULL,
	`revision` integer NOT NULL,
	`box` text NOT NULL
);
CREATE INDEX `lg_access_audit_workspace` ON `lg_access_audit` (`workspace_id`,`created_at`);
CREATE INDEX `lg_action_actor` ON `lg_core_action_log` (`workspace_id`,`actor_id`,`created_at`);
CREATE INDEX `lg_action_time` ON `lg_core_action_log` (`workspace_id`,`created_at`,`run_id`);
CREATE INDEX lg_ad_balance_by_account ON lg_ad_balance_changes(workspace_id,node_id,buyer_key,currency,booked_on);
CREATE UNIQUE INDEX lg_ad_balance_reference ON lg_ad_balance_changes(workspace_id,node_id,buyer_key,currency,reference_key);
CREATE UNIQUE INDEX lg_ad_balance_request ON lg_ad_balance_changes(workspace_id,request_id);
CREATE UNIQUE INDEX `lg_aios_question_job` ON `lg_core_conversations` (`automation_job`);
CREATE INDEX `lg_aios_question_queue` ON `lg_core_conversations` (`workspace_id`,`automation_state`,`created_at`);
CREATE INDEX `lg_budget_activity` ON `lg_core_budget_versions` (`workspace_id`,`created_at`);
CREATE UNIQUE INDEX `lg_budget_request` ON `lg_core_budget_versions` (`workspace_id`,`actor_id`,`request_id`);
CREATE UNIQUE INDEX `lg_budget_revision` ON `lg_core_budget_versions` (`workspace_id`,`plan_id`,`version`);
CREATE UNIQUE INDEX `lg_calls_idempotency` ON `lg_calls` (`workspace_id`,`lead_id`,`request_id`);
CREATE INDEX `lg_clients_scope` ON `lg_clients` (`workspace_id`,`project_id`,`active`,`priority`);
CREATE UNIQUE INDEX `lg_comments_idempotency` ON `lg_lead_comments` (`workspace_id`,`lead_id`,`request_id`);
CREATE UNIQUE INDEX `lg_comms_receipt` ON `lg_core_comms_messages` (`workspace_id`,`actor_id`,`request_id`);
CREATE INDEX `lg_comms_recipient` ON `lg_core_comms_messages` (`workspace_id`,`recipient_id`,`recipient_revision`,`kind`,`thread_id`);
CREATE INDEX `lg_comms_sender` ON `lg_core_comms_messages` (`workspace_id`,`sender_id`,`sender_revision`,`kind`,`thread_id`);
CREATE INDEX `lg_comms_thread` ON `lg_core_comms_messages` (`workspace_id`,`thread_id`,`created_at`);
CREATE INDEX `lg_contacts_phone` ON `lg_contacts` (`workspace_id`,`phone`);
CREATE INDEX `lg_core_chat_history` ON `lg_core_conversations` (`workspace_id`,`user_id`,`created_at`);
CREATE UNIQUE INDEX `lg_core_direction_revision` ON `lg_core_directions` (`workspace_id`,`revision`);
CREATE INDEX `lg_core_form_bucket` ON `lg_core_form_requests` (`workspace_id`,`bucket`);
CREATE INDEX `lg_core_form_time` ON `lg_core_form_requests` (`accepted_at`);
CREATE INDEX `lg_core_goal_history` ON `lg_core_goal_changes` (`workspace_id`,`goal_id`,`revision`);
CREATE UNIQUE INDEX `lg_core_goal_request` ON `lg_core_goal_changes` (`workspace_id`,`actor_id`,`request_id`);
CREATE INDEX `lg_core_goal_visibility` ON `lg_core_goals` (`workspace_id`,`node_id`,`stage`,`updated_at`);
CREATE INDEX lg_core_node_project_scope ON lg_core_node_projects(workspace_id,node_id);
CREATE INDEX `lg_core_node_work_recent` ON `lg_core_node_work` (`workspace_id`,`author_id`,`project_id`,`scope_key`,`updated_at`,`id`);
CREATE INDEX `lg_core_pages_catalog` ON `lg_core_pages` (`workspace_id`,`updated_at`,`id`);
CREATE UNIQUE INDEX `lg_core_pages_slug` ON `lg_core_pages` (`workspace_id`,`slug`);
CREATE INDEX lg_core_plan_assignee ON lg_core_plan_entries(workspace_id,assignee_id,end_date);
CREATE INDEX lg_core_plan_calendar ON lg_core_plan_entries(workspace_id,node_id,end_date);
CREATE INDEX lg_core_plan_change_time ON lg_core_plan_changes(workspace_id,created_at);
CREATE INDEX `lg_core_plan_goal` ON `lg_core_plan_entries` (`workspace_id`,`goal_id`,`status`);
CREATE UNIQUE INDEX lg_core_plan_request ON lg_core_plan_changes(workspace_id,actor_id,request_id);
CREATE INDEX `lg_core_shared_mail_draft_history` ON `lg_core_shared_mail_drafts` (`workspace_id`,`binding`,`created_at`,`id`);
CREATE INDEX `lg_core_social_timeline` ON `lg_core_posts` (`workspace_id`,`project_id`,`parent_id`,`at`,`id`);
CREATE INDEX lg_corporate_cash_currency ON lg_corporate_cash_movements(workspace_id, currency, booked_on);
CREATE INDEX `lg_delivery_caps` ON `lg_deliveries` (`workspace_id`,`client_id`,`state`,`created_at`);
CREATE INDEX `lg_delivery_desk` ON `lg_deliveries` (`workspace_id`,`created_at`,`id`);
CREATE UNIQUE INDEX `lg_delivery_exclusive` ON `lg_deliveries` (`workspace_id`,`lead_id`) WHERE "lg_deliveries"."state" IN ('queued','accepted','unknown');
CREATE INDEX `lg_dot_queue` ON `lg_dot_requests` (`workspace_id`,`status`,`created_at`);
CREATE UNIQUE INDEX `lg_dot_request_idempotency` ON `lg_dot_requests` (`workspace_id`,`owner_user_id`,`request_id`);
CREATE UNIQUE INDEX `lg_event_attempt_number` ON `lg_event_attempts` (`queue_id`,`attempt`);
CREATE INDEX `lg_event_destination_scope` ON `lg_event_destinations` (`workspace_id`,`project_id`,`active`);
CREATE UNIQUE INDEX `lg_event_queue_idempotency` ON `lg_event_queue` (`destination_id`,`event_id`);
CREATE INDEX `lg_event_queue_ready` ON `lg_event_queue` (`state`,`next_attempt_at`);
CREATE INDEX `lg_events_lead_origin` ON `lg_events` (`workspace_id`,`lead_id`,`type`,`actor_id`);
CREATE INDEX `lg_feedback_by_delivery` ON `lg_feedback` (`workspace_id`,`delivery_id`);
CREATE UNIQUE INDEX `lg_feedback_idempotency` ON `lg_feedback` (`workspace_id`,`client_id`,`event_id`);
CREATE UNIQUE INDEX `lg_field_job_link_digest` ON `lg_field_job_links` (`digest`);
CREATE UNIQUE INDEX `lg_field_jobs_lead` ON `lg_field_jobs` (`workspace_id`,`lead_id`);
CREATE INDEX `lg_field_jobs_project` ON `lg_field_jobs` (`workspace_id`,`project_id`,`updated_at`);
CREATE INDEX `lg_field_jobs_worker` ON `lg_field_jobs` (`workspace_id`,`worker_member_id`,`project_id`);
CREATE UNIQUE INDEX lg_finance_document ON lg_core_finance_entries(workspace_id,ifnull(node_id,'core'),ifnull(project_id,''),ifnull(source_id,''),kind,reference_key);
CREATE INDEX lg_finance_node ON lg_core_finance_entries(workspace_id,node_id,booked_on);
CREATE INDEX lg_finance_period ON lg_core_finance_entries(workspace_id,booked_on,source_id);
CREATE UNIQUE INDEX lg_finance_request ON lg_core_finance_entries(workspace_id,request_id);
CREATE UNIQUE INDEX lg_finance_settle_once ON lg_core_finance_entries(workspace_id,accrual_id) WHERE accrual_id IS NOT NULL;
CREATE INDEX `lg_growth_cohort` ON `lg_leads` (`workspace_id`,`is_test`,`created_at`);
CREATE INDEX `lg_growth_delivery_lead` ON `lg_deliveries` (`workspace_id`,`lead_id`);
CREATE UNIQUE INDEX `lg_handoff_answer` ON `lg_core_handoffs` (`workspace_id`,`reply_to`);
CREATE INDEX `lg_handoff_recipient` ON `lg_core_handoffs` (`workspace_id`,`recipient_id`,`created_at`);
CREATE UNIQUE INDEX `lg_handoff_replay` ON `lg_core_handoffs` (`workspace_id`,`actor_id`,`request_id`);
CREATE INDEX `lg_handoff_sender` ON `lg_core_handoffs` (`workspace_id`,`sender_id`,`created_at`);
CREATE UNIQUE INDEX `lg_handoff_token_lookup` ON `lg_client_handoff_links` (`digest`);
CREATE UNIQUE INDEX `lg_intake_key_hash` ON `lg_intake_keys` (`key_hash`);
CREATE UNIQUE INDEX `lg_intake_submission_receipt` ON `lg_leads` (`workspace_id`,`source_id`,`external_id`,`submission_key`);
CREATE INDEX `lg_leads_assignee` ON `lg_leads` (`workspace_id`,`operator_id`);
CREATE INDEX `lg_leads_creative_stats` ON `lg_leads` (`workspace_id`,`creative`,`is_test`);
CREATE INDEX `lg_leads_email` ON `lg_leads` (`workspace_id`,`project_id`,`email`);
CREATE INDEX `lg_leads_phone` ON `lg_leads` (`workspace_id`,`project_id`,`phone`);
CREATE INDEX `lg_leads_scope` ON `lg_leads` (`workspace_id`,`project_id`,`team_id`,`created_at`);
CREATE UNIQUE INDEX lg_material_attribution ON lg_core_materials(workspace_id,source_id,creative_key);
CREATE INDEX lg_material_catalog ON lg_core_materials(workspace_id,archived,updated_at);
CREATE UNIQUE INDEX `lg_members_chatgpt_email` ON `lg_members` (`workspace_id`,`chatgpt_email`);
CREATE UNIQUE INDEX `lg_members_chatgpt_subject` ON `lg_members` (`workspace_id`,`chatgpt_subject`);
CREATE UNIQUE INDEX `lg_members_email` ON `lg_members` (`workspace_id`,`email`);
CREATE UNIQUE INDEX `lg_members_native_identity` ON `lg_members` (`workspace_id`,`user_id`);
CREATE UNIQUE INDEX `lg_onboarding_goal_checkpoint` ON `lg_core_onboarding_events` (`workspace_id`,`principal_id`,`scope_key`,`goal_revision`) WHERE step='goal';
CREATE UNIQUE INDEX `lg_onboarding_role_checkpoint` ON `lg_core_onboarding_events` (`workspace_id`,`principal_id`,`scope_key`) WHERE step='role';
CREATE UNIQUE INDEX `lg_operator_grant_unique` ON `lg_operator_grants` (`workspace_id`,`user_id`,`project_id`);
CREATE INDEX `lg_ops_partner_manager` ON `lg_ops_partners` (`workspace_id`,`manager_member_id`,`project_id`);
CREATE UNIQUE INDEX `lg_ops_partner_project_member` ON `lg_ops_partners` (`workspace_id`,`project_id`,`affiliate_member_id`);
CREATE UNIQUE INDEX `lg_ops_partner_source` ON `lg_ops_partners` (`workspace_id`,`source_id`);
CREATE UNIQUE INDEX `lg_ops_request_idempotency` ON `lg_ops_requests` (`workspace_id`,`created_by`,`request_id`);
CREATE INDEX `lg_outbound_event_lead` ON `lg_outbound_events` (`workspace_id`,`lead_id`,`occurred_at`);
CREATE INDEX `lg_owner_decision_expiry` ON `lg_core_owner_decisions` (`expires_at`);
CREATE INDEX `lg_password_attempts_expiry` ON `lg_password_attempts` (`expires_at`);
CREATE UNIQUE INDEX `lg_password_login` ON `lg_password_credentials` (`workspace_id`,`login`);
CREATE INDEX `lg_password_sessions_expiry` ON `lg_password_sessions` (`expires_at`);
CREATE INDEX `lg_password_sessions_member` ON `lg_password_sessions` (`workspace_id`,`member_id`);
CREATE INDEX `lg_payment_due` ON `lg_core_payment_versions` (`workspace_id`,`due_from`,`due_to`);
CREATE UNIQUE INDEX `lg_payment_request` ON `lg_core_payment_versions` (`workspace_id`,`created_by`,`request_id`);
CREATE UNIQUE INDEX `lg_payment_reversed` ON `lg_core_payment_versions` (`workspace_id`,`reversed_entry_id`);
CREATE UNIQUE INDEX `lg_payment_revision` ON `lg_core_payment_versions` (`workspace_id`,`plan_id`,`revision`);
CREATE INDEX `lg_projects_workspace` ON `lg_projects` (`workspace_id`);
CREATE UNIQUE INDEX `lg_requests_unique` ON `lg_requests` (`workspace_id`,`lead_id`,`kind`,`request_id`);
CREATE INDEX `lg_sources_scope` ON `lg_sources` (`workspace_id`,`project_id`,`team_id`);
CREATE UNIQUE INDEX `lg_spend_idempotency` ON `lg_spend` (`workspace_id`,`request_id`);
CREATE UNIQUE INDEX `lg_symbiotic_active_source` ON `lg_symbiotic_cases` (`workspace_id`,`kind`,`source_id`,`source_due`,`assignee_id`,`node_id`) WHERE cleared_at IS NULL;
CREATE INDEX `lg_symbiotic_person_day` ON `lg_symbiotic_cases` (`workspace_id`,`assignee_id`,`opened_day`);
CREATE INDEX `lg_symbiotic_recent` ON `lg_symbiotic_cases` (`workspace_id`,`opened_at`,`id`);
CREATE UNIQUE INDEX `lg_tags_unique` ON `lg_lead_tags` (`workspace_id`,`lead_id`,`tag`);
CREATE INDEX `lg_team_dot_recipient` ON `lg_team_dot_tasks` (`workspace_id`,`recipient_member_id`,`status`);
CREATE UNIQUE INDEX `lg_team_dot_task_idempotency` ON `lg_team_dot_tasks` (`workspace_id`,`created_by`,`request_id`);
CREATE INDEX `lg_technical_tools_workspace` ON `lg_technical_tools` (`workspace_id`,`active`);
CREATE INDEX platinum_tickets_expiry ON platinum_tickets(expires_at);
CREATE UNIQUE INDEX `mobile_member` ON `lg_mobile_dot_grants` (`workspace_id`,`member_id`);
CREATE UNIQUE INDEX `mobile_subject` ON `lg_mobile_dot_grants` (`origin`,`subject_hash`);
CREATE UNIQUE INDEX `lg_mobile_dot_pairing_code_hash_unique` ON `lg_mobile_dot_pairing` (`code_hash`);
CREATE INDEX `corp_vault_history` ON `corp_vault_audit` (`workspace_id`,`recorded_at`,`id`);
CREATE INDEX `corporation_usage_expiry` ON `corporation_usage_days` (`day`);
CREATE INDEX `lg_garage_campaigns_buyer` ON `lg_garage_campaigns` (`workspace_id`,`buyer_member_id`,`source_id`);
CREATE INDEX `lg_garage_conversions_due` ON `lg_garage_lead_conversions` (`state`,`next_attempt_at`,`lease_until`);
CREATE UNIQUE INDEX `lg_garage_browser_submission` ON `lg_garage_browser_conversions` (`workspace_id`,`page_id`,`submission_id`);
CREATE INDEX `lg_garage_browser_lead` ON `lg_garage_browser_conversions` (`workspace_id`,`lead_id`);
CREATE INDEX `lg_campaign_submit_date` ON `lg_garage_campaign_leads` (`workspace_id`,`campaign_id`,`submitted_at`);
CREATE INDEX `lg_campaign_confirm_date` ON `lg_garage_campaign_leads` (`workspace_id`,`campaign_id`,`confirmed_at`);
CREATE INDEX `lg_campaign_visit_date` ON `lg_garage_campaign_visits` (`workspace_id`,`campaign_id`,`visited_at`);
CREATE UNIQUE INDEX `lg_buyer_channel_source` ON `lg_buyer_channel_sources` (`workspace_id`,`source_id`);
CREATE INDEX `lg_garage_chat_limit_expiry` ON `lg_garage_chat_limits` (`expires`);
CREATE UNIQUE INDEX `lg_garage_chat_session` ON `lg_garage_chat_threads` (`workspace_id`,`is_test`,`room`,`origin`,`token_hash`);
CREATE INDEX `lg_garage_chat_queue` ON `lg_garage_chat_threads` (`workspace_id`,`is_test`,`room`,`project_id`,`visible`,`updated_at`);
CREATE INDEX `lg_garage_chat_day` ON `lg_garage_chat_visits` (`workspace_id`,`is_test`,`room`,`project_id`,`started_at`);
CREATE UNIQUE INDEX `lg_garage_chat_visit_link` ON `lg_garage_chat_visits` (`thread`);
CREATE INDEX `lg_agent_shift_call_period` ON `lg_agent_shift_calls` (`workspace_id`,`project_id`,`offered_at`);
CREATE INDEX `lg_agent_shift_call_owner` ON `lg_agent_shift_calls` (`workspace_id`,`user_id`,`state`,`disposition`);
CREATE UNIQUE INDEX `lg_agent_shift_receipt` ON `lg_agent_shift_events` (`workspace_id`,`user_id`,`receipt`);
CREATE INDEX `lg_agent_shift_event_timeline` ON `lg_agent_shift_events` (`shift_id`,`at`);
CREATE UNIQUE INDEX `lg_agent_one_open_shift` ON `lg_agent_shifts` (`workspace_id`,`user_id`) WHERE "lg_agent_shifts"."ended_at" IS NULL;
CREATE INDEX `lg_agent_shift_period` ON `lg_agent_shifts` (`workspace_id`,`project_id`,`started_at`);
CREATE UNIQUE INDEX `lg_shift_dial_provider_record` ON `lg_shift_outbound_attempts` (`workspace_id`,`extension`,`provider_call_id`);
CREATE UNIQUE INDEX `lg_shift_dial_attempt` ON `lg_shift_outbound_attempts` (`workspace_id`,`user_id`,`attempt_id`);
CREATE INDEX `lg_shift_dial_target_time` ON `lg_shift_outbound_attempts` (`workspace_id`,`extension`,`phone`,`offered_at`);
CREATE INDEX `lg_shift_dial_due` ON `lg_shift_outbound_attempts` (`checked_final`,`next_check_at`);
CREATE INDEX `lg_calls_shift_time` ON `lg_calls` (`workspace_id`,`occurred_at`);
CREATE UNIQUE INDEX `lg_garage_conversions_lead_provider_stage` ON `lg_garage_lead_conversions` (`workspace_id`,`lead_id`,`provider`,`event_stage`);
CREATE UNIQUE INDEX `lg_native_meta_submission_stage` ON `lg_native_meta_events` (`workspace_id`,`facebook_lead_id`,`event_name`);
CREATE INDEX `lg_native_meta_events_due` ON `lg_native_meta_events` (`state`,`next_attempt_at`,`lease_until`);
CREATE UNIQUE INDEX `lg_buyer_funding_name` ON `lg_buyer_funding_sources` (`workspace_id`,`cabinet`,`name_key`);
CREATE INDEX `lg_buyer_topups_by_source` ON `lg_buyer_funding_topups` (`workspace_id`,`funding_id`,`booked_on`);
CREATE UNIQUE INDEX `lg_buyer_daily_spend` ON `lg_spend` (`workspace_id`,`buyer_cabinet`,`source_id`,`buyer_report_day`,`buyer_funding_id`);
CREATE INDEX `lg_buyer_spend_by_funding` ON `lg_spend` (`workspace_id`,`buyer_cabinet`,`buyer_funding_id`);
CREATE UNIQUE INDEX `lg_doorway_pending_phone` ON `lg_doorway_callbacks` (`workspace_id`,`project_id`,`phone`);
CREATE INDEX `lg_doorway_expiry` ON `lg_doorway_callbacks` (`consent_at`);
CREATE UNIQUE INDEX `lg_doorway_measurement_receipts_reference_unique` ON `lg_doorway_measurement_receipts` (`reference`);
CREATE INDEX `lg_doorway_receipt_expiry` ON `lg_doorway_measurement_receipts` (`expires_at`);
CREATE INDEX `lg_traffic_report_timeline` ON `lg_traffic_report_events` (`workspace_id`,`report_id`,`kind`,`occurred_at`);
CREATE INDEX `lg_traffic_report_cabinet` ON `lg_traffic_report_events` (`workspace_id`,`cabinet`,`kind`,`occurred_at`);
CREATE INDEX `lg_telnyx_calls_manager` ON `lg_telnyx_calls` (`workspace_id`,`user_id`,`project_id`,`offered_at`,`id`);
CREATE INDEX `lg_telnyx_usage_by_number` ON `lg_telnyx_consumed` (`workspace_id`,`number`,`started_at`);
CREATE INDEX `lg_telnyx_usage_by_destination` ON `lg_telnyx_consumed` (`workspace_id`,`destination`,`started_at`);
CREATE UNIQUE INDEX `lg_campaign_landing_variant` ON `lg_campaign_landing_routes` (`workspace_id`,`campaign_id`,`variant`);
CREATE INDEX lg_telnyx_calls_lead_history ON lg_telnyx_calls(workspace_id,project_id,lead_id,offered_at,id);
CREATE UNIQUE INDEX `lg_missed_review_requests` ON `lg_missed_call_reviews` (`workspace_id`,`reviewer`,`request_id`);
CREATE INDEX `lg_phone_signal_window` ON `lg_phone_attempt_signals` (`workspace_id`,`received_at`);
CREATE INDEX `lg_phone_signal_rate` ON `lg_phone_attempt_signals` (`workspace_id`,`user_id`,`received_at`);
CREATE INDEX `lg_comments_by_author_time` ON `lg_lead_comments` (`workspace_id`,`lead_id`,`author_id`,`created_at`);
CREATE INDEX `lg_shift_dial_review_time` ON `lg_shift_outbound_attempts` (`workspace_id`,`offered_at`);
CREATE INDEX `lg_shift_dial_review_contact` ON `lg_shift_outbound_attempts` (`workspace_id`,`project_id`,`phone`,`offered_at`);
CREATE INDEX `lg_shift_dial_review_lead` ON `lg_shift_outbound_attempts` (`workspace_id`,`project_id`,`lead_id`,`offered_at`);
CREATE INDEX `lg_telnyx_calls_offered` ON `lg_telnyx_calls` (`workspace_id`,`provider_id`,`offered_at`);
CREATE INDEX `lg_telnyx_calls_by_phone` ON `lg_telnyx_calls` (`workspace_id`,`project_id`,`remote_number`,`offered_at`);
CREATE INDEX `lg_telnyx_usage_window` ON `lg_telnyx_consumed` (`workspace_id`,`started_at`);
CREATE UNIQUE INDEX `lg_adu_territory_request` ON `lg_adu_territories` (`workspace_id`,`changed_by`,`request_id`);
CREATE UNIQUE INDEX `lg_telnyx_line_hold_request` ON `lg_telnyx_line_holds` (`workspace_id`,`changed_by`,`request_id`);
CREATE UNIQUE INDEX `lg_buyer_spend_revision` ON `lg_buyer_spend_changes` (`workspace_id`,`entry_id`,`revision`);
CREATE INDEX `lg_buyer_spend_inbox` ON `lg_buyer_spend_changes` (`workspace_id`);
CREATE INDEX `lg_shift_due` ON `lg_shift_deadlines` (`workspace_id`,`due_at`) WHERE "lg_shift_deadlines"."due_at" IS NOT NULL;
CREATE UNIQUE INDEX `lg_shift_edit_request` ON `lg_shift_edits` (`workspace_id`,`actor_id`,`request_id`);
CREATE INDEX `lg_shift_edit_history` ON `lg_shift_edits` (`workspace_id`,`shift_id`,`at`);
CREATE UNIQUE INDEX `lg_shift_plan_request` ON `lg_shift_plans` (`workspace_id`,`actor_id`,`request_id`);
CREATE UNIQUE INDEX `lg_team_calendars_hash_unique` ON `lg_team_calendars` (`hash`);
CREATE UNIQUE INDEX `lg_team_google_subject` ON `lg_team_google` (`workspace_id`,`subject`);
CREATE INDEX `lg_team_login_expiry` ON `lg_team_login_state` (`expires`);
CREATE INDEX `lg_team_agenda` ON `lg_team_meetings` (`workspace_id`,`starts`);
CREATE UNIQUE INDEX `lg_team_messages_id_unique` ON `lg_team_messages` (`id`);
CREATE INDEX `lg_team_room` ON `lg_team_messages` (`workspace_id`,`channel`,`seq`);
CREATE UNIQUE INDEX `lg_team_google_address` ON `lg_team_profiles` (`workspace_id`,`google_email`);
CREATE INDEX `lg_team_review` ON `lg_team_requests` (`workspace_id`,`department`,`state`,`created_at`);
CREATE INDEX `lg_team_requester` ON `lg_team_requests` (`workspace_id`,`member_id`,`created_at`);
CREATE UNIQUE INDEX `lg_team_matched` ON `lg_team_requests` (`workspace_id`,`transfer`);
CREATE INDEX `lg_team_expiry` ON `lg_team_sessions` (`expires`);
CREATE INDEX `lg_team_principal` ON `lg_team_sessions` (`workspace_id`,`member_id`);
CREATE INDEX `lg_team_tx_time` ON `lg_team_transfers` (`workspace_id`,`contract`,`block_time`);
CREATE UNIQUE INDEX `lg_team_address` ON `lg_team_wallets` (`workspace_id`,`address`,`contract`);
CREATE INDEX `lg_team_task_record` ON `lg_team_task_links` (`workspace_id`,`kind`,`record_id`);
CREATE INDEX `lg_team_device_check` ON `lg_team_alert_devices` (`next_check`);
CREATE INDEX `lg_team_device_owner` ON `lg_team_alert_devices` (`workspace_id`,`member_id`);
CREATE INDEX `lg_team_read_expiry` ON `lg_team_alert_reads` (`seen_at`);
CREATE INDEX `lg_astra_action_date` ON `lg_astra_actions` (`created_at`);
CREATE INDEX `lg_astra_first_date` ON `lg_astra_firsts` (`workspace_id`,`member_id`,`created_at`);
CREATE UNIQUE INDEX `lg_astra_devices_proof_unique` ON `lg_astra_devices` (`proof`);
CREATE UNIQUE INDEX `lg_astra_devices_child_unique` ON `lg_astra_devices` (`child`);
CREATE INDEX `lg_astra_devices_member` ON `lg_astra_devices` (`workspace_id`,`member_id`,`identity`);
CREATE INDEX `lg_astra_earned` ON `lg_astra_grades` (`workspace_id`,`member_id`,`closed_at`);
CREATE INDEX `lg_astra_recent_reviews` ON `lg_astra_reviews` (`workspace_id`,`day`);
CREATE UNIQUE INDEX `lg_astra_studio_once` ON `lg_astra_studio` (`workspace_id`,`editor`,`nonce`);
CREATE INDEX `lg_astra_studio_by_creator` ON `lg_astra_studio` (`workspace_id`,`author`,`project_id`,`created_at`);
CREATE INDEX `lg_astra_studio_by_queue` ON `lg_astra_studio` (`workspace_id`,`stage`,`created_at`);
CREATE INDEX `lg_chat_typing` ON `lg_chat_activity` (`workspace_id`,`channel`,`expires`);
CREATE INDEX `lg_chat_saved` ON `lg_chat_marks` (`workspace_id`,`seat`,`saved_at`);
CREATE INDEX `lg_chat_highlight_order` ON `lg_chat_highlights` (`workspace_id`,`channel`,`pinned_at`);
CREATE UNIQUE INDEX `lg_astra_windows_child_unique` ON `lg_astra_windows` (`child`);
CREATE INDEX `lg_astra_windows_parent` ON `lg_astra_windows` (`parent`);
CREATE INDEX `lg_astra_windows_expiry` ON `lg_astra_windows` (`expires`);
CREATE INDEX `lg_astra_windows_seat` ON `lg_astra_windows` (`workspace_id`,`member_id`);
CREATE INDEX `lg_work_parent` ON `lg_work_cards` (`workspace_id`,`parent`);
CREATE INDEX `lg_work_change` ON `lg_work_history` (`workspace_id`,`task_id`,`updated_at`);
CREATE INDEX `lg_work_view_scope` ON `lg_work_views` (`workspace_id`,`visibility`,`archived`);
CREATE INDEX `lg_work_time_task` ON `lg_work_time` (`workspace_id`,`task_id`,`started`);
CREATE UNIQUE INDEX `lg_work_one_timer` ON `lg_work_time` (`workspace_id`,`seat`);
CREATE INDEX `lg_astra_private_log` ON `lg_astra_turns` (`workspace_id`,`seat`,`hidden`,`requested_at`);
CREATE INDEX `lg_astra_inflight` ON `lg_astra_turns` (`workspace_id`,`seat`,`device`,`state`,`requested_at`);
CREATE INDEX `lg_astra_measured` ON `lg_astra_turns` (`workspace_id`,`finished_at`,`member_id`);
CREATE INDEX `lg_chat_my_queue` ON `lg_chat_outbox` (`workspace_id`,`seat`,`target`,`due_at`);
CREATE INDEX `lg_chat_delivery` ON `lg_chat_outbox` (`state`,`due_at`);
CREATE INDEX `lg_chat_roster` ON `lg_chat_participants` (`workspace_id`,`member_id`,`grant_rev`,`principal`);
CREATE INDEX `lg_chat_results` ON `lg_chat_polls` (`workspace_id`,`channel`,`message_id`);
CREATE INDEX `lg_chat_topics` ON `lg_chat_spaces` (`workspace_id`,`parent_channel`,`closed_at`);
CREATE INDEX `lg_astra_highlight_day` ON `lg_astra_highlights` (`workspace_id`,`identity`,`day`,`id`);
CREATE UNIQUE INDEX `lg_ap_entry_mutation` ON `lg_ap_entries` (`workspace_id`,`request_id`,`revision`);
CREATE UNIQUE INDEX `lg_ap_once_reversed` ON `lg_ap_entries` (`workspace_id`,`reverses`);
CREATE INDEX `lg_ap_register` ON `lg_ap_entries` (`workspace_id`,`day`,`currency`);
CREATE UNIQUE INDEX `lg_ap_unique_invoice` ON `lg_ap_cases` (`workspace_id`,`invoice_key`);
CREATE UNIQUE INDEX `lg_ap_unique_bank` ON `lg_ap_cases` (`workspace_id`,`bank_key`);
CREATE INDEX `lg_ap_by_stage` ON `lg_ap_cases` (`workspace_id`,`stage`,`booked`);
CREATE UNIQUE INDEX `lg_ap_unique_proof` ON `lg_ap_proof` (`workspace_id`,`request_id`,`digest`);
CREATE INDEX `lg_ap_proof_search` ON `lg_ap_proof` (`workspace_id`,`digest`);
CREATE UNIQUE INDEX `lg_ap_idempotent` ON `lg_ap_trail` (`workspace_id`,`token`);
CREATE INDEX `lg_ap_by_actor` ON `lg_ap_trail` (`workspace_id`,`actor`,`created_at`);
CREATE UNIQUE INDEX `lg_wallet_child` ON `lg_wallet_links` (`workspace_id`,`family`,`slot`);
CREATE UNIQUE INDEX `lg_wallet_receipt` ON `lg_wallet_links` (`workspace_id`,`receipt`);
CREATE UNIQUE INDEX `lg_wallet_obligation` ON `lg_wallet_orders` (`workspace_id`,`reserved`);
CREATE UNIQUE INDEX `lg_wallet_broadcast` ON `lg_wallet_orders` (`workspace_id`,`tx_id`);
CREATE INDEX `lg_wallet_history` ON `lg_wallet_orders` (`workspace_id`,`request_id`,`updated_at`);
CREATE INDEX `lg_wallet_signing` ON `lg_wallet_orders` (`workspace_id`,`wallet_id`,`phase`);
CREATE INDEX `lg_bos_history` ON `lg_bos_operations` (`workspace_id`,`seat`,`updated_at`,`id`);
CREATE INDEX `lg_bos_attention` ON `lg_bos_operations` (`workspace_id`,`seat`,`phase`);
CREATE UNIQUE INDEX `lg_bos_slack_pair` ON `lg_bos_slack_grants` (`workspace_id`,`external_id`);
CREATE INDEX `lg_bos_slack_expiry` ON `lg_bos_slack_writes` (`started_at`);
CREATE INDEX `lg_bos_mirrors_due` ON `lg_bos_mirrors` (`due`,`lease_until`);
CREATE INDEX `lg_bos_key_expiry` ON `lg_bos_key_challenges` (`expires`);
CREATE UNIQUE INDEX `lg_bos_login_unique` ON `lg_bos_login_keys` (`workspace_id`,`provider`,`reference`);
CREATE INDEX `lg_bos_login_seat` ON `lg_bos_login_keys` (`workspace_id`,`seat`,`stamp`,`provider`);
CREATE UNIQUE INDEX `lg_buyer_zap_link` ON `lg_buyer_zap_checks` (`workspace_id`,`member_id`,`cabinet`,`zap_id`);
CREATE UNIQUE INDEX `lg_telnyx_line_limit_request` ON `lg_telnyx_line_limits` (`workspace_id`,`changed_by`,`request_id`);
CREATE UNIQUE INDEX `lg_customer_by_contact` ON `lg_customer_numbers` (`workspace_id`,`contact_id`);
CREATE UNIQUE INDEX `lg_sale_prompt_message` ON `lg_sale_prompts` (`workspace_id`,`sender`,`message_id`);
CREATE INDEX `lg_sale_prompt_expiry` ON `lg_sale_prompts` (`expires_at`);
CREATE UNIQUE INDEX `lg_sold_receipt` ON `lg_sold_orders` (`workspace_id`,`receipt`);
CREATE INDEX `lg_sold_desk_date` ON `lg_sold_orders` (`workspace_id`,`project_id`,`sold_at`,`manager_id`);
CREATE INDEX `lg_events_lead_time` ON `lg_events` (`workspace_id`,`lead_id`,`type`,`occurred_at`);
CREATE INDEX `lg_leads_customer` ON `lg_leads` (`workspace_id`,`contact_id`,`project_id`);
CREATE INDEX `lg_leads_contact_policy` ON `lg_leads` (`workspace_id`,`phone`) WHERE "lg_leads"."is_test"=0;
CREATE INDEX `lg_telnyx_calls_line_history` ON `lg_telnyx_calls` (`workspace_id`,`provider_id`,`line_number`,`offered_at`,`id`);
CREATE INDEX `ym_frontier_history` ON `ym_frontier_events` (`seat`,`at`);
CREATE INDEX `ym_frontier_log` ON `ym_frontier_events` (`at`);
CREATE INDEX `ym_frontier_active` ON `ym_frontier_grants` (`seat`,`expires`);
CREATE INDEX `ym_frontier_expiry` ON `ym_frontier_grants` (`expires`);
CREATE INDEX `ym_native_inbox_window` ON `ym_native_inbox` (`channel`,`kind`,`at`);
CREATE VIEW `lg_core_onboarding_roster` AS WITH roster(workspace_id,principal_id,name,app_role,member_state,scope_key) AS (
  SELECT 'leadgen-sites-v1','@owner','Owner','owner','active','owner'
  UNION ALL SELECT workspace_id,id,name,app_role,status,app_role||':'||project_ids_json
    FROM lg_members WHERE status IN ('pending','active')
), progress AS (
  SELECT r.*,EXISTS(SELECT 1 FROM lg_core_onboarding_events e WHERE e.workspace_id=r.workspace_id AND e.principal_id=r.principal_id AND e.scope_key=r.scope_key AND e.step='role') AS role_read,
    EXISTS(SELECT 1 FROM lg_core_goals g JOIN lg_core_onboarding_events e ON e.workspace_id=g.workspace_id
      AND e.goal_revision BETWEEN g.content_revision AND g.revision
      WHERE g.workspace_id=r.workspace_id AND g.id='office-onboarding-financial-plan' AND g.stage IN ('active','completed')
      AND e.principal_id=r.principal_id AND e.scope_key=r.scope_key AND e.step='goal') AS goal_read FROM roster r
) SELECT *,CAST(member_state='active' AND role_read=1 AND goal_read=1 AS INTEGER) AS ready FROM progress;
CREATE TRIGGER lg_outbound_consent_change AFTER UPDATE OF consent_allowed,is_test ON lg_leads
WHEN NEW.consent_allowed<>1 OR NEW.is_test<>0
BEGIN
 UPDATE lg_event_queue SET state='cancelled',error_code='lead_not_sendable',updated_at=NEW.updated_at
 WHERE workspace_id=NEW.workspace_id AND state IN ('queued','retry') AND event_id IN (SELECT id FROM lg_outbound_events WHERE workspace_id=NEW.workspace_id AND lead_id=NEW.id);
END;
CREATE TRIGGER lg_outbound_delivery AFTER INSERT ON lg_deliveries
BEGIN
 INSERT INTO lg_outbound_events(id,workspace_id,lead_id,project_id,source_id,team_id,client_id,type,payload_json,attribution_json,occurred_at)
 SELECT 'delivery:'||NEW.id,l.workspace_id,l.id,l.project_id,l.source_id,l.team_id,NEW.client_id,'lead.routed',
 json_object('schemaVersion',1,'eventId','delivery:'||NEW.id,'type','lead.routed','occurredAt',NEW.created_at,'leadId',l.id,'projectId',l.project_id,'status','assigned'),
 json_object('externalId',l.external_id,'campaign',l.campaign,'creative',l.creative,'subid',l.subid),NEW.created_at
 FROM lg_leads l WHERE l.id=NEW.lead_id AND l.workspace_id=NEW.workspace_id AND l.project_id=NEW.project_id AND l.is_test=0 AND l.consent_allowed=1;
END;
CREATE TRIGGER lg_outbound_destination_change AFTER UPDATE ON lg_event_destinations
BEGIN
 UPDATE lg_event_queue SET state='cancelled',error_code='destination_changed',updated_at=NEW.updated_at
 WHERE destination_id=NEW.id AND workspace_id=NEW.workspace_id AND state IN ('queued','retry') AND (NEW.active<>1 OR destination_revision<>NEW.revision);
END;
CREATE TRIGGER lg_outbound_fanout AFTER INSERT ON lg_outbound_events
BEGIN
 INSERT INTO lg_event_queue(id,workspace_id,destination_id,event_id,destination_revision,state,attempts,next_attempt_at,created_at,updated_at)
 SELECT 'queue:'||d.id||':'||NEW.id,NEW.workspace_id,d.id,NEW.id,d.revision,'queued',0,NEW.occurred_at,NEW.occurred_at,NEW.occurred_at
 FROM lg_event_destinations d WHERE d.workspace_id=NEW.workspace_id AND d.project_id=NEW.project_id AND d.active=1
 AND (d.scope_type='project' OR (d.scope_type='source' AND d.source_id=NEW.source_id) OR (d.scope_type='client' AND (d.client_id=NEW.client_id OR (NEW.client_id IS NULL AND EXISTS(SELECT 1 FROM lg_deliveries transfer WHERE transfer.workspace_id=NEW.workspace_id AND transfer.lead_id=NEW.lead_id AND transfer.client_id=d.client_id AND transfer.state IN ('queued','accepted','unknown'))))))
 AND EXISTS(SELECT 1 FROM json_each(d.events_json) WHERE value=NEW.type);
END;
CREATE TRIGGER lg_outbound_feedback AFTER INSERT ON lg_feedback
BEGIN
 INSERT INTO lg_outbound_events(id,workspace_id,lead_id,project_id,source_id,team_id,client_id,type,payload_json,attribution_json,occurred_at)
 SELECT 'feedback:'||NEW.id,l.workspace_id,l.id,l.project_id,l.source_id,l.team_id,d.client_id,'client.feedback',
 json_object('schemaVersion',1,'eventId','feedback:'||NEW.id,'type','client.feedback','occurredAt',NEW.occurred_at,'leadId',l.id,'projectId',l.project_id,'status',NEW.status),
 json_object('externalId',l.external_id,'campaign',l.campaign,'creative',l.creative,'subid',l.subid),NEW.occurred_at
 FROM lg_deliveries d JOIN lg_leads l ON l.id=d.lead_id AND l.workspace_id=d.workspace_id
 WHERE d.id=NEW.delivery_id AND d.workspace_id=NEW.workspace_id AND d.client_id=NEW.client_id AND l.is_test=0 AND l.consent_allowed=1;
END;
CREATE TRIGGER lg_outbound_job_insert AFTER INSERT ON lg_field_jobs
BEGIN
 INSERT INTO lg_outbound_events(id,workspace_id,lead_id,project_id,source_id,team_id,type,payload_json,attribution_json,occurred_at)
 SELECT 'job:'||NEW.id||':'||NEW.revision,l.workspace_id,l.id,l.project_id,l.source_id,l.team_id,'job.assigned',
 json_object('schemaVersion',1,'eventId','job:'||NEW.id||':'||NEW.revision,'type','job.assigned','occurredAt',NEW.updated_at,'leadId',l.id,'projectId',l.project_id,'jobId',NEW.id,'status',NEW.status),
 json_object('externalId',l.external_id,'campaign',l.campaign,'creative',l.creative,'subid',l.subid),NEW.updated_at
 FROM lg_leads l WHERE l.id=NEW.lead_id AND l.workspace_id=NEW.workspace_id AND l.project_id=NEW.project_id AND l.is_test=0 AND l.consent_allowed=1;
END;
CREATE TRIGGER lg_outbound_job_update AFTER UPDATE ON lg_field_jobs
WHEN NEW.status<>OLD.status OR NEW.worker_member_id IS NOT OLD.worker_member_id
BEGIN
 INSERT INTO lg_outbound_events(id,workspace_id,lead_id,project_id,source_id,team_id,type,payload_json,attribution_json,occurred_at)
 SELECT 'job:'||NEW.id||':'||NEW.revision,l.workspace_id,l.id,l.project_id,l.source_id,l.team_id,'job.updated',
 json_object('schemaVersion',1,'eventId','job:'||NEW.id||':'||NEW.revision,'type','job.updated','occurredAt',NEW.updated_at,'leadId',l.id,'projectId',l.project_id,'jobId',NEW.id,'status',NEW.status),
 json_object('externalId',l.external_id,'campaign',l.campaign,'creative',l.creative,'subid',l.subid),NEW.updated_at
 FROM lg_leads l WHERE l.id=NEW.lead_id AND l.workspace_id=NEW.workspace_id AND l.project_id=NEW.project_id AND l.is_test=0 AND l.consent_allowed=1;
END;
CREATE TRIGGER lg_outbound_lead_event AFTER INSERT ON lg_events
WHEN NEW.type IN ('lead.received','lead.qualify','lead.assign')
BEGIN
 INSERT INTO lg_outbound_events(id,workspace_id,lead_id,project_id,source_id,team_id,type,payload_json,attribution_json,occurred_at)
 SELECT 'event:'||NEW.id,l.workspace_id,l.id,l.project_id,l.source_id,l.team_id,NEW.type,
 json_object('schemaVersion',1,'eventId','event:'||NEW.id,'type',NEW.type,'occurredAt',NEW.occurred_at,'leadId',l.id,'projectId',l.project_id,'qualityStatus',l.quality_status,'qualityReason',CASE WHEN l.quality_reason IN ('invalid_phone','invalid_zip','out_of_zone','duplicate') THEN l.quality_reason ELSE NULL END,'confirmationStatus',l.confirmation_status,'callbackAt',l.callback_at,'assigned',json(CASE WHEN l.operator_id IS NULL THEN 'false' ELSE 'true' END)),
 json_object('externalId',l.external_id,'campaign',l.campaign,'creative',l.creative,'subid',l.subid),NEW.occurred_at
 FROM lg_leads l WHERE l.id=NEW.lead_id AND l.workspace_id=NEW.workspace_id AND l.is_test=0 AND l.consent_allowed=1;
END;
CREATE TRIGGER lg_revoke_password_sessions AFTER UPDATE OF status ON lg_members
WHEN NEW.status <> 'active'
BEGIN
  DELETE FROM lg_password_sessions WHERE workspace_id=NEW.workspace_id AND member_id=NEW.id;
END;
CREATE TRIGGER platinum_audit_insert AFTER INSERT ON platinum_projects BEGIN INSERT INTO platinum_audit(project_id,actor_id,request_id,action,revision) VALUES(NEW.project_id,NEW.last_actor,NEW.last_request,NEW.last_command,NEW.version); END;
CREATE TRIGGER platinum_audit_update AFTER UPDATE ON platinum_projects BEGIN INSERT INTO platinum_audit(project_id,actor_id,request_id,action,revision) VALUES(NEW.project_id,NEW.last_actor,NEW.last_request,NEW.last_command,NEW.version); END;
CREATE TRIGGER platinum_member_add AFTER INSERT ON platinum_members BEGIN INSERT INTO platinum_audit(project_id,actor_id,request_id,action,revision) VALUES(NEW.project_id,NEW.changed_by,NEW.actor_id,'member.'||NEW.role,NEW.revision); END;
CREATE TRIGGER platinum_member_change AFTER UPDATE ON platinum_members BEGIN INSERT INTO platinum_audit(project_id,actor_id,request_id,action,revision) VALUES(NEW.project_id,NEW.changed_by,NEW.actor_id,'member.'||NEW.role,NEW.revision); END;
CREATE TRIGGER lg_native_meta_withdrawal AFTER UPDATE OF consent_json,is_test ON lg_leads
WHEN NEW.is_test<>0 OR json_extract(NEW.consent_json,'$.allowed')=0 OR json_extract(NEW.consent_json,'$.withdrawnAt') IS NOT NULL
BEGIN
  UPDATE lg_native_meta_events SET state='cancelled',last_error='lead_not_sendable',next_attempt_at=NULL
  WHERE workspace_id=NEW.workspace_id AND facebook_lead_id=substr(NEW.external_id,4) AND lead_id=NEW.id AND state='pending';
END;
CREATE TRIGGER lg_shift_plans_no_update BEFORE UPDATE ON lg_shift_plans
BEGIN
  SELECT RAISE(ABORT, 'Shift history is append-only');
END;
CREATE TRIGGER lg_shift_plans_no_delete BEFORE DELETE ON lg_shift_plans
BEGIN
  SELECT RAISE(ABORT, 'Shift history is append-only');
END;
CREATE TRIGGER lg_shift_edits_no_update BEFORE UPDATE ON lg_shift_edits
BEGIN
  SELECT RAISE(ABORT, 'Shift history is append-only');
END;
CREATE TRIGGER lg_shift_edits_no_delete BEFORE DELETE ON lg_shift_edits
BEGIN
  SELECT RAISE(ABORT, 'Shift history is append-only');
END;
CREATE TRIGGER lg_team_member_revision AFTER UPDATE ON lg_members
WHEN NEW.revision IS NOT OLD.revision OR NEW.status <> 'active' OR NEW.user_id IS NOT OLD.user_id
BEGIN
  DELETE FROM lg_team_sessions WHERE workspace_id=OLD.workspace_id AND member_id=OLD.id;
  DELETE FROM lg_team_calendars WHERE workspace_id=OLD.workspace_id AND member_id=OLD.id;
  DELETE FROM lg_team_icloud WHERE workspace_id=OLD.workspace_id AND member_id=OLD.id;
  DELETE FROM lg_team_grants WHERE workspace_id=OLD.workspace_id AND member_id=OLD.id
    AND (NEW.status <> 'active' OR NEW.user_id IS NOT OLD.user_id OR NEW.email IS NOT OLD.email
      OR NEW.chatgpt_email IS NOT OLD.chatgpt_email);
END;
CREATE TRIGGER lg_team_member_removed AFTER DELETE ON lg_members
BEGIN
  DELETE FROM lg_team_sessions WHERE workspace_id=OLD.workspace_id AND member_id=OLD.id;
  DELETE FROM lg_team_calendars WHERE workspace_id=OLD.workspace_id AND member_id=OLD.id;
  DELETE FROM lg_team_icloud WHERE workspace_id=OLD.workspace_id AND member_id=OLD.id;
  DELETE FROM lg_team_grants WHERE workspace_id=OLD.workspace_id AND member_id=OLD.id;
  DELETE FROM lg_team_google WHERE workspace_id=OLD.workspace_id AND member_id=OLD.id;
  DELETE FROM lg_team_profiles WHERE workspace_id=OLD.workspace_id AND member_id=OLD.id;
  DELETE FROM lg_team_read WHERE workspace_id=OLD.workspace_id AND member_id=OLD.id;
END;
CREATE TRIGGER lg_astra_task_closed AFTER UPDATE OF status,assignee_id ON lg_core_plan_entries
WHEN OLD.kind='task' AND (NEW.assignee_id IS NOT OLD.assignee_id OR NEW.status NOT IN ('planned','active'))
BEGIN
  UPDATE lg_astra_companions SET focus=NULL,started=NULL,revision=revision+1,updated_at=NEW.updated_at
    WHERE workspace_id=OLD.workspace_id AND member_id=OLD.assignee_id AND focus=OLD.id;
END;
CREATE TRIGGER lg_astra_task_removed AFTER DELETE ON lg_core_plan_entries
WHEN OLD.kind='task'
BEGIN
  UPDATE lg_astra_companions SET focus=NULL,started=NULL,revision=revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
    WHERE workspace_id=OLD.workspace_id AND member_id=OLD.assignee_id AND focus=OLD.id;
END;
CREATE TRIGGER lg_astra_new_principal AFTER UPDATE OF user_id ON lg_members
WHEN OLD.user_id IS NOT NULL AND OLD.user_id IS NOT NEW.user_id
BEGIN
  DELETE FROM lg_team_provider_state WHERE workspace_id=OLD.workspace_id AND member_id=OLD.id;
  DELETE FROM lg_team_google WHERE workspace_id=OLD.workspace_id AND member_id=OLD.id;
END;
CREATE TRIGGER lg_astra_member_removed AFTER DELETE ON lg_members
BEGIN
  DELETE FROM lg_team_provider_state WHERE workspace_id=OLD.workspace_id AND member_id=OLD.id;
  DELETE FROM lg_astra_companions WHERE workspace_id=OLD.workspace_id AND member_id=OLD.id;
  DELETE FROM lg_astra_flights WHERE workspace_id=OLD.workspace_id AND member_id=OLD.id;
END;
CREATE TRIGGER lg_astra_task_initial AFTER INSERT ON lg_core_plan_entries
WHEN NEW.kind='task' AND NEW.status='done'
BEGIN
 INSERT OR IGNORE INTO lg_astra_firsts(workspace_id,member_id,task_id,step_id,created_at)
 VALUES(NEW.workspace_id,NEW.assignee_id,NEW.id,'',NEW.updated_at);
END;
CREATE TRIGGER lg_astra_task_first AFTER UPDATE OF status ON lg_core_plan_entries
WHEN NEW.kind='task' AND NEW.status='done' AND OLD.status<>'done'
BEGIN
 INSERT OR IGNORE INTO lg_astra_firsts(workspace_id,member_id,task_id,step_id,created_at)
 VALUES(NEW.workspace_id,NEW.assignee_id,NEW.id,'',NEW.updated_at);
END;
CREATE TRIGGER lg_astra_step_initial AFTER INSERT ON lg_team_task_steps
WHEN NEW.done=1
BEGIN
 INSERT OR IGNORE INTO lg_astra_firsts(workspace_id,member_id,task_id,step_id,created_at)
 SELECT workspace_id,assignee_id,id,NEW.id,NEW.updated_at FROM lg_core_plan_entries
 WHERE workspace_id=NEW.workspace_id AND id=NEW.task_id AND kind='task';
END;
CREATE TRIGGER lg_astra_step_first AFTER UPDATE OF done ON lg_team_task_steps
WHEN NEW.done=1 AND NEW.removed=0 AND OLD.done=0
BEGIN
 INSERT OR IGNORE INTO lg_astra_firsts(workspace_id,member_id,task_id,step_id,created_at)
 SELECT workspace_id,assignee_id,id,NEW.id,NEW.updated_at FROM lg_core_plan_entries
 WHERE workspace_id=NEW.workspace_id AND id=NEW.task_id AND kind='task';
END;
CREATE TRIGGER lg_astra_path_removed AFTER DELETE ON lg_members
BEGIN
 DELETE FROM lg_astra_actions WHERE workspace_id=OLD.workspace_id AND identity IN
   (SELECT identity FROM lg_astra_journeys WHERE workspace_id=OLD.workspace_id AND member_id=OLD.id);
 DELETE FROM lg_astra_journeys WHERE workspace_id=OLD.workspace_id AND member_id=OLD.id;
 DELETE FROM lg_astra_firsts WHERE workspace_id=OLD.workspace_id AND member_id=OLD.id;
END;
CREATE TRIGGER lg_astra_device_out AFTER DELETE ON lg_team_sessions
BEGIN
 DELETE FROM lg_astra_devices WHERE child=OLD.hash OR (parent=OLD.hash AND child IS NULL);
END;
CREATE TRIGGER lg_astra_grade_first AFTER INSERT ON lg_astra_firsts
WHEN NEW.step_id=''
BEGIN
 INSERT INTO lg_astra_grades(workspace_id,task_id,closed_at,due,member_id,subject,receipt)
 SELECT e.workspace_id,e.id,NEW.created_at,e.end_date,NEW.member_id,
  CASE WHEN NEW.member_id='@owner' THEN o.subject ELSE m.user_id END,e.mutation_id
 FROM lg_core_plan_entries e
 LEFT JOIN lg_members m ON m.workspace_id=e.workspace_id AND m.id=NEW.member_id
 LEFT JOIN lg_owner_chatgpt_identity o ON o.workspace_id=e.workspace_id
 WHERE e.workspace_id=NEW.workspace_id AND e.id=NEW.task_id AND e.kind='task'
 ON CONFLICT(workspace_id,task_id) DO UPDATE SET closed_at=excluded.closed_at,due=excluded.due,
   member_id=excluded.member_id,subject=excluded.subject,receipt=excluded.receipt
 WHERE lg_astra_grades.closed_at IS NULL;
END;
CREATE TRIGGER lg_astra_grade_deleted AFTER DELETE ON lg_core_plan_entries
WHEN OLD.kind='task'
BEGIN
 DELETE FROM lg_astra_grades WHERE workspace_id=OLD.workspace_id AND task_id=OLD.id;
 DELETE FROM lg_astra_firsts WHERE workspace_id=OLD.workspace_id AND task_id=OLD.id;
END;
CREATE TRIGGER lg_astra_day_removed AFTER DELETE ON lg_members
BEGIN
 DELETE FROM lg_astra_digest_settings WHERE workspace_id=OLD.workspace_id AND member_id=OLD.id;
 DELETE FROM lg_astra_hours WHERE workspace_id=OLD.workspace_id AND member_id=OLD.id;
 DELETE FROM lg_astra_reviews WHERE workspace_id=OLD.workspace_id AND member_id=OLD.id;
END;
CREATE TRIGGER lg_astra_guide_removed AFTER DELETE ON lg_members
BEGIN
 DELETE FROM lg_astra_guides WHERE workspace_id=OLD.workspace_id AND member_id=OLD.id;
END;
CREATE TRIGGER lg_astra_window_close AFTER DELETE ON lg_astra_windows WHEN OLD.child IS NOT NULL
BEGIN
 DELETE FROM lg_team_sessions WHERE OLD.mode='sso' AND hash=OLD.child;
 DELETE FROM lg_password_sessions WHERE OLD.mode='password' AND token_hash=OLD.child;
END;
CREATE TRIGGER lg_astra_window_team_out AFTER DELETE ON lg_team_sessions
BEGIN
 DELETE FROM lg_astra_windows WHERE mode='sso' AND (parent=OLD.hash OR child=OLD.hash);
END;
CREATE TRIGGER lg_astra_window_password_out AFTER DELETE ON lg_password_sessions
BEGIN
 DELETE FROM lg_astra_windows WHERE mode='password' AND (parent=OLD.token_hash OR child=OLD.token_hash);
END;
CREATE TRIGGER lg_astra_window_member AFTER UPDATE OF revision,status,user_id ON lg_members
WHEN OLD.revision<>NEW.revision OR OLD.status<>NEW.status OR OLD.user_id IS NOT NEW.user_id
BEGIN
 DELETE FROM lg_astra_windows WHERE workspace_id=OLD.workspace_id AND member_id=OLD.id;
END;
CREATE TRIGGER lg_astra_window_removed AFTER DELETE ON lg_members
BEGIN
 DELETE FROM lg_astra_windows WHERE workspace_id=OLD.workspace_id AND member_id=OLD.id;
END;
CREATE TRIGGER lg_astra_window_profile_new AFTER INSERT ON lg_team_profiles
BEGIN
 DELETE FROM lg_astra_windows WHERE workspace_id=NEW.workspace_id AND member_id=NEW.member_id;
END;
CREATE TRIGGER lg_astra_window_profile_update AFTER UPDATE OF department,approver,google_email ON lg_team_profiles
WHEN OLD.department IS NOT NEW.department OR OLD.approver IS NOT NEW.approver OR OLD.google_email IS NOT NEW.google_email
BEGIN
 DELETE FROM lg_astra_windows WHERE workspace_id=OLD.workspace_id AND member_id=OLD.member_id;
END;
CREATE TRIGGER lg_astra_window_profile_removed AFTER DELETE ON lg_team_profiles
BEGIN
 DELETE FROM lg_astra_windows WHERE workspace_id=OLD.workspace_id AND member_id=OLD.member_id;
END;
CREATE TRIGGER lg_bos_mirror_paused AFTER DELETE ON lg_team_grants WHEN OLD.purpose='mirror'
BEGIN
  UPDATE lg_bos_mirrors SET mode='paused',status='paused',lease=NULL,lease_until=0,version=lower(hex(randomblob(16)))
    WHERE workspace_id=OLD.workspace_id AND seat=OLD.member_id;
END;
CREATE TRIGGER lg_bos_keys_suspend AFTER UPDATE OF status,user_id ON lg_members
WHEN NEW.status<>'active' OR NEW.user_id IS NOT OLD.user_id
BEGIN
  DELETE FROM lg_bos_login_keys WHERE workspace_id=OLD.workspace_id AND seat=OLD.id;
END;
CREATE TRIGGER lg_bos_keys_remove AFTER DELETE ON lg_members
BEGIN
  DELETE FROM lg_bos_login_keys WHERE workspace_id=OLD.workspace_id AND seat=OLD.id;
END;
CREATE TRIGGER lg_bos_owner_keys_remove AFTER DELETE ON lg_owner_chatgpt_identity
BEGIN
  DELETE FROM lg_bos_login_keys WHERE workspace_id=OLD.workspace_id AND seat='@owner';
END;
CREATE TRIGGER lg_bos_owner_keys_change AFTER UPDATE OF email,subject ON lg_owner_chatgpt_identity
WHEN NEW.email<>OLD.email OR NEW.subject<>OLD.subject
BEGIN
  DELETE FROM lg_bos_login_keys WHERE workspace_id=OLD.workspace_id AND seat='@owner';
END;
CREATE TRIGGER lg_bos_key_signout AFTER DELETE ON lg_bos_login_keys
BEGIN
  DELETE FROM lg_team_sessions WHERE workspace_id=OLD.workspace_id AND member_id=OLD.seat AND provider=OLD.provider AND subject=OLD.id;
END;
