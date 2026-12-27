/*
# Create habits and habit_logs tables for Momentum habit tracker

## Overview
This migration creates the core data model for Momentum, a habit-tracking app.
Users create an account, add 4-5 custom habits, and check them off daily.
The app tracks completion over time and generates analytics.

## New Tables

### 1. habits
Stores each user's custom habits/tasks.
- `id` (uuid, primary key)
- `user_id` (uuid, not null, defaults to the authenticated user via auth.uid())
- `name` (text, not null) — the habit name, e.g. "Study", "Exercise"
- `color` (text, nullable) — optional accent color for the habit
- `created_at` (timestamptz, defaults to now())
- `active` (boolean, default true) — soft-delete / archive flag

### 2. habit_logs
Records daily completion status for each habit. One row per habit per day.
- `id` (uuid, primary key)
- `habit_id` (uuid, not null, FK to habits.id ON DELETE CASCADE)
- `user_id` (uuid, not null, defaults to auth.uid(), FK to auth.users.id ON DELETE CASCADE)
- `log_date` (date, not null) — the calendar day this log covers
- `completed` (boolean, default false) — whether the habit was completed that day
- `created_at` (timestamptz, defaults to now())
- Unique constraint on (habit_id, log_date) so there's only one log per habit per day

## Security (Row Level Security)
- RLS enabled on both tables.
- Both tables are owner-scoped: users can only CRUD their own rows.
- Policies use auth.uid() = user_id for ownership checks.
- habit_logs ownership is checked via user_id column (not parent), so child-row access is direct.

## Important Notes
1. user_id columns default to auth.uid() so client inserts that omit user_id still pass the WITH CHECK policy.
2. habit_logs has a unique constraint on (habit_id, log_date) to prevent duplicate daily entries.
3. ON DELETE CASCADE ensures deleting a habit also removes its logs.
*/

CREATE TABLE IF NOT EXISTS habits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  color text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE habits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_habits" ON habits;
CREATE POLICY "select_own_habits" ON habits FOR SELECT
  TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own_habits" ON habits;
CREATE POLICY "insert_own_habits" ON habits FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update_own_habits" ON habits;
CREATE POLICY "update_own_habits" ON habits FOR UPDATE
  TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "delete_own_habits" ON habits;
CREATE POLICY "delete_own_habits" ON habits FOR DELETE
  TO authenticated USING (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS habit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  habit_id uuid NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  log_date date NOT NULL,
  completed boolean NOT NULL DEFAULT false,
  created_at timestamptz DEFAULT now(),
  UNIQUE (habit_id, log_date)
);

ALTER TABLE habit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_habit_logs" ON habit_logs;
CREATE POLICY "select_own_habit_logs" ON habit_logs FOR SELECT
  TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own_habit_logs" ON habit_logs;
CREATE POLICY "insert_own_habit_logs" ON habit_logs FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update_own_habit_logs" ON habit_logs;
CREATE POLICY "update_own_habit_logs" ON habit_logs FOR UPDATE
  TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "delete_own_habit_logs" ON habit_logs;
CREATE POLICY "delete_own_habit_logs" ON habit_logs FOR DELETE
  TO authenticated USING (auth.uid() = user_id);

-- Indexes for common query patterns
CREATE INDEX IF NOT EXISTS idx_habits_user_id ON habits(user_id);
CREATE INDEX IF NOT EXISTS idx_habit_logs_user_id ON habit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_habit_logs_habit_id ON habit_logs(habit_id);
CREATE INDEX IF NOT EXISTS idx_habit_logs_log_date ON habit_logs(log_date);
