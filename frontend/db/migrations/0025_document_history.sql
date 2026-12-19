-- ════════════════════════════════════════════════════════════════════════════════════════════
--  0025 — document_history table
--  Stores AI-generated documents & Faculty AI Copilot saved history.
-- ════════════════════════════════════════════════════════════════════════════════════════════
SET client_encoding = 'UTF8';
BEGIN;

CREATE TABLE IF NOT EXISTS document_history (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id    varchar(120) NOT NULL UNIQUE,
  college_id   uuid,
  module       varchar(100) NOT NULL DEFAULT 'document-ai',
  task         varchar(100) NOT NULL DEFAULT 'Create flashcards',
  title        varchar(255) NOT NULL,
  input_text   text NOT NULL DEFAULT '',
  markdown     text NOT NULL DEFAULT '',
  author_name  varchar(120) NOT NULL DEFAULT 'Faculty Member',
  author_sub   varchar(120) NOT NULL DEFAULT 'USR-004',
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS document_history_college_idx ON document_history (college_id);
CREATE INDEX IF NOT EXISTS document_history_author_idx ON document_history (author_sub);
CREATE INDEX IF NOT EXISTS document_history_module_idx ON document_history (module);
CREATE INDEX IF NOT EXISTS document_history_task_idx ON document_history (task);
CREATE INDEX IF NOT EXISTS document_history_created_idx ON document_history (created_at DESC);

ALTER TABLE document_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_history FORCE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY college_isolation ON document_history
    USING (app_scope_all() OR college_id IS NULL OR college_id = app_college())
    WITH CHECK (app_scope_all() OR college_id IS NULL OR college_id = app_college());
EXCEPTION WHEN duplicate_object THEN null;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON document_history TO ciq_app;

COMMIT;
