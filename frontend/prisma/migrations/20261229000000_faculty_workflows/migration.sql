BEGIN;

CREATE SEQUENCE seq_question_public;

CREATE SEQUENCE seq_project_public;

CREATE TYPE "question_difficulty" AS ENUM ('Easy', 'Medium', 'Hard');

CREATE TYPE "question_status" AS ENUM ('Active', 'Draft', 'Archived');

CREATE TABLE "question_bank" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "public_id" TEXT NOT NULL DEFAULT ('Q-'::text || nextval('seq_question_public'::regclass)),
    "college_id" UUID NOT NULL,
    "question" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "difficulty" "question_difficulty" NOT NULL DEFAULT 'Medium',
    "bloom" "bloom_level" NOT NULL DEFAULT 'Understand',
    "co" TEXT NOT NULL,
    "marks" SMALLINT NOT NULL DEFAULT 2,
    "explanation" TEXT DEFAULT '',
    "status" "question_status" NOT NULL DEFAULT 'Active',
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "question_bank_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "hackathon_teams" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "college_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "hackathon_id" TEXT NOT NULL,
    "hackathon_name" TEXT NOT NULL,
    "team_name" TEXT NOT NULL,
    "team_lead_name" TEXT NOT NULL,
    "team_lead_email" TEXT NOT NULL DEFAULT '',
    "roll_no" TEXT NOT NULL DEFAULT '',
    "members_count" INTEGER NOT NULL DEFAULT 4,
    "member_names" TEXT NOT NULL DEFAULT '',
    "problem_statement" TEXT NOT NULL,
    "domain" TEXT NOT NULL DEFAULT 'AI & Machine Learning',
    "repo_url" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'Registered',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hackathon_teams_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "projects" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "public_id" TEXT NOT NULL DEFAULT ('PRJ-'::text || nextval('seq_project_public'::regclass)),
    "college_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "mentor" TEXT NOT NULL DEFAULT 'Unassigned',
    "mentor_id" UUID,
    "team" JSONB NOT NULL DEFAULT '[]',
    "stage" TEXT NOT NULL DEFAULT 'Idea',
    "progress" INTEGER NOT NULL DEFAULT 10,
    "stages" JSONB NOT NULL DEFAULT '[]',
    "review" JSONB NOT NULL DEFAULT '{"architecture": 0, "documentation": 0, "codeQuality": 0, "testing": 0, "innovation": 0}',
    "repo_url" TEXT NOT NULL DEFAULT '',
    "doc_url" TEXT NOT NULL DEFAULT '',
    "demo_url" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'Active',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "attendance_sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "public_id" VARCHAR(64),
    "college_id" UUID,
    "faculty_id" UUID,
    "faculty_name" VARCHAR(120),
    "section_id" VARCHAR(100) NOT NULL,
    "section_name" VARCHAR(120) NOT NULL,
    "course_code" VARCHAR(32),
    "course_title" VARCHAR(150),
    "class_date" DATE NOT NULL DEFAULT CURRENT_DATE,
    "time_slot" VARCHAR(50) NOT NULL DEFAULT '09:00 - 10:00',
    "period" INTEGER NOT NULL DEFAULT 1,
    "topic_taught" VARCHAR(255) NOT NULL,
    "total_students" INTEGER NOT NULL DEFAULT 0,
    "present_count" INTEGER NOT NULL DEFAULT 0,
    "absent_count" INTEGER NOT NULL DEFAULT 0,
    "late_count" INTEGER NOT NULL DEFAULT 0,
    "od_count" INTEGER NOT NULL DEFAULT 0,
    "attendance_percent" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attendance_sessions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "attendance_records" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "session_id" UUID NOT NULL,
    "student_id" UUID,
    "roll_no" VARCHAR(50) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'Present',
    "remark" VARCHAR(255),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attendance_records_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "question_papers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "public_id" VARCHAR(120) NOT NULL,
    "college_id" UUID,
    "course_code" VARCHAR(50) NOT NULL,
    "course_title" VARCHAR(255) NOT NULL,
    "department" VARCHAR(120),
    "semester" VARCHAR(50),
    "academic_year" VARCHAR(50),
    "exam_type" VARCHAR(100) NOT NULL DEFAULT 'Internal Assessment I',
    "units" VARCHAR(100) NOT NULL DEFAULT 'Units 1–2',
    "marks" INTEGER NOT NULL DEFAULT 50,
    "duration" VARCHAR(50) NOT NULL DEFAULT '90 Minutes',
    "pattern" VARCHAR(255) NOT NULL DEFAULT 'Part A (2 marks) + Part B (13 marks)',
    "bloom_levels" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "markdown" TEXT NOT NULL,
    "author_name" VARCHAR(120) NOT NULL DEFAULT 'Faculty Member',
    "author_sub" VARCHAR(120) NOT NULL DEFAULT 'USR-004',
    "status" VARCHAR(50) NOT NULL DEFAULT 'Approved',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "question_papers_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "document_history" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "public_id" VARCHAR(120) NOT NULL,
    "college_id" UUID,
    "module" VARCHAR(100) NOT NULL DEFAULT 'document-ai',
    "task" VARCHAR(100) NOT NULL DEFAULT 'Create flashcards',
    "title" VARCHAR(255) NOT NULL,
    "input_text" TEXT NOT NULL,
    "markdown" TEXT NOT NULL,
    "author_name" VARCHAR(120) NOT NULL DEFAULT 'Faculty Member',
    "author_sub" VARCHAR(120) NOT NULL DEFAULT 'USR-004',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_history_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "remedial_interventions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "college_id" UUID,
    "section_id" VARCHAR(120) NOT NULL,
    "section_name" VARCHAR(160) NOT NULL DEFAULT '',
    "course_code" VARCHAR(32) NOT NULL DEFAULT '',
    "topic" VARCHAR(255) NOT NULL,
    "strategy" VARCHAR(80) NOT NULL DEFAULT 'Remedial Lecture',
    "date" VARCHAR(20) NOT NULL,
    "time_slot" VARCHAR(60) NOT NULL DEFAULT '16:00 - 17:00',
    "venue" VARCHAR(160) NOT NULL DEFAULT 'LH-204',
    "target_student_count" INTEGER NOT NULL DEFAULT 1,
    "target_student_names" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" VARCHAR(32) NOT NULL DEFAULT 'Scheduled',
    "faculty_notes" TEXT NOT NULL DEFAULT '',
    "created_by" VARCHAR(120) NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "remedial_interventions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "question_bank_public_id_key" ON "question_bank"("public_id");

