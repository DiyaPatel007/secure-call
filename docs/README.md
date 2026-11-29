# DAU LMS & Secure Call — Documentation Hub

Welcome to the documentation for **DAU LMS & Secure Call**.

---

## Quick Navigation

| Document | Purpose |
| --- | --- |
| **[Admin Quick-Access Manual](ADMIN_MANUAL.md)** | Operator handbook for site administrators: login, courses, users, CSV import, white-label branding, academics, live moderation, and audit logs. |
| **[System Architecture](architecture.md)** | End-to-end encrypted (E2EE) WebRTC pipeline, `RTCRtpScriptTransform`, frame format, key exchange, LMS architecture, and threat model. |
| **[LMS & White-Label Guide](lms.md)** | Database schema (22 tables), OKLCH color extraction engine, RBAC, course workflows, and LiveKit auto-attendance. |
| **[REST API Reference](api/README.md)** | Complete HTTP API documentation for Auth, Admin, Courses, Assignments, Attendance, Calendar, and Meetings. |
| **[Production Deployment Guide](deployment.md)** | Single-server Docker + Caddy HTTPS + LiveKit + TURN setup, firewall ports, and 300+ user capacity planning. |
| **[Worker Message Contract](message-contract.md)** | Type-safe message passing between the main thread and `e2ee.worker.ts`. |
| **[Validation & Benchmarks](validation.md)** | Functional test matrix, security verification, crypto latency measurements, and 300-participant load test results. |

---

## Academic & Presentation Materials

- **[Engineering Project Guide (PDF)](guide/project-guide.pdf)** (`guide/project-guide.tex`) — Complete formal engineering report.
- **[Presentation Deck (PDF)](presentation/main.pdf)** (`presentation/main.tex`) — Beamer defense slide deck.
