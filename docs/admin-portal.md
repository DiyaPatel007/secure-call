# Admin Portal Documentation

The platform provides a **dedicated admin portal** that is **not linked** from any public pages. It can be accessed directly via:
```
https://<your-domain>/admin
```
Only users who know the URL and have the admin credentials can reach it.

## Default Admin Credentials
- **Email:** `admin@dau.ac.in`
- **Password:** `admin123`

These credentials are seeded automatically when the database is initialized (see `web/src/db/seed.ts`). Administrators can change the email or password later via the admin UI or by updating the database directly.

## Admin Portal UI
The admin portal presents a simple login form that accepts the above email and password. After successful authentication, the admin can:
- Manage institute branding (logo, colors, etc.)
- Create and manage courses
- Bulk‑add users via the **Bulk‑Add Users API** (`/api/admin/users`)
- View attendance and grading data

> **Note:** The admin portal is intentionally **unlinked** from the home page, dashboard, or any student‑facing pages to prevent accidental discovery. Access is only possible if a user knows the exact URL.

## Changing the Default Admin Details
You can modify the admin credentials by editing the seed values in `web/src/db/seed.ts` or by using the admin UI’s **Account Settings** (once logged in). After changing, be sure to restart the server if you edited the seed file.

---
*This documentation resides at `docs/admin-portal.md` and can be referenced from the main README or any external documentation site.*
