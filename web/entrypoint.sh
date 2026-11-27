#!/usr/bin/env bash
set -e

# Go to project root where package.json and drizzle config live
cd /app

# Install production dependencies – NODE_ENV is production so devDependencies are skipped by default
npm ci --omit=dev || true

# Ensure drizzle-kit and tsx are present for migrations and seeding (dev-only tools).
# NODE_ENV must be unset/development so npm actually writes to node_modules.
NODE_ENV=development npm install drizzle-kit@0.31.11 tsx --no-save

# Run migrations using the locally installed binary via npx (resolves from local node_modules)
npx drizzle-kit push --config ./drizzle/drizzle.config.ts

# Seed the database (adds super-admin if the DB is empty)
(cd /app/web && /app/node_modules/.bin/tsx src/db/seed.ts)

# Start the Next.js server from the standalone build directory
cd /app/web/.next/standalone
exec "$@"
