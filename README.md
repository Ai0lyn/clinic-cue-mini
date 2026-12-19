# Clinic Cue - CS106 Mini Project
Emerging technology: **QR-enabled check-in and queue verification**.
Stack: Node.js, Express, EJS, Bootstrap 5, SQLite (uses better-sqlite3 if installed, otherwise built-in node:sqlite on Node 22.13+), bcryptjs, qrcode.

## Run
1. `npm install`
2. Copy `.env.example` to `.env` and edit values.
3. `node app.js` then open http://localhost:3000
4. Staff login uses `STAFF_PATIENT_ID` / `STAFF_PASSWORD` from `.env`. Patients register at `/register`.

## Staff pages
The staff **Services** page links to everything: Staff Queue, Patient Records, Patients, Clinic Notices and **Reports and Graphs** (`/staff/reports`). Reports show, for a chosen month and year, the percentage of appointments that were done, absent, cancelled or still pending, the attendance rate (done / done + absent), the number of patients, and a bar chart of appointments per month.

## Short check-in code
Each booking also gets a 6-character code (shown as `K7M-4QX` on My Queue). If scanning is not possible, staff type it into the manual box on the staff page. Letters are not case-sensitive, the dash is optional, and look-alike characters (0, O, 1, I) are never used. It only works for a booking that is for today and still `booked`, just like the QR. Older bookings get a code automatically when the app starts.

## CRUD summary (Lab 7)
| Entity | Create | Read | Update | Delete |
|---|---|---|---|---|
| Appointments | Book a slot (`POST /schedule`) | My Queue, My Records, staff queue | Reschedule (`POST /appointments/:id/reschedule`), cancel, staff mark done/absent | Remove a cancelled appointment from My Records |
| Patient records (staff, `/staff/records`) | Staff adds a record for any patient | Search and filter by patient, status, date | Staff edits patient, date, time, status | Staff deletes a record |
| Patients (users) | Register (`/register`) | Staff: `/staff/patients`; patient: `/profile` | Patient: Patient ID, name, password (`/profile`; the current password is required to change the ID or password); staff: edit Patient ID and name | Patient: delete own account; staff: delete patient |
| Clinic notices | Staff posts (`/staff/notices`) | Shown on the Home page | Staff edits | Staff deletes |

All queries are parameterized. Deleting a patient also deletes their appointments (done in one transaction).

## How QR check-in works
Booking creates a random, unguessable token. The patient's "My Queue" page shows a QR code encoding
`BASE_URL/staff/checkin/<token>`. Staff scan it with a phone camera while logged in; the server verifies the token,
checks the booking is for today and still `booked`, then marks it `checked_in`. "Call next" only picks checked-in patients.
Staff can tap **Scan patient QR** on the staff page to scan inside the app (no camera app needed). It uses the browser's built-in QR reader (Chrome on Android) or the jsQR library as a fallback, then checks the patient in using the same server route as the manual box. Browsers only allow camera access on HTTPS or `http://localhost`, so on the same phone that runs the server use `http://localhost:3000`. If staff open the site from another device over plain `http://192.168...`, the camera will be blocked; use the manual box, a camera app, or deploy with HTTPS. For patients' QR codes to point to the right address, set `BASE_URL` to the address staff will use.

