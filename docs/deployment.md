# Production & Self-Hosting Deployment Guide

> **Local / Development Containers:** For local evaluation with LiveKit, PostgreSQL 17, and the Next.js app over HTTP (`http://localhost:3000`), run `docker compose up -d --build` from the repository root. This guide covers **production HTTPS deployment** using `infra/docker-compose.prod.yml`.

---

## 1. Architecture Overview

Everything runs on **one Linux host** with Docker Compose behind **one domain** (e.g., `meet.dau.ac.in`):

```
Browsers ──HTTPS/WSS :443──▶ Caddy ─┬─ /rtc, /twirp ─▶ LiveKit :7880 (signaling & API)
                                    └─ everything else ─▶ web :3000  (Next.js LMS + API)
Browsers ──UDP :7882 / TCP :7881 / TURN :3478──▶ LiveKit (E2EE media)
web ──internal network──▶ postgres :5432
LiveKit ──internal network──▶ web :3000/api/webhooks/livekit (signed webhooks: automatic attendance)
```

---

## 2. Infrastructure Requirements

| Requirement | Recommendation | Reason |
| --- | --- | --- |
| **OS** | Ubuntu 22.04+ / Debian 12+ with Docker Engine & Compose v2 | Container runtime |
| **Compute** | **8 vCPU, 8 GB RAM** minimum | LiveKit used ~2.3 cores / 0.9 GB at 300 simulated participants; recording processing (`ffmpeg -c copy`) is light |
| **Network** | **≥ 1 Gbps** uplink, unmetered | A 300-student lecture (~1.5–2.5 Mbps × 300) requires ~450–750 Mbps egress |
| **DNS** | Public A/AAAA record (e.g. `meet.college.edu`) | Required for HTTPS (`getUserMedia` / WebCrypto) |
| **Firewall (Inbound)** | **80, 443 (TCP)**; **7881 (TCP)**; **7882 (UDP)**; **3478 (UDP)**; **30000–30100 (UDP)** | Web, signaling, WebRTC media, and TURN relay |
| **TLS Certificates** | Let's Encrypt (automatic via Caddy) or institutional cert files | Browser requirement for camera/mic/E2EE |

---

## 3. Step-by-Step Setup

### 1. Clone & Copy Templates
```bash
git clone <your-repo-url> secure-call
cd secure-call/infra
cp .env.prod.example .env
cp livekit.prod.example.yaml livekit.prod.yaml
```

### 2. Generate Production Secrets
Run these commands to generate cryptographic keys:
```bash
# Generate LIVEKIT_API_KEY and LIVEKIT_API_SECRET
docker run --rm livekit/livekit-server:v1.13.11 generate-keys

# Generate HOST_KEY_SECRET
docker run --rm node:24-alpine node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Edit `infra/.env`:
- `DOMAIN=meet.college.edu`
- `LIVEKIT_API_KEY=<generated>`
- `LIVEKIT_API_SECRET=<generated>`
- `HOST_KEY_SECRET=<generated>`
- `MAX_PARTICIPANTS=400`

- `POSTGRES_PASSWORD=<generated>` (run the second command again)
- `SESSION_SECRET=<generated>` (again; at least 32 characters)
- `SEED_ADMIN_EMAIL=admin@dau.ac.in`
- `SEED_ADMIN_PASSWORD=<generated>` (again; at least 12 characters)

> **LMS database:** `docker-compose.prod.yml` runs PostgreSQL 17 (reachable only by the `web` container) and builds `DATABASE_URL` from `POSTGRES_PASSWORD`. Compose refuses to start if a required value is missing, and the app refuses the public dev secrets (`SESSION_SECRET` and the `Admin@12345` password). On the first start the tables are created and the super admin is added from `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`; log in, change that password, and you may then remove `SEED_ADMIN_PASSWORD` from `.env`.
>
> **Backups:** the database and uploaded files live in the Docker volumes `pg_data` and `lms_storage`. Back them up, and never run `docker compose ... down -v`, which deletes them.

### 3. Configure LiveKit (`infra/livekit.prod.yaml`)
- Set `turn.domain` to match your `DOMAIN` (e.g. `meet.college.edu`).
- **Automatic attendance:** uncomment the `webhook` section and set `api_key` to the same value as `LIVEKIT_API_KEY` in `.env` (LiveKit signs each webhook with the matching secret). The URL `http://web:3000/api/webhooks/livekit` stays inside the Docker network.
- **Campus NAT / No Public IP:** If the server sits behind NAT with port forwarding, remove `use_external_ip: true` and set `node_ip: <public-IP>`.

