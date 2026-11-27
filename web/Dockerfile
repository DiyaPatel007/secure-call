FROM node:24-alpine

WORKDIR /app

# Install bash for the entrypoint script
RUN apk add --no-cache bash

# Copy the entire project into the image
COPY . .

# Install all npm dependencies (including dev deps needed for drizzle‑kit)
RUN npm install

# Build the Next.js application
RUN cd web && npm run build

# Copy static assets and public directory into the standalone output
RUN mkdir -p web/.next/standalone/web/.next \
    && cp -r web/.next/static web/.next/standalone/web/.next/static \
    && cp -r web/public web/.next/standalone/web/public

# Copy Drizzle configuration into the standalone folder so the entrypoint can find it
RUN cp drizzle/drizzle.config.ts web/.next/standalone/drizzle.config.ts

# Install the custom entrypoint script
COPY web/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod 755 /usr/local/bin/entrypoint.sh

# Environment variables for production
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

EXPOSE 3000

# The standalone build lives here; the entrypoint will run migrations before starting the server
WORKDIR /app/web/.next/standalone

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
CMD ["node", "web/server.js"]
