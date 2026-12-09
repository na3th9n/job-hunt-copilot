#!/usr/bin/env bash
# Proves the pre-commit hook blocks a fake secret and lets a clean commit through.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

cd "$tmp"
git init -q && git config user.email t@test.local && git config user.name test
cp "$root/.gitleaks.toml" . && mkdir .githooks && cp "$root/.githooks/pre-commit" .githooks/
git config core.hooksPath .githooks
git add . && git commit -qm init

fail=0
expect_blocked() { # name, file content
  printf '%s\n' "$2" > leak.ts && git add leak.ts
  if git commit -qm "$1" >/dev/null 2>&1; then echo "✗ NOT blocked: $1"; fail=1; git reset -q --soft HEAD~1; else echo "✓ blocked: $1"; fi
  git reset -q leak.ts; rm -f leak.ts
}
# Fake keys are assembled at runtime so this script itself never contains one.
rand() { LC_ALL=C tr -dc "$1" </dev/urandom | head -c "$2"; }
expect_blocked "AWS key" "const k = \"AKIA$(rand 'A-Z2-7' 16)\";"
expect_blocked "Supabase secret key" "const k = \"sb_secret_$(rand 'A-Za-z0-9' 32)\";"
expect_blocked "Trigger.dev key" "TRIGGER_SECRET_KEY=tr_dev_$(rand 'A-Za-z0-9' 24)"
expect_blocked "Postgres URL with password" "DATABASE_URL=postgresql://postgres.abc:$(rand 'A-Za-z0-9' 20)@aws-0-us-east-1.pooler.supabase.com:5432/postgres"
printf 'X=1\n' > .env.local && git add -f .env.local
if git commit -qm env >/dev/null 2>&1; then echo "✗ NOT blocked: .env.local"; fail=1; else echo "✓ blocked: .env.local"; fi
git reset -q .env.local; rm .env.local

printf 'const local = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";\n' > ok.ts && git add ok.ts
if git commit -qm clean >/dev/null 2>&1; then echo "✓ clean commit allowed"; else echo "✗ clean commit was blocked"; fail=1; fi
exit $fail
