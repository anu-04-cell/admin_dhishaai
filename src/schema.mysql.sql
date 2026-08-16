-- =====================================================================
-- Dhishaai Admin Portal :: relational schema  ::  MySQL 8 / MariaDB 10.4+
--
-- A translation of schema.sql, which is written for SQLite. Read the notes
-- before running it, because three things had to change and one of them
-- would fail silently if you did not know about it.
--
-- 1. ORDER. SQLite resolves foreign keys lazily, so its file declares
--    `enquiries` (which points at students) before `students` exists.
--    MySQL will not do that. The tables below are ordered so every
--    referenced table is created first. Do not re-sort them.
--
-- 2. `key` IS A RESERVED WORD in MySQL. The settings table's column is
--    written `key` in backticks throughout. Un-quote it and the file will
--    not parse.
--
-- 3. INDEXES ARE DECLARED INSIDE THE TABLES. MySQL has no
--    `CREATE INDEX IF NOT EXISTS`, so re-running a standalone CREATE INDEX
--    is an error. Declared as KEY inside CREATE TABLE IF NOT EXISTS, the
--    whole file stays safe to run twice.
--
-- TYPES
--   money         REAL      -> DECIMAL(12,2)   exact rupees, no float drift
--   percentages   REAL      -> DECIMAL(5,2)
--   flags         INTEGER   -> TINYINT(1)      0 / 1 as before
--   dates         TEXT      -> CHAR(10)        'YYYY-MM-DD', kept as text
--   timestamps    TEXT      -> VARCHAR(32)     full ISO, kept as text
--   short strings TEXT      -> VARCHAR(n)      so they can be indexed
--   free text     TEXT      -> TEXT
--
-- Dates and timestamps stay as strings on purpose. Every comparison in the
-- application is a string comparison on ISO text, which sorts correctly, and
-- changing them to DATE/DATETIME here would mean changing those too. There is
-- a note at the foot of this file about doing that properly later.
--
-- utf8mb4 throughout — names, and the ' · ' separator used in joins.
-- =====================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 1;

