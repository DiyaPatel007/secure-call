#!/bin/sh
# Container start-up: check secrets, create/update database tables, seed, start the server.
# Everything it runs was installed when the image was built (no internet needed here).
set -e

# 1) Refuse to run in production with missing or publicly known secrets.
#    The local docker-compose.yml sets ALLOW_DEV_SECRETS=true to allow the dev defaults.
if [ "$NODE_ENV" = "production" ] && [ "$ALLOW_DEV_SECRETS" != "true" ]; then
  case "$SESSION_SECRET" in
    "" | dev-only-*)
      echo "ERROR: SESSION_SECRET is missing or still the public dev value. Set it in infra/.env." >&2
      exit 1 ;;
  esac
  if [ "${#SESSION_SECRET}" -lt 32 ]; then
    echo "ERROR: SESSION_SECRET must be at least 32 characters." >&2
    exit 1
  fi
fi

# 2) Create or update tables to match web/src/db/schema.ts
cd /app
./node_modules/.bin/drizzle-kit push --config ./drizzle/drizzle.config.ts

# 3) Seed institute settings and the first super admin (only if none exists yet)
cd /app/web
/app/node_modules/.bin/tsx src/db/seed.ts

# 4) Start the Next.js server
cd /app/server
exec "$@"
