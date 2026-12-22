#!/usr/bin/env bash
# Builds a throwaway database from every migration and runs the SQL tests.
# Uses the normal PG* variables (PGHOST, PGUSER, PGPASSWORD).
set -euo pipefail
cd "$(dirname "$0")/.."
DB=xs_salon_test
psql -qd postgres -c "drop database if exists $DB" -c "create database $DB"
P="psql -qX -v ON_ERROR_STOP=1 -d $DB"
$P -f tests/00_supabase_stub.sql
for f in migrations/*.sql; do $P -f "$f"; done
for f in tests/[1-9]*.sql; do echo "▶ $f"; $P -f "$f"; done
echo "All database tests passed"
