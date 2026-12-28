-- SQLite migration for installations using a relational store.
PRAGMA foreign_keys = ON;
BEGIN;
CREATE TABLE IF NOT EXISTS institution (id TEXT PRIMARY KEY, name TEXT NOT NULL, wilaya TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS subject (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS level (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS school_year (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS teacher (
 id TEXT PRIMARY KEY, full_name TEXT NOT NULL, institution_id TEXT NOT NULL REFERENCES institution(id),
 subject_id TEXT NOT NULL REFERENCES subject(id)
);
CREATE TABLE IF NOT EXISTS section (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, level_id TEXT NOT NULL REFERENCES level(id),
 teacher_id TEXT NOT NULL REFERENCES teacher(id), has_fawj INTEGER NOT NULL DEFAULT 0 CHECK(has_fawj IN (0,1)),
 school_year_id TEXT NOT NULL REFERENCES school_year(id)
);
CREATE TABLE IF NOT EXISTS schedule_slot (
 id TEXT PRIMARY KEY, section_id TEXT NOT NULL REFERENCES section(id), day_of_week INTEGER NOT NULL CHECK(day_of_week BETWEEN 0 AND 6),
 from_time TEXT NOT NULL, to_time TEXT NOT NULL, fawj_number INTEGER
);
CREATE TABLE IF NOT EXISTS program_resource (
 id TEXT PRIMARY KEY, level_id TEXT NOT NULL REFERENCES level(id), subject_id TEXT NOT NULL REFERENCES subject(id),
 domaine TEXT, segment TEXT, resource TEXT NOT NULL, sous_resource TEXT, probleme TEXT, activites TEXT, evaluation TEXT
);
CREATE TABLE IF NOT EXISTS progression_week (
 id TEXT PRIMARY KEY, level_id TEXT NOT NULL REFERENCES level(id), subject_id TEXT NOT NULL REFERENCES subject(id),
 school_year_id TEXT NOT NULL REFERENCES school_year(id), institution_id TEXT REFERENCES institution(id),
 week_no INTEGER NOT NULL, from_date TEXT NOT NULL, to_date TEXT NOT NULL, domaine TEXT, segment TEXT, resource TEXT,
 session1_text TEXT, session2_text TEXT, percent_cumule REAL CHECK(percent_cumule BETWEEN 0 AND 100),
 week_type TEXT NOT NULL CHECK(week_type IN ('teaching','holiday','exam')), CHECK(to_date >= from_date)
);
CREATE TABLE IF NOT EXISTS holiday (
 id TEXT PRIMARY KEY, from_date TEXT NOT NULL, to_date TEXT NOT NULL,
 type TEXT NOT NULL CHECK(type IN ('official','religious','national','unspecified')),
 label TEXT NOT NULL, progression_week_id TEXT REFERENCES progression_week(id), CHECK(to_date >= from_date)
);
CREATE TABLE IF NOT EXISTS section_progress (
 section_id TEXT PRIMARY KEY REFERENCES section(id), current_week_no INTEGER NOT NULL,
 sessions_done_this_week INTEGER NOT NULL DEFAULT 0 CHECK(sessions_done_this_week >= 0)
);
CREATE TABLE IF NOT EXISTS journal_entry (
 id TEXT PRIMARY KEY, section_id TEXT NOT NULL REFERENCES section(id), schedule_slot_id TEXT REFERENCES schedule_slot(id),
 progression_week_id TEXT REFERENCES progression_week(id), entry_date TEXT NOT NULL, occurrence_no INTEGER NOT NULL CHECK(occurrence_no > 0),
 session_nature TEXT NOT NULL CHECK(session_nature IN ('lesson','test','exam','test_correction','exam_correction','absence','other_subject')),
 status TEXT NOT NULL CHECK(status IN ('draft','submitted','approved')), content TEXT NOT NULL, teacher_note TEXT,
 revision_of TEXT REFERENCES journal_entry(id)
);
CREATE TABLE IF NOT EXISTS journal_review (
 id TEXT PRIMARY KEY, entry_id TEXT NOT NULL REFERENCES journal_entry(id), role TEXT NOT NULL CHECK(role IN ('manager','inspector')),
 reviewer_name TEXT NOT NULL, reviewed_at TEXT NOT NULL, UNIQUE(entry_id, role)
);
CREATE INDEX IF NOT EXISTS journal_entry_date ON journal_entry(section_id, entry_date);
CREATE INDEX IF NOT EXISTS progression_week_date ON progression_week(level_id, subject_id, school_year_id, from_date);
COMMIT;
