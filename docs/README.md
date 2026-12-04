# DAU LMS & Secure Call — Documentation Hub

Welcome to the documentation for **DAU LMS & Secure Call**.

---

## Quick Navigation

| Document | Purpose |
| --- | --- |
| **[Admin Quick-Access Manual](ADMIN_MANUAL.md)** | Operator handbook for site administrators: login, courses, users, CSV import, white-label branding, academics, live moderation, and audit logs. |
| **[System Architecture](architecture.md)** | Two-plane client-server architecture, five flow diagrams and the ER diagram ([diagrams/](diagrams/), SVG + PNG), end-to-end encrypted (E2EE) WebRTC pipeline, `RTCRtpScriptTransform`, frame format, key exchange, LMS architecture, and threat model. |
| **[LMS Guide](lms.md)** | Database schema (31 tables), roles, course workflows, file uploads, quizzes, notes, progress and badges, teacher analytics, live classes, automatic attendance, recordings, notifications and account security. |
| **[Recording Meetings & Lectures](recordings.md)** | Why the host's browser records, permissions, local disk vs. S3 cloud storage, limits and scaling notes. |
| **[REST API Reference](api/README.md)** | HTTP API for Auth, Admin, Courses, Assignments, Attendance, Calendar, Meetings, Recordings, Notifications, Files, Quizzes and Notes, plus the LiveKit webhook. |
| **[Production Deployment Guide](deployment.md)** | Single-server Docker + Caddy HTTPS + LiveKit + TURN setup, firewall ports, and 300+ user capacity planning. |
| **[Worker Message Contract](message-contract.md)** | Type-safe message passing between the main thread and `e2ee.worker.ts`. |
| **[Validation & Benchmarks](validation.md)** | Every test we ran: calls, encryption, speed, 300-participant load test, recording, S3 storage, LMS access control. |

---

## Academic Material

- **[Project Report, IEEE format (PDF)](report/report.pdf)** (`report/report.tex`): the submitted report covering the whole system, testing and future work.
- **[Diagrams](diagrams/)**: system architecture, five flow diagrams and the ER diagram (SVG + PNG); the report uses the PNGs and the app screenshots in `report/figures/`.