CREATE INDEX "idx_question_bank_college_status" ON "question_bank"("college_id", "status");

CREATE INDEX "idx_question_bank_topic" ON "question_bank"("college_id", "topic");

CREATE INDEX "idx_question_bank_difficulty" ON "question_bank"("college_id", "difficulty");

CREATE INDEX "hackathon_teams_college_id_idx" ON "hackathon_teams"("college_id");

CREATE INDEX "hackathon_teams_user_id_idx" ON "hackathon_teams"("user_id");

CREATE INDEX "hackathon_teams_hackathon_id_idx" ON "hackathon_teams"("hackathon_id");

CREATE UNIQUE INDEX "projects_public_id_key" ON "projects"("public_id");

CREATE INDEX "projects_college_id_idx" ON "projects"("college_id");

CREATE INDEX "projects_user_id_idx" ON "projects"("user_id");

CREATE INDEX "projects_mentor_id_idx" ON "projects"("mentor_id");

CREATE UNIQUE INDEX "attendance_sessions_public_id_key" ON "attendance_sessions"("public_id");

CREATE INDEX "attendance_sessions_section_id_class_date_idx" ON "attendance_sessions"("section_id", "class_date" DESC);

CREATE INDEX "attendance_sessions_college_id_idx" ON "attendance_sessions"("college_id");

CREATE INDEX "attendance_records_session_id_idx" ON "attendance_records"("session_id");

CREATE INDEX "attendance_records_roll_no_idx" ON "attendance_records"("roll_no");

CREATE UNIQUE INDEX "question_papers_public_id_key" ON "question_papers"("public_id");

CREATE INDEX "question_papers_college_id_idx" ON "question_papers"("college_id");

CREATE INDEX "question_papers_course_code_idx" ON "question_papers"("course_code");

CREATE INDEX "question_papers_exam_type_idx" ON "question_papers"("exam_type");

CREATE INDEX "question_papers_status_idx" ON "question_papers"("status");

CREATE INDEX "question_papers_created_at_idx" ON "question_papers"("created_at" DESC);

CREATE UNIQUE INDEX "document_history_public_id_key" ON "document_history"("public_id");

CREATE INDEX "document_history_college_id_idx" ON "document_history"("college_id");

CREATE INDEX "document_history_author_sub_idx" ON "document_history"("author_sub");

CREATE INDEX "document_history_module_idx" ON "document_history"("module");

