# Clinic Cue - CS106 Mini Project
Emerging technology: **QR-enabled check-in and queue verification**.
Stack: Node.js, Express, EJS, Bootstrap 5, SQLite (uses better-sqlite3 if installed, otherwise built-in node:sqlite on Node 22.13+), bcryptjs, qrcode.

## Run
1. `npm install`
2. Copy `.env.example` to `.env` and edit values.
3. `node app.js` then open http://localhost:3000
4. Staff login uses `STAFF_PATIENT_ID` / `STAFF_PASSWORD` from `.env`. Patients register at `/register`.

## How QR check-in works
Booking creates a random, unguessable token. The patient's "My Queue" page shows a QR code encoding
`BASE_URL/staff/checkin/<token>`. Staff scan it with a phone camera while logged in; the server verifies the token,
checks the booking is for today and still `booked`, then marks it `checked_in`. "Call next" only picks checked-in patients.
For phone scanning, set `BASE_URL` to your PC's LAN IP.

## Lab mapping
| Lab | Where |
|---|---|
| 6 Server-side | `routes/`, `app.js`, GET/POST, `.env` config |
| 7 Database CRUD | `db.js`, parameterized queries in routes |
| 8 Validation/errors | `routes/auth.js`, `lib/queue.js`, error handler in `app.js` |
| 9/10 REST | `routes/api.js` (build); test in Postman |
| 11 Auth | `middleware/auth.js`, bcrypt hashing, roles patient/staff |
| Dashboard/report | staff page summary cards + 7-day report (`routes/staff.js`) |
| 12 Deployment | `.env.example`, `.gitignore`, checklist below |
| Mini Project tech | QR check-in (`routes/patient.js`, `routes/staff.js`) |

## REST endpoints (session cookie required; log in via the web form first)
| Method | Path | Role | Success | Errors |
|---|---|---|---|---|
| GET | /api/appointments | any | 200 list | 401 |
| GET | /api/appointments/:id | owner/staff | 200 | 401, 403, 404 |
| POST | /api/appointments `{slot_date, slot_time}` | patient | 201 | 400, 401, 403, 409 |
| PATCH | /api/appointments/:id/status `{status:"done"|"absent"}` | staff | 200 | 400, 401, 403, 404 |
| DELETE | /api/appointments/:id | patient (owner) | 204 | 401, 403, 404, 409 |

## Role / access test matrix
| Action | Guest | Patient | Staff |
|---|---|---|---|
| /book, /my-queue | redirect to login | allowed | 403 |
| /staff, /staff/checkin/:token | redirect to login | 403 | allowed |
| PATCH status API | 401 | 403 | 200 |
| View another patient's appointment | 401 | 403 | 200 |

## Deployment checklist
- [ ] Secrets only in `.env` (not in source, not committed)
- [ ] `npm install` works on a clean folder
- [ ] Strong `SESSION_SECRET` and staff password set
- [ ] `BASE_URL` matches the deployed address
- [ ] Smoke test: register, login, book, QR check-in, call next, done
- [ ] Deployment address / server path written here: ________
