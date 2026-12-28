BEGIN;

-- A null college denotes a university-wide posting. Only university scope may change it.
CREATE TABLE placement_job_openings (
  id text PRIMARY KEY,
  college_id uuid REFERENCES colleges(id) ON DELETE CASCADE,
  details jsonb NOT NULL CHECK (jsonb_typeof(details) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX placement_job_openings_college_idx ON placement_job_openings (college_id, created_at);
ALTER TABLE placement_job_openings ENABLE ROW LEVEL SECURITY;
ALTER TABLE placement_job_openings FORCE ROW LEVEL SECURITY;
CREATE POLICY openings_read ON placement_job_openings FOR SELECT
  USING (app_scope_all() OR college_id IS NULL OR college_id = app_college());
CREATE POLICY openings_insert ON placement_job_openings FOR INSERT
  WITH CHECK (app_scope_all() OR college_id = app_college());
CREATE POLICY openings_delete ON placement_job_openings FOR DELETE
  USING (app_scope_all() OR college_id = app_college());
GRANT SELECT, INSERT, DELETE ON placement_job_openings TO ciq_app;

COMMIT;