-- ---------------------------------------------------------------- core
CREATE TABLE IF NOT EXISTS settings (
  `key`      VARCHAR(190) NOT NULL,
  value      TEXT         NOT NULL,
  updated_at VARCHAR(32)  NULL,
  PRIMARY KEY (`key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS users (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name          VARCHAR(160) NOT NULL,
  email         VARCHAR(190) NOT NULL,
  phone         VARCHAR(32)  NULL,
  password_hash VARCHAR(255) NOT NULL,
  salt          VARCHAR(128) NOT NULL,
  role          VARCHAR(24)  NOT NULL DEFAULT 'staff',   -- owner | admin | counsellor | accounts | staff
  active        TINYINT(1)   NOT NULL DEFAULT 1,
  last_login_at VARCHAR(32)  NULL,
  created_at    VARCHAR(32)  NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sessions (
  token      VARCHAR(128) NOT NULL,
  user_id    INT UNSIGNED NOT NULL,
  user_agent TEXT         NULL,
  created_at VARCHAR(32)  NOT NULL,
  expires_at VARCHAR(32)  NOT NULL,
  PRIMARY KEY (token),
  KEY idx_sessions_user (user_id),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_log (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id    INT UNSIGNED NULL,
  user_name  VARCHAR(160) NULL,
  action     VARCHAR(32)  NOT NULL,        -- create | update | delete | login | logout | payment | stage
  entity     VARCHAR(48)  NOT NULL,        -- students | payments | ...
  entity_id  VARCHAR(64)  NULL,
  detail     TEXT         NULL,
  created_at VARCHAR(32)  NOT NULL,
  PRIMARY KEY (id),
  KEY idx_audit_created (created_at DESC),
  KEY idx_audit_entity (entity, entity_id),
  CONSTRAINT fk_audit_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------- academic
CREATE TABLE IF NOT EXISTS courses (
  id             INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  code           VARCHAR(64)   NOT NULL,
  name           VARCHAR(190)  NOT NULL,
  category       VARCHAR(64)   NULL,
  mode           VARCHAR(24)   NULL DEFAULT 'Offline',   -- Offline | Online | Hybrid
  duration_weeks INT           NULL DEFAULT 0,
  total_hours    INT           NULL DEFAULT 0,
  base_fee       DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  tax_percent    DECIMAL(5,2)  NOT NULL DEFAULT 0.00,
  description    TEXT          NULL,
  active         TINYINT(1)    NOT NULL DEFAULT 1,
  created_at     VARCHAR(32)   NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_courses_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS course_modules (
  id        INT UNSIGNED NOT NULL AUTO_INCREMENT,
  course_id INT UNSIGNED NOT NULL,
  sequence  INT          NOT NULL DEFAULT 1,
  title     VARCHAR(190) NOT NULL,
  hours     INT          NULL DEFAULT 0,
  outline   TEXT         NULL,
  PRIMARY KEY (id),
  KEY idx_modules_course (course_id, sequence),
  CONSTRAINT fk_modules_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS staff (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name           VARCHAR(160) NOT NULL,
  email          VARCHAR(190) NULL,
  phone          VARCHAR(32)  NULL,
  designation    VARCHAR(48)  NULL,          -- Trainer | Accounts | Admin | Support
  specialization VARCHAR(190) NULL,
  join_date      CHAR(10)     NULL,
  active         TINYINT(1)   NOT NULL DEFAULT 1,
  notes          TEXT         NULL,
  created_at     VARCHAR(32)  NOT NULL,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS batches (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  code       VARCHAR(64)  NOT NULL,
  course_id  INT UNSIGNED NOT NULL,
  trainer_id INT UNSIGNED NULL,
  mode       VARCHAR(24)  NULL DEFAULT 'Offline',
  start_date CHAR(10)     NULL,
  end_date   CHAR(10)     NULL,
  days       VARCHAR(64)  NULL,               -- "Mon,Wed,Fri"
  time_slot  VARCHAR(48)  NULL,               -- "10:00 - 12:00"
  room       VARCHAR(64)  NULL,
  capacity   INT          NULL DEFAULT 30,
  status     VARCHAR(24)  NOT NULL DEFAULT 'Planned',  -- Planned | Ongoing | Completed | Cancelled
  notes      TEXT         NULL,
  created_at VARCHAR(32)  NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_batches_code (code),
  KEY idx_batches_course (course_id),
  CONSTRAINT fk_batches_course  FOREIGN KEY (course_id)  REFERENCES courses(id) ON DELETE RESTRICT,
  CONSTRAINT fk_batches_trainer FOREIGN KEY (trainer_id) REFERENCES staff(id)   ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------- students
-- Declared before `enquiries`, which points at it.
CREATE TABLE IF NOT EXISTS students (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  reg_no           VARCHAR(64)  NOT NULL,
  name             VARCHAR(160) NOT NULL,
  email            VARCHAR(190) NULL,
  phone            VARCHAR(32)  NOT NULL,
  alt_phone        VARCHAR(32)  NULL,
  dob              CHAR(10)     NULL,
  gender           VARCHAR(16)  NULL,
  address          TEXT         NULL,
  city             VARCHAR(96)  NULL,
  state            VARCHAR(96)  NULL,
  pincode          VARCHAR(16)  NULL,
  qualification    VARCHAR(96)  NULL,
  college          VARCHAR(190) NULL,
  passout_year     VARCHAR(16)  NULL,
  experience       VARCHAR(96)  NULL,
  guardian_name    VARCHAR(160) NULL,
  guardian_phone   VARCHAR(32)  NULL,
  source           VARCHAR(48)  NULL,
  status           VARCHAR(24)  NOT NULL DEFAULT 'Active',   -- Active | On Hold | Completed | Dropped
  stage            VARCHAR(32)  NOT NULL DEFAULT 'Training',
  joined_on        CHAR(10)     NULL,
  notes            TEXT         NULL,
  created_at       VARCHAR(32)  NOT NULL,
  updated_at       VARCHAR(32)  NULL,
  -- the link to the learning platform (added columns in the SQLite build)
  lms_student_id   INT UNSIGNED NULL,
  lms_email        VARCHAR(190) NULL,
  lms_access_at    VARCHAR(32)  NULL,
  lms_suspended_at VARCHAR(32)  NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_students_reg (reg_no),
  KEY idx_students_status (status),
  KEY idx_students_stage (stage),
  KEY idx_students_phone (phone)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS student_documents (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_id  INT UNSIGNED NOT NULL,
  doc_type    VARCHAR(48)  NOT NULL,          -- Aadhaar | PAN | Marksheet | Photo | Resume
  doc_no      VARCHAR(96)  NULL,
  file_name   VARCHAR(255) NULL,
  verified    TINYINT(1)   NOT NULL DEFAULT 0,
  remarks     TEXT         NULL,
  uploaded_at VARCHAR(32)  NOT NULL,
  PRIMARY KEY (id),
  KEY idx_docs_student (student_id),
  CONSTRAINT fk_docs_student FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS stage_history (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_id INT UNSIGNED NOT NULL,
  from_stage VARCHAR(32)  NULL,
  to_stage   VARCHAR(32)  NOT NULL,
  note       TEXT         NULL,
  changed_by VARCHAR(160) NULL,
  changed_at VARCHAR(32)  NOT NULL,
  PRIMARY KEY (id),
  KEY idx_stage_student (student_id, changed_at DESC),
  CONSTRAINT fk_stage_student FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -------------------------------------------------------------- funnel
CREATE TABLE IF NOT EXISTS enquiries (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name          VARCHAR(160) NOT NULL,
  email         VARCHAR(190) NULL,
  phone         VARCHAR(32)  NOT NULL,
  city          VARCHAR(96)  NULL,
  course_id     INT UNSIGNED NULL,
  course_other  VARCHAR(190) NULL,
  source        VARCHAR(48)  NULL,
  assigned_to   INT UNSIGNED NULL,
  status        VARCHAR(24)  NOT NULL DEFAULT 'New',
  priority      VARCHAR(16)  NOT NULL DEFAULT 'Medium',
  next_followup CHAR(10)     NULL,
  demo_on       CHAR(10)     NULL,
  joined_on     CHAR(10)     NULL,
  lost_reason   TEXT         NULL,
  notes         TEXT         NULL,
  student_id    INT UNSIGNED NULL,
  created_at    VARCHAR(32)  NOT NULL,
  updated_at    VARCHAR(32)  NULL,
  PRIMARY KEY (id),
  KEY idx_enq_status (status),
  KEY idx_enq_follow (next_followup),
  CONSTRAINT fk_enq_course   FOREIGN KEY (course_id)   REFERENCES courses(id)  ON DELETE SET NULL,
  CONSTRAINT fk_enq_assigned FOREIGN KEY (assigned_to) REFERENCES staff(id)    ON DELETE SET NULL,
  CONSTRAINT fk_enq_student  FOREIGN KEY (student_id)  REFERENCES students(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS followups (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  enquiry_id INT UNSIGNED NOT NULL,
  done_on    CHAR(10)     NOT NULL,
  channel    VARCHAR(24)  NULL,               -- Call | WhatsApp | Email | Visit | SMS
  remark     TEXT         NULL,
  outcome    VARCHAR(96)  NULL,
  next_date  CHAR(10)     NULL,
  created_by VARCHAR(160) NULL,
  created_at VARCHAR(32)  NOT NULL,
  PRIMARY KEY (id),
  KEY idx_follow_enq (enquiry_id, done_on DESC),
  CONSTRAINT fk_follow_enq FOREIGN KEY (enquiry_id) REFERENCES enquiries(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------------ fees
CREATE TABLE IF NOT EXISTS fee_plans (
  id          INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  course_id   INT UNSIGNED  NOT NULL,
  name        VARCHAR(190)  NOT NULL,          -- "Full payment", "3 instalments"
  total_fee   DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  tax_percent DECIMAL(5,2)  NOT NULL DEFAULT 0.00,
  active      TINYINT(1)    NOT NULL DEFAULT 1,
  notes       TEXT          NULL,
  created_at  VARCHAR(32)   NOT NULL,
  PRIMARY KEY (id),
  KEY idx_plans_course (course_id),
  CONSTRAINT fk_plans_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fee_plan_items (
  id              INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  fee_plan_id     INT UNSIGNED  NOT NULL,
  sequence        INT           NOT NULL DEFAULT 1,
  label           VARCHAR(96)   NOT NULL,      -- "Registration", "Instalment 1"
  amount          DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  due_offset_days INT           NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  KEY idx_plan_items (fee_plan_id, sequence),
  CONSTRAINT fk_plan_items FOREIGN KEY (fee_plan_id) REFERENCES fee_plans(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------- enrollments
CREATE TABLE IF NOT EXISTS enrollments (
  id             INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  student_id     INT UNSIGNED  NOT NULL,
  course_id      INT UNSIGNED  NOT NULL,
  batch_id       INT UNSIGNED  NULL,
  fee_plan_id    INT UNSIGNED  NULL,
  gross_fee      DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  discount       DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  discount_note  VARCHAR(190)  NULL,
  tax_percent    DECIMAL(5,2)  NOT NULL DEFAULT 0.00,
  tax_amount     DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  net_fee        DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  status         VARCHAR(24)   NOT NULL DEFAULT 'Active',
  enrolled_on    CHAR(10)      NOT NULL,
  completed_on   CHAR(10)      NULL,
  certificate_no VARCHAR(64)   NULL,
  remarks        TEXT          NULL,
  created_at     VARCHAR(32)   NOT NULL,
  PRIMARY KEY (id),
  KEY idx_enr_student (student_id),
  KEY idx_enr_batch (batch_id),
  CONSTRAINT fk_enr_student FOREIGN KEY (student_id)  REFERENCES students(id)  ON DELETE CASCADE,
  CONSTRAINT fk_enr_course  FOREIGN KEY (course_id)   REFERENCES courses(id)   ON DELETE RESTRICT,
  CONSTRAINT fk_enr_batch   FOREIGN KEY (batch_id)    REFERENCES batches(id)   ON DELETE SET NULL,
  CONSTRAINT fk_enr_plan    FOREIGN KEY (fee_plan_id) REFERENCES fee_plans(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS installments (
  id            INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  enrollment_id INT UNSIGNED  NOT NULL,
  sequence      INT           NOT NULL DEFAULT 1,
  label         VARCHAR(96)   NOT NULL,
  amount        DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  paid_amount   DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  due_date      CHAR(10)      NULL,
  status        VARCHAR(16)   NOT NULL DEFAULT 'Pending',  -- Pending | Partial | Paid | Waived
  waived_note   VARCHAR(190)  NULL,
  PRIMARY KEY (id),
  KEY idx_inst_enr (enrollment_id, sequence),
  KEY idx_inst_due (due_date, status),
  CONSTRAINT fk_inst_enr FOREIGN KEY (enrollment_id) REFERENCES enrollments(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------------- money
CREATE TABLE IF NOT EXISTS payments (
  id            INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  receipt_no    VARCHAR(64)   NOT NULL,
  enrollment_id INT UNSIGNED  NOT NULL,
  student_id    INT UNSIGNED  NOT NULL,
  amount        DECIMAL(12,2) NOT NULL,
  mode          VARCHAR(24)   NOT NULL DEFAULT 'Cash',
  reference     VARCHAR(96)   NULL,
  paid_on       CHAR(10)      NOT NULL,
  collected_by  VARCHAR(160)  NULL,
  remarks       TEXT          NULL,
  voided        TINYINT(1)    NOT NULL DEFAULT 0,
  void_reason   VARCHAR(190)  NULL,
  created_at    VARCHAR(32)   NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_pay_receipt (receipt_no),
  KEY idx_pay_student (student_id),
  KEY idx_pay_date (paid_on DESC),
  CONSTRAINT fk_pay_enr     FOREIGN KEY (enrollment_id) REFERENCES enrollments(id) ON DELETE CASCADE,
  CONSTRAINT fk_pay_student FOREIGN KEY (student_id)    REFERENCES students(id)    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS payment_allocations (
  id             INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  payment_id     INT UNSIGNED  NOT NULL,
  installment_id INT UNSIGNED  NOT NULL,
  amount         DECIMAL(12,2) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_alloc_pay (payment_id),
  KEY idx_alloc_inst (installment_id),
  CONSTRAINT fk_alloc_pay  FOREIGN KEY (payment_id)     REFERENCES payments(id)     ON DELETE CASCADE,
  CONSTRAINT fk_alloc_inst FOREIGN KEY (installment_id) REFERENCES installments(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS expenses (
  id         INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  spent_on   CHAR(10)      NOT NULL,
  category   VARCHAR(48)   NOT NULL,          -- Rent | Salary | Marketing | Utilities | Misc
  amount     DECIMAL(12,2) NOT NULL,
  mode       VARCHAR(24)   NULL DEFAULT 'Bank Transfer',
  vendor     VARCHAR(190)  NULL,
  reference  VARCHAR(96)   NULL,
  remarks    TEXT          NULL,
  created_at VARCHAR(32)   NOT NULL,
  PRIMARY KEY (id),
  KEY idx_exp_date (spent_on DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------- attendance
CREATE TABLE IF NOT EXISTS attendance (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  batch_id     INT UNSIGNED NOT NULL,
  student_id   INT UNSIGNED NOT NULL,
  session_date CHAR(10)     NOT NULL,
  status       VARCHAR(16)  NOT NULL DEFAULT 'Present',  -- Present | Absent | Excused | No class
  remark       VARCHAR(190) NULL,
  marked_by    VARCHAR(160) NULL,
  marked_at    VARCHAR(32)  NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_att_session (batch_id, student_id, session_date),
  KEY idx_att_batch (batch_id, session_date),
  CONSTRAINT fk_att_batch   FOREIGN KEY (batch_id)   REFERENCES batches(id)  ON DELETE CASCADE,
  CONSTRAINT fk_att_student FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------- placement
CREATE TABLE IF NOT EXISTS placements (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_id   INT UNSIGNED NOT NULL,
  company      VARCHAR(190) NOT NULL,
  role         VARCHAR(160) NULL,
  package_lpa  DECIMAL(8,2) NULL,
  location     VARCHAR(96)  NULL,
  applied_on   CHAR(10)     NULL,
  interview_on CHAR(10)     NULL,
  offer_date   CHAR(10)     NULL,
  joined_on    CHAR(10)     NULL,
  status       VARCHAR(24)  NOT NULL DEFAULT 'Applied',
  remarks      TEXT         NULL,
  created_at   VARCHAR(32)  NOT NULL,
  PRIMARY KEY (id),
  KEY idx_plc_student (student_id),
  KEY idx_plc_status (status),
  CONSTRAINT fk_plc_student FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------------- tasks
CREATE TABLE IF NOT EXISTS tasks (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  title      VARCHAR(190) NOT NULL,
  detail     TEXT         NULL,
  due_date   CHAR(10)     NULL,
  priority   VARCHAR(16)  NOT NULL DEFAULT 'Medium',
  status     VARCHAR(16)  NOT NULL DEFAULT 'Open',   -- Open | Done
  owner      VARCHAR(160) NULL,
  link_type  VARCHAR(24)  NULL,                      -- students | enquiries
  link_id    INT UNSIGNED NULL,
  created_at VARCHAR(32)  NOT NULL,
  done_at    VARCHAR(32)  NULL,
  PRIMARY KEY (id),
  KEY idx_tasks_status (status, due_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------ corporate LMS access
-- People taught at a client's office. They are not on the student register --
-- the company is the customer, not each attendee -- but they still need a way
-- in to the learning portal.
CREATE TABLE IF NOT EXISTS lms_corporate (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  company          VARCHAR(190) NOT NULL,
  name             VARCHAR(160) NOT NULL,
  email            VARCHAR(190) NOT NULL,
  lms_student_id   INT UNSIGNED NULL,
  lms_suspended_at VARCHAR(32)  NULL,
  emailed_at       VARCHAR(32)  NULL,
  created_at       VARCHAR(32)  NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_lmscorp_email (email),
  KEY idx_lmscorp_company (company)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =====================================================================
-- 24 tables. Run it twice and nothing happens the second time.
--
-- CREATING THE DATABASE ITSELF (this file does not, on purpose — so it can
-- be run against a database your host has already made for you):
--
--   CREATE DATABASE dhishaai
--     CHARACTER SET utf8mb4
--     COLLATE utf8mb4_unicode_ci;
--   USE dhishaai;
--   SOURCE schema.mysql.sql;
--
-- LATER, IF YOU WANT PROPER DATE TYPES:
--   dates are CHAR(10) and timestamps VARCHAR(32) here, matching how the
--   application stores and compares them today. Converting them is a
--   separate job, and it is not just ALTER TABLE — every `date('now')`,
--   every julianday() difference and every string comparison in the code
--   changes with them. Do it as its own step, not as part of the move.
-- =====================================================================
