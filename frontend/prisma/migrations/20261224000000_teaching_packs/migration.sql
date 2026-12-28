-- Teaching Studio: saved teaching packs so faculty can reopen any past subject/chapter in the 6-tab view without regenerating.
BEGIN;

CREATE TABLE IF NOT EXISTS teaching_packs (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  college_id    uuid NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
  author_sub    varchar(120) NOT NULL,
  course_id     varchar(40),
  course_code   varchar(40),
  course_title  varchar(200),
  chapter_index integer,
  topic         varchar(200) NOT NULL,
  department    varchar(120) NOT NULL,
  minutes       smallint NOT NULL,
  pack          jsonb NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS teaching_packs_author_idx
  ON teaching_packs (college_id, author_sub, updated_at DESC);

ALTER TABLE teaching_packs ENABLE ROW LEVEL SECURITY;
ALTER TABLE teaching_packs FORCE ROW LEVEL SECURITY;
DO $$
BEGIN
  CREATE POLICY college_isolation ON teaching_packs
    USING (app_scope_all() OR college_id = app_college())
    WITH CHECK (app_scope_all() OR college_id = app_college());
EXCEPTION WHEN duplicate_object THEN null;
END $$;
GRANT SELECT, INSERT, UPDATE, DELETE ON teaching_packs TO ciq_app;

COMMIT;