### 4. Configure TLS Certificates (`infra/Caddyfile`)
- **Let's Encrypt (Default):** Ensure ports `80` and `443` are reachable from the internet; Caddy obtains and renews certificates automatically.
- **College-Provided Certificates:** Place `fullchain.pem` and `privkey.pem` in `infra/certs/` and uncomment `tls /certs/fullchain.pem /certs/privkey.pem` in `infra/Caddyfile`.

### 5. Recording Storage
Recordings are saved on this server (the `lms_storage` Docker volume) by default. When the college provides cloud storage, set `STORAGE_DRIVER=s3` and the `S3_*` values in `infra/.env` (AWS S3, MinIO, Cloudflare R2, Wasabi or any S3-compatible service) and restart: no code changes. Size limit per recording: `RECORDING_MAX_MB`. Plan about 0.7 GB of storage per recorded hour. Details: [recordings.md](recordings.md).

### 6. Campus Photo on the Login Page
Put the college campus photo at `web/public/login-bg.jpg` before building (the login page matches the ERP login; without the photo it shows a charcoal-to-red gradient).

### 7. Uploads
`UPLOAD_MAX_MB` (default 25) limits course file uploads. Files are kept in the same storage as recordings.

---

## 4. Start, Monitor & Update

```bash
cd infra
docker compose -f docker-compose.prod.yml up -d --build
```

Useful operational commands:
```bash
# Follow logs
docker compose -f docker-compose.prod.yml logs -f caddy livekit web postgres

# Update after git pull
git pull && docker compose -f docker-compose.prod.yml up -d --build

# Stop stack
docker compose -f docker-compose.prod.yml down
```

---

## 5. Pre-Launch Verification Checklist

- [ ] Fresh `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `HOST_KEY_SECRET`, `POSTGRES_PASSWORD`, `SESSION_SECRET`, and `SEED_ADMIN_PASSWORD` set (never dev defaults).
- [ ] Logged in as the super admin and changed its password.
- [ ] `.env` and `livekit.prod.yaml` excluded from Git.
- [ ] HTTPS loads cleanly with a valid TLS certificate (no browser security warnings).
- [ ] Cross-network call verified (e.g., laptop on Wi-Fi + phone on mobile data).
- [ ] Safety code verification tested by host and participant.
- [ ] Recording tested end to end (start, stop, play with seeking) and storage chosen (`lms_storage` volume or `STORAGE_DRIVER=s3`).
- [ ] Campus photo present at `web/public/login-bg.jpg`.
- [ ] A file upload and download tested (material and submission).
- [ ] Automatic attendance: `webhook` section enabled in `livekit.prod.yaml`; start a test live class from a course, join as a signed-in student, and check that the **Attendance** tab shows them present with time in class.

---

## 6. Strict Firewalls & Capacity Planning

- **Port-443-Only Networks:** If a campus or corporate firewall blocks all UDP and TCP `7881`, configure **TURN over TLS on port 443** using a dedicated `turn.<domain>` IP or SNI layer-4 proxy in front of Caddy (see LiveKit's TURN/TLS documentation).
- **Scaling:** A single LiveKit instance on 8 vCPU / 8 GB RAM comfortably handles a 300–350 participant lecture or multiple concurrent meetings. For multiple simultaneous 300+ lectures, scale horizontally with LiveKit multi-node + Redis.