CREATE INDEX "document_history_task_idx" ON "document_history"("task");

CREATE INDEX "document_history_created_at_idx" ON "document_history"("created_at" DESC);

CREATE INDEX "remedial_interventions_college_id_idx" ON "remedial_interventions"("college_id");

CREATE INDEX "remedial_interventions_section_id_idx" ON "remedial_interventions"("section_id");

CREATE INDEX "remedial_interventions_created_at_idx" ON "remedial_interventions"("created_at" DESC);

ALTER TABLE "question_bank" ADD CONSTRAINT "question_bank_college_id_fkey" FOREIGN KEY ("college_id") REFERENCES "colleges"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

ALTER TABLE "hackathon_teams" ADD CONSTRAINT "hackathon_teams_college_id_fkey" FOREIGN KEY ("college_id") REFERENCES "colleges"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

ALTER TABLE "projects" ADD CONSTRAINT "projects_college_id_fkey" FOREIGN KEY ("college_id") REFERENCES "colleges"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "attendance_sessions"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

ALTER SEQUENCE seq_question_public OWNED BY question_bank.public_id;

ALTER SEQUENCE seq_project_public OWNED BY projects.public_id;

GRANT USAGE ON SEQUENCE seq_question_public, seq_project_public TO ciq_app;

ALTER TABLE question_bank ENABLE ROW LEVEL SECURITY;
ALTER TABLE question_bank FORCE ROW LEVEL SECURITY;
CREATE POLICY college_isolation ON question_bank
  USING (app_scope_all() OR college_id = app_college())
  WITH CHECK (app_scope_all() OR college_id = app_college());
GRANT SELECT, INSERT, UPDATE, DELETE ON question_bank TO ciq_app;

ALTER TABLE hackathon_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE hackathon_teams FORCE ROW LEVEL SECURITY;
CREATE POLICY college_isolation ON hackathon_teams
  USING (app_scope_all() OR college_id = app_college())
  WITH CHECK (app_scope_all() OR college_id = app_college());
GRANT SELECT, INSERT, UPDATE, DELETE ON hackathon_teams TO ciq_app;

ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE projects FORCE ROW LEVEL SECURITY;
CREATE POLICY college_isolation ON projects
  USING (app_scope_all() OR college_id = app_college())
  WITH CHECK (app_scope_all() OR college_id = app_college());
GRANT SELECT, INSERT, UPDATE, DELETE ON projects TO ciq_app;

ALTER TABLE attendance_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance_sessions FORCE ROW LEVEL SECURITY;
CREATE POLICY college_isolation ON attendance_sessions
  USING (app_scope_all() OR college_id = app_college())
  WITH CHECK (app_scope_all() OR college_id = app_college());
GRANT SELECT, INSERT, UPDATE, DELETE ON attendance_sessions TO ciq_app;

ALTER TABLE attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance_records FORCE ROW LEVEL SECURITY;
CREATE POLICY college_isolation ON attendance_records
  USING (EXISTS (SELECT 1 FROM attendance_sessions s WHERE s.id = attendance_records.session_id))
  WITH CHECK (EXISTS (SELECT 1 FROM attendance_sessions s WHERE s.id = attendance_records.session_id));
GRANT SELECT, INSERT, UPDATE, DELETE ON attendance_records TO ciq_app;

ALTER TABLE question_papers ENABLE ROW LEVEL SECURITY;
ALTER TABLE question_papers FORCE ROW LEVEL SECURITY;
CREATE POLICY college_isolation ON question_papers
  USING (app_scope_all() OR college_id = app_college())
  WITH CHECK (app_scope_all() OR college_id = app_college());
GRANT SELECT, INSERT, UPDATE, DELETE ON question_papers TO ciq_app;

ALTER TABLE document_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_history FORCE ROW LEVEL SECURITY;
CREATE POLICY college_isolation ON document_history
  USING (app_scope_all() OR college_id = app_college())
  WITH CHECK (app_scope_all() OR college_id = app_college());
GRANT SELECT, INSERT, UPDATE, DELETE ON document_history TO ciq_app;

ALTER TABLE remedial_interventions ENABLE ROW LEVEL SECURITY;
ALTER TABLE remedial_interventions FORCE ROW LEVEL SECURITY;
CREATE POLICY college_isolation ON remedial_interventions
  USING (app_scope_all() OR college_id = app_college())
  WITH CHECK (app_scope_all() OR college_id = app_college());
GRANT SELECT, INSERT, UPDATE, DELETE ON remedial_interventions TO ciq_app;

COMMIT;
