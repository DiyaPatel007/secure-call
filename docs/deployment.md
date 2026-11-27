# Deploying on the college server (DAU)

> **Note:** For local testing with both `livekit` and `web` in containers over HTTP (`http://localhost:3000`), use the root [`docker-compose.yml`](../docker-compose.yml) (`docker compose up -d --build`). This guide covers the **production** HTTPS setup using `infra/docker-compose.prod.yml`.

Everything runs on **one Linux server** with Docker, behind **one domain** (e.g. `meet.dau.ac.in` or `meet.college.edu`).

```
participants' browsers ──HTTPS/WSS 443──▶ Caddy ─┬─ /rtc, /twirp ─▶ LiveKit :7880 (signaling)
                                                  └─ everything else ─▶ web :3000 (app + API)
participants' browsers ──UDP 7882 / TCP 7881 / TURN 3478──▶ LiveKit (encrypted media)
```

This was rehearsed end to end on a development machine (see validation.md §6).

## 1. What to ask the college for

| Item | Why |
| --- | --- |
| A Linux VM/server (Ubuntu 22.04+), **8 vCPU, 8 GB RAM** minimum | LiveKit used ~2.3 cores / 0.9 GB with 300 simulated participants |
| **Network: ≥ 1 Gbps** uplink, ideally unmetered | In a lecture the server sends the host's video to every participant: ~1.5–2.5 Mbps × 300 ≈ 450–750 Mbps |
| A domain name, e.g. `meet.college.edu`, pointing to the server | HTTPS is mandatory for camera/microphone access |
| Open inbound ports: **80, 443 (TCP)**, **7881 (TCP)**, **7882 (UDP)**, **3478 (UDP)**, **30000–30100 (UDP)** | Web + media |
| Reachable **from the internet**, not only campus | People join from home |
| Either Let's Encrypt allowed (ports 80/443 open to the internet) **or** certificate files from IT | TLS certificate |
| Docker Engine + Docker Compose plugin installed | We deploy with Compose |

If only 443 can be opened, see §5.

## 2. Install

```bash
git clone <your repo> secure-call && cd secure-call/infra
cp .env.prod.example .env
cp livekit.prod.example.yaml livekit.prod.yaml
```

Edit **`.env`**:

```bash
docker run --rm livekit/livekit-server:v1.13.11 generate-keys   # -> LIVEKIT_API_KEY / LIVEKIT_API_SECRET
docker run --rm node:24-alpine node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"   # -> HOST_KEY_SECRET
```

Set `DOMAIN=meet.college.edu`.

Edit **`livekit.prod.yaml`**: set `turn.domain` to the same domain. If the server has **no public IP**
(campus NAT with port forwarding), replace `use_external_ip: true` with `node_ip: <public IP that people reach>`.

Certificates:
- Let's Encrypt (default): nothing to do, Caddy obtains and renews them.
- College-provided: put `fullchain.pem` and `privkey.pem` in `infra/certs/` and uncomment the
  `tls /certs/...` line in `infra/Caddyfile`.

## 3. Start, update, stop

```bash
docker compose -f docker-compose.prod.yml up -d --build    # start / update after git pull
docker compose -f docker-compose.prod.yml logs -f livekit  # watch logs
docker compose -f docker-compose.prod.yml down             # stop
```

Open `https://meet.college.edu`, create a meeting, test with a phone on **mobile data** (a different network).

## 4. Checklist before the first real use

- [ ] Fresh keys in `.env` (never the dev values), `.env` not committed
- [ ] HTTPS works with a valid certificate (no browser warning)
- [ ] A test with 2 devices on different networks (home Wi-Fi + mobile data)
- [ ] A small faculty meeting (5–10 people) and a ~20-person class rehearsal before a 300-person lecture
- [ ] The host reads the safety code at the start

## 5. Very strict networks (only 443 allowed)

Some campus or corporate networks block all UDP and every port except 443. LiveKit then falls back
to TCP 7881, which those networks may also block. The fix is **TURN over TLS on port 443**, which
needs its own IP address or a layer-4 (SNI) proxy in front of Caddy, plus a certificate for a
`turn.` subdomain. This is an advanced setup. Do it only if testing shows people can't connect; see the
LiveKit documentation on "TURN/TLS".

## 6. Capacity notes

- One LiveKit server handles one 300–350 person lecture comfortably on the hardware above, or many
  smaller meetings at once. Several large lectures at the same time need more CPU and bandwidth, or a
  second server (LiveKit supports multi-node with Redis).
- The app limits each meeting to `MAX_PARTICIPANTS` (default 400).
- Bandwidth is the real limit: participants who turn their cameras on add little server load because
  nobody subscribes to cameras that aren't on their screen.
