-- Migration to create required tables and enums for the LMS
-- Enums
CREATE TYPE user_role AS ENUM ('super_admin', 'admin', 'faculty', 'staff', 'student');
CREATE TYPE user_status AS ENUM ('active', 'suspended', 'graduated', 'invited');
CREATE TYPE auth_provider AS ENUM ('local', 'oidc', 'saml');
CREATE TYPE theme_preference AS ENUM ('light', 'dark', 'system');

-- Users table
CREATE TABLE "users" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "email" text NOT NULL UNIQUE,
  "username" text NOT NULL UNIQUE,
  "student_roll_no" text UNIQUE,
  "employee_id" text UNIQUE,
  "full_name" text NOT NULL,
  "avatar_url" text,
  "phone" text,
  "bio" text,
  "role" user_role NOT NULL DEFAULT 'student',
  "department_id" uuid REFERENCES departments(id) ON DELETE SET NULL,
  "program_id" uuid REFERENCES programs(id) ON DELETE SET NULL,
  "admission_year" integer,
  "password_hash" text,
  "auth_provider" auth_provider NOT NULL DEFAULT 'local',
  "theme_preference" theme_preference NOT NULL DEFAULT 'system',
  "status" user_status NOT NULL DEFAULT 'active',
  "last_login_at" timestamp with time zone,
  "created_at" timestamp with time zone NOT NULL DEFAULT now()
);

-- You may add other tables later via further migrations.
