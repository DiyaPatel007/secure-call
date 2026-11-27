# Admin Bulk‑Add Users API

This endpoint allows a platform administrator to create multiple user accounts in a single request. It is intended for onboarding staff, faculty, or students in bulk.

## Endpoint
```
POST /api/admin/users
```

## Authentication & Authorization
- Must be called by an authenticated user with the **admin** role (`super_admin` or `admin`).
- The request is protected by the same session cookie mechanism used throughout the app.

## Request payload
```json
{
  "users": [
    {
      "email": "jane.doe@example.com",
      "fullName": "Jane Doe",
      "role": "faculty" // one of: super_admin, admin, faculty, staff, student
    },
    {
      "email": "john.student@example.com",
      "fullName": "John Student",
      "role": "student"
    }
  ]
}
```
- **email** – unique email address for the new account.
- **fullName** – display name.
- **role** – user role; defaults to `student` if omitted.

## Response
On success the API returns a JSON object containing the created users with generated passwords (plain text) so the admin can communicate them to the new users. The passwords are only returned once at creation.
```json
{
  "created": [
    {
      "id": "b1c2d3e4‑f5a6‑7b8c‑9d0e‑f1a2b3c4d5e6",
      "email": "jane.doe@example.com",
      "fullName": "Jane Doe",
      "role": "faculty",
      "password": "U7k!vP9x"
    },
    {
      "id": "a7b8c9d0‑e1f2‑3a4b‑5c6d‑7e8f9a0b1c2d",
      "email": "john.student@example.com",
      "fullName": "John Student",
      "role": "student",
      "password": "x3L$wQ2z"
    }
  ]
}
```
If any user cannot be created (e.g., email already exists) the whole request fails with a `400` error and an error message describing the problem.

## Example `curl`
```bash
curl -X POST http://localhost:3000/api/admin/users \
  -H "Content-Type: application/json" \
  -b "next-auth.session-token=YOUR_SESSION_COOKIE" \
  -d '{
    "users": [
      {"email": "alice@example.com", "fullName": "Alice", "role": "staff"},
      {"email": "bob@example.com", "fullName": "Bob", "role": "student"}
    ]
  }'
```
Replace `YOUR_SESSION_COOKIE` with the value from an authenticated admin session.

## Notes
- Passwords are generated using `crypto.randomBytes(8).toString('hex')` and stored securely via the `hashPassword` helper (scrypt). 
- Administrators should communicate the generated passwords to the new users via a secure channel and encourage them to change their password after first login.
- The endpoint lives under `web/src/app/api/admin/users/route.ts` and is already protected by `isAdminRole`.

---
*This documentation is part of the repository's `/docs/api` folder and can be referenced from the main README or a documentation site.*