## Lab mapping
| Lab | Where |
|---|---|
| 3 Routing and views | `app.js` (Home, About, Services routes passing data to EJS), `views/partials/` (head, navbar, footer), `404.ejs` |
| 4 Responsive UI | Bootstrap grid and navbar in `views/`, `public/css/style.css`; wireframes, navigation flow and peer-check sheet in `docs/LAB4_WIREFRAMES.md` |
| 5 Client-side validation and DOM events | `public/js/validate.js` (register, login), `public/js/schedule.js` (date check, hide-full filter, live estimated start time) |
| 6 Server-side | `routes/`, `app.js`, GET/POST, `.env` config |
| 7 Database CRUD | `db.js`, parameterized queries in routes |
| 8 Validation/errors/logging | `routes/auth.js`, `lib/queue.js`, request log and central error handler in `app.js` (malformed JSON returns 400, not 500), id checks in `routes/api.js` and `routes/staff.js` |
| 9 Consume a REST API | `lib/externalApi.js`, evidence guide `docs/LAB9_EVIDENCE.md`, (Nager.Date public holidays API on the Home page, with timeout, error and no-data handling) |
| 10 Build REST API | `routes/api.js`; Postman collection in `postman/` |
| 11 Auth | `middleware/auth.js`, bcrypt hashing, roles patient/staff |
| Dashboard/report | staff page summary cards + 7-day report (`routes/staff.js`) |
| AI-assisted feature | `lib/ai.js`, `POST /schedule/suggest` in `routes/patient.js`, panel in `views/schedule.ejs`, `tests/ai.test.js`; integration notes, privacy, limitations and fallback in `docs/AI_INTEGRATION.md` |
| 12 Deployment | `.env.example`, `.gitignore`, `/health` endpoint, `npm run smoke` (`scripts/smoke.js`), checklist below |
| Mini Project tech | QR check-in (`routes/patient.js`, `routes/staff.js`) |

## REST endpoints (session cookie required; log in via the web form first)
| Method | Path | Role | Success | Errors |
|---|---|---|---|---|
| GET | /api/appointments | any | 200 list | 401 |
| GET | /api/appointments/:id | owner/staff | 200 | 400 (id not a number), 401, 403, 404 |
| POST | /api/appointments `{slot_date, slot_time}` | patient | 201 | 400, 401, 403, 409 |
| PATCH | /api/appointments/:id/status `{status:"done"|"absent"}` | staff | 200 | 400, 401, 403, 404, 409 |
| DELETE | /api/appointments/:id | patient (owner) | 204 | 401, 403, 404, 409 |

Malformed JSON bodies return `400 {"error":"Malformed JSON body."}`. Postman requests with tests are in `postman/` (import the collection; set `baseUrl`).

## Tests
- `npm test` runs the AI module tests (no packages or network needed).
- `npm run smoke` checks a running server (health, pages, 404, protected routes, bad JSON). Use `SMOKE_URL=https://your-address npm run smoke` for the deployed app.

## AI-assisted slot suggestion
On `/schedule`, a patient can type a preference such as "tomorrow morning". The assistant suggests one open slot, the server verifies it, and the patient still presses Book. Default `AI_MODE=mock` runs locally with no API. See `docs/AI_INTEGRATION.md` for privacy, limitations and fallback behaviour.

## Role / access test matrix
| Action | Guest | Patient | Staff |
|---|---|---|---|
| /schedule, /schedule/suggest, /my-queue, /records | redirect to login | allowed | 403 |
| /staff, /staff/checkin/:token, /staff/notices, /staff/patients | redirect to login | 403 | allowed |
| /profile | redirect to login | allowed | 403 |
| PATCH status API | 401 | 403 | 200 |
| View another patient's appointment | 401 | 403 | 200 |

## Deployment checklist
- [ ] Secrets only in `.env` (not in source, not committed)
- [ ] `npm install` works on a clean folder
- [ ] Strong `SESSION_SECRET` and staff password set (the app refuses to start in production with the default secret)
- [ ] `NODE_ENV=production`; `COOKIE_SECURE=true` if served over HTTPS
- [ ] `AI_MODE` set to the approved option; no `AI_MOCK_FAIL` left in `.env`; `AI_API_KEY` only in `.env`
- [ ] `GET /health` returns 200 and `npm run smoke` passes
- [ ] `BASE_URL` matches the deployed address
- [ ] Smoke test: register, login, book, QR check-in, call next, done
- [ ] Deployment address / server path written here: ________

Note: sessions use the default in-memory store, which is fine for a class demo but resets on restart and is not meant for large production use. SQLite data is stored in `clinic.db` (set `DB_FILE` to change); back it up if the data matters.

## Optional settings
`HOLIDAYS_TIMEOUT_MS` (set to `1` to demo the timeout), `HOLIDAY_COUNTRY` (default `PH`) and `HOLIDAYS_API_BASE` in `.env` change the holidays API. Set `HOLIDAYS_API_BASE` to a bad address to demonstrate the error handling (Lab 9 evidence), then remove it.
