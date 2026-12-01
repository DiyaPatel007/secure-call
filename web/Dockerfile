# Production image for the web app (UI + API + LMS). Build from the PROJECT ROOT:
#   docker build -f web/Dockerfile .
# (docker-compose.yml and infra/docker-compose.prod.yml already do this.)

# 1) Install exact dependencies (from web/package-lock.json) and build Next.js
FROM node:24-alpine AS build
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# 2) Only the tools the startup script needs: drizzle-kit (create/update tables)
#    and tsx (run the seed script). Versions are read from web/package-lock.json,
#    so they always match what the app was built with. Installed here, at build
#    time, so the container never needs internet access when it starts.
FROM node:24-alpine AS dbtools
WORKDIR /tools
COPY web/package-lock.json ./web-lock.json
RUN node -e "const p=require('./web-lock.json').packages; const deps={}; for (const n of ['drizzle-kit','drizzle-orm','pg','sharp','tsx']) deps[n]=p['node_modules/'+n].version; require('fs').writeFileSync('package.json', JSON.stringify({private:true, dependencies:deps}));" \
 && npm install --no-audit --no-fund

# 3) Runtime image
FROM node:24-alpine
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    UPLOAD_DIR=/app/data/uploads \
    STORAGE_DIR=/app/data/storage
WORKDIR /app

# ffmpeg finishes recordings (adds the index players need for seeking; no re-encoding)
RUN apk add --no-cache ffmpeg

# Database tools + the files they read (schema, seed, drizzle config)
COPY --from=dbtools /tools/node_modules ./node_modules
COPY drizzle/drizzle.config.ts ./drizzle/drizzle.config.ts
COPY web/tsconfig.json ./web/tsconfig.json
COPY web/src/db ./web/src/db
COPY web/src/lib/branding ./web/src/lib/branding

# The self-contained Next.js server
COPY --from=build /app/web/.next/standalone ./server
COPY --from=build /app/web/.next/static ./server/.next/static
COPY --from=build /app/web/public ./server/public

COPY web/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod 755 /usr/local/bin/entrypoint.sh \
 && mkdir -p /app/data/uploads /app/data/storage \
 && chown -R node:node /app/data

# Run as an unprivileged user, not root
USER node
EXPOSE 3000
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
CMD ["node", "server.js"]
