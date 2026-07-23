-- Migration 015: Add 'economic_event' to alert_metric ENUM.
--
-- The economic-check pipeline inserts notifications with
-- metric = 'economic_event', but this value was never added to the
-- alert_metric ENUM (001_initial_schema.sql:13). PostgREST silently
-- rejects the insert (400 → caught → false), so economic event
-- in-app notifications have been silently failing.

ALTER TYPE alert_metric ADD VALUE IF NOT EXISTS 'economic_event';
