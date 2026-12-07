# MCMS API — Express + MongoDB backend

REST API for the MCM Mirpur Municipal Complaint Management System. It lives inside the React frontend project (`figma-to-react/server`); the frontend is the parent folder.

## Quick start

Prerequisites: Node.js 18+ and a local MongoDB service on `mongodb://localhost:27017`.

```bash
cd figma-to-react/server
npm install
cp .env.example .env      # then set JWT_SECRET to a long random string
npm run seed              # loads demo users, tickets and notifications
npm run dev               # http://localhost:5000  (nodemon)
```

| Script | What it does |
|---|---|
| `npm run dev` | Starts the API with auto-restart (nodemon) |
| `npm start` | Starts the API with plain node |
| `npm run seed` | **Wipes** users, tickets and notifications, then loads demo data |
| `npm run seed -- --destroy` | Wipes the three collections without reseeding |

## Demo accounts (after `npm run seed`)

| Role | Email | Password |
|---|---|---|
| Admin | admin@mcmirpur.gov.pk | admin123 |
| Worker | ahmed.raza@mcmirpur.gov.pk | worker123 |
| Citizen | arsalan.khan@example.com | citizen123 |

All other seeded workers use `worker123` and all citizens use `citizen123`. The seed creates exactly **10 citizens** (each with 3–4 reports) and **10 approved workers** across all four departments — Plumbing (Sewerage & Water) 2, Electrical 3, Sanitation 3, Road Works 2 — each with one new task (ASSIGNED) and one task in progress (load 2/4, no overload). It also adds 6 pending worker applications and 39 tickets ( every one with a real issue-matched photo from `uploads/seed/` — CC-licensed, credits in `uploads/seed/CREDITS.json`), 11 support requests (citizens, visitors, field-worker equipment and fleet requests) and notifications for every role. Ticket timelines use real timestamps relative to when you run the seed.

### Service area
Complaints can only be pinned inside Mirpur city (`utils/geo.js` → `CITY_BOUNDS`, mirrored in `src/utils/geo.js`). `POST /api/tickets` rejects coordinates outside it.

### Field-work endpoints (added)
| Method | Path | Access | Body |
|---|---|---|---|
| PUT | `/api/tickets/:id/gear` | assigned worker / admin | `{ items: [{ key, checked }] }` — category gear checklist; essential items must be checked before `/start` |
| PUT | `/api/tickets/:id/start` | assigned worker / admin | `{ lat, lng, accuracy }` optional GPS check-in |
| PUT | `/api/tickets/:id/complete` | assigned worker / admin | multipart `afterPhoto` + `lat`, `lng`, `accuracy`, `photoTakenAt` → GPS (≤150 m) and timestamp verification |
| POST | `/api/tickets/:id/escalate` | assigned worker | help: `{ type:'assistance', category, resource, quantity, urgency, reason≥15 }`; impediment: `{ type:'impediment', category, expectedDelayHours, reason≥15 }` |
| PUT | `/api/tickets/:id/escalations/:escalationId` | admin | `{ response }` — dispatch reply to the worker |
| PUT | `/api/auth/location` | worker | `{ lat, lng, accuracy }` (stored only when location sharing is on) |
| GET | `/api/support?status=&source=citizen\|worker\|guest` | admin | categorized inbox with per-source counts |
| GET | `/api/stats/system` | admin | system overview for System Settings |

## Environment (`.env`)

| Key | Example | Notes |
|---|---|---|
| `PORT` | `5000` | |
| `NODE_ENV` | `development` | In development the forgot-password response also includes the reset link, so you can test without email |
| `MONGO_URI` | `mongodb://localhost:27017/mcms_mirpur` | |
| `JWT_SECRET` | random string | Required; the server refuses to start without it |
| `JWT_EXPIRE` | `30d` | |
| `CLIENT_URL` | `http://localhost:5173` | CORS origin(s), comma-separated; the first one is used in reset links. Any `localhost` port is also allowed in development |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` | `smtp.gmail.com` / `587` / … | Password-reset email. Leave empty to print emails to the console instead. For Gmail use an [app password](https://myaccount.google.com/apppasswords) |
| `MAIL_FROM` | `MCM Mirpur <no-reply@mcmirpur.gov.pk>` | Sender shown on emails |
| `TRUST_PROXY` | `1` | Set only when running behind a reverse proxy, so rate limits see real client IPs |

### Security
- **Rate limits (per IP):** 10 *failed* logins per 15 min (successful logins never count), 10 sign-ups per hour, 5 password-reset requests per 15 min, 10 public support messages per 15 min. Blocked requests get `429`.
- **Headers:** `helmet` security headers; uploads stay embeddable from the React app's origin.
- **Passwords:** minimum 8 characters everywhere. Changing or resetting a password signs out every other session (tokens issued before the change are rejected); the device that changed it gets a fresh token.
- **Privacy:** citizens get full details only for their own reports; on other reports the reporter's name and internal field data (worker GPS, escalations, gear) are withheld. A worker turning off live GPS also erases their last shared position.
- **Anti-spam / fake reports** (`utils/reportGuard.js`): a citizen can file 10 reports per hour and 20 per day, with at most 5 waiting for dispatch at once (counted from filings, so withdrawing and refiling doesn't reset them). The exact same photo (SHA-256) can't be attached to two reports. An open report of the same category within 50 m is treated as a duplicate: the citizen's own is refused; someone else's returns `409 { duplicateOf, canOverride: true }` so the app can offer "add my vote instead" (resubmit with `confirmDifferent=true` for a genuinely different problem). Admins can remove a report as fake / spam (`DELETE /api/tickets/:id` with `{ spam: true }`): the citizen is warned, and 3 warnings in 30 days suspend reporting for 7 days. In production citizens must upload a photo file (photo URLs only for admins / tests).
- **Voting:** only citizens vote, one changeable severity vote per report, never on resolved reports. Free text has length limits (description 2000, feedback/reasons 1000, support 4000).
- **Robustness:** body-less requests never crash handlers; concurrent edits return `409` instead of `500`; unhandled rejections are logged; `SIGTERM`/`SIGINT` shut down gracefully.
- **Email (when SMTP is set):** password resets, login alerts (opt-out in Settings), copies of personal notifications (opt-out), support replies to guests, and new-admin invitations.

### Admin overrides (nothing gets stuck)
- Tickets awaiting citizen verification can be **closed on the citizen's behalf** (no rating recorded) or **sent back for rework** from the Audit console — e.g. when the citizen is unresponsive or deleted their account.
- Admins can **delete** spam/duplicate reports; the citizen and any active worker are notified.
- Workers can be **managed** (availability, shift, department, specialty, capacity 1–20) or **removed from the roster** (open jobs return to the queue). Away workers can't be dispatched.
- New **administrators** are added in Settings → System Overview (`/api/admins`); admins can't self-register.

## Tests

```bash
npm test
```

Runs the API test suite (`tests/*.test.js`, Node's built-in test runner — no extra packages). It needs the local MongoDB running; each test file creates and then drops its own database (`mcms_mirpur_autotest_<suite>`, or `MONGO_URI_TEST` + suffix). Your real data is never touched, and the suite refuses to run against a database whose name doesn't contain `test`. It covers auth, rate limits, the full report → repair → verify workflow, dispatch rules, privacy, incremental sync and notifications.

## API

All routes except register, login, forgot-password and reset-password need an `Authorization: Bearer <token>` header. Errors are always `{ success: false, message }`.

### Auth — `/api/auth`
| Method | Path | Access | Body |
|---|---|---|---|
| POST | `/register` | public | `{ name, email, password, cnic, phone, area, role: 'citizen'\|'worker', specialty? }`. Workers are created **pending** and cannot log in until approved |
| POST | `/login` | public | `{ email, password, role? }`. If `role` is given it must match the account |
| GET | `/me` | any | |
| POST | `/forgot-password` | public | `{ email }` |
| PUT | `/reset-password/:token` | public | `{ password }` (link valid 30 minutes) |
| PUT | `/profile` | any | `{ name, email, phone, area, cnic }` |
| PUT | `/password` | any | `{ currentPassword, newPassword }` |
| PUT | `/preferences` | any | `{ privacy: {...}, security: {...} }` |
| POST | `/avatar` | any | multipart `avatar` image → profile photo |
| DELETE | `/avatar` | any | Removes the profile photo |
| GET | `/export` | any | JSON download of the account, its tickets, notifications and support requests |
| DELETE | `/me` | any | `{ password }`. Citizens' reports are kept but anonymised; a worker's open tasks return to the queue; the last admin cannot delete themselves |
| PUT | `/shift` | worker | `{ clockedIn }`. Clocked-out workers show as **Away** and are skipped by auto-assign |

### Tickets — `/api/tickets`
| Method | Path | Access | Notes |
|---|---|---|---|
| GET | `/` | any | Query: `status` (comma list), `category`, `zone`, `search`, `sort=upvotes\|newest\|oldest`, `mine=true`, `assigned=me`. Every response has `serverTime`; send it back as `since=<serverTime>` to get only changed tickets plus `ids` (all current IDs, to detect deletions) |
| POST | `/` | citizen, admin | multipart: `title, description, category, location, lat, lng, municipalZone` + `beforePhoto` file (or `beforePhotoUrl`). Server issues `MCM-YYYY-NNNNN` |
| GET | `/:id` | any | Case-insensitive ticket ID |
| POST | `/:id/vote` | citizen | `{ level }` = minor / moderate / urgent / critical — severity vote. One vote per citizen (changeable, reporter included); the **average of all votes decides the priority**. Closed reports can't be voted on |
| PUT | `/:id/assign` | admin | `{ workerId }` or `{ workerName }`. Enforces `maxTasks` capacity and refuses Away workers |
| POST | `/:id/claim` | worker | `{ note? }` — request an open job from the live map. It stays unassigned until an admin approves |
| DELETE | `/:id/claim` | worker | Withdraw your pending request |
| PUT | `/:id/claim/:workerId/approve` | admin | Assigns the job to that worker; other requesters are notified |
| PUT | `/:id/claim/:workerId/reject` | admin | `{ reason? }` — decline; the worker is notified |
| POST | `/auto-assign` | admin | Unassigned queue tickets only (escalated jobs keep their worker; requested jobs wait for the admin), highest citizen-voted priority first; specialty match, then nearest recent GPS, then least-loaded worker |
| PUT | `/:id/start` | assigned worker, admin | → `IN PROGRESS` |
| PUT | `/:id/complete` | assigned worker, admin | multipart `afterPhoto` (or `afterPhotoUrl`); requires `IN PROGRESS` → `AWAITING VERIFICATION` |
| PUT | `/:id/resolve` | owning citizen, admin | `{ rating: 1-5, feedbackText }` → `RESOLVED` |
| PUT | `/:id/reopen` | owning citizen, admin | `{ reason }` → back to `IN PROGRESS`, after photo cleared |
| DELETE | `/:id` | owning citizen, admin | Also deletes the ticket's notifications |
| POST | `/:id/escalate` | assigned worker, admin | `{ type: 'assistance' \| 'impediment', note }` → `HELP PENDING` / `DELAYED`; worker stays assigned and resumes with `/start` |
| POST | `/:id/remind` | admin | Notifies the assigned worker and logs it in the audit trail |

### Workers — `/api/workers` (admin only)
| Method | Path | Notes |
|---|---|---|
| GET | `/` | Roster with live task counts. Query: `dept`, `status`, `search` |
| POST | `/` | `{ name, email, phone, employeeId?, dept, specialty?, shift, detail, password? }`. Returns a one-time `temporaryPassword` when no password is given |
| PUT | `/:id` | `{ status, shift, detail, dept, specialty, maxTasks }` |
| GET | `/approvals?status=pending` | Applicant queue |
| PUT | `/approvals/:id/approve` | |
| PUT | `/approvals/:id/reject` | |

### Notifications — `/api/notifications`
Scoped to the caller: role-wide notifications for their role plus those addressed to them.
| Method | Path |
|---|---|
| GET | `/` |
| PUT | `/:id/read` |
| PUT | `/ticket/:ticketId/read` |
| PUT | `/read-all` |

### Support desk — `/api/support`
| Method | Path | Access | Notes |
|---|---|---|---|
| POST | `/` | public | `{ name, email, phone, category, subject, message, ticketId }`. Signed-in users are linked automatically; admins are notified |
| GET | `/mine` | any | The caller's own requests |
| GET | `/?status=open\|resolved\|all` | admin | Inbox |
| PUT | `/:id` | admin | `{ status, reply }`. A registered requester gets the reply as an in-app notification |

### Stats — `/api/stats`
| Method | Path | Access |
|---|---|---|
| GET | `/public` | public. Citizen count, resolution rate, average response (login page) |
| GET | `/dashboard` | any. KPIs, status and category breakdowns |
| GET | `/export` | admin. JSON audit file download |

## Ticket lifecycle

```
REPORTED / HELP PENDING / DELAYED  --assign-->  ASSIGNED  --start-->  IN PROGRESS
IN PROGRESS  --complete (after photo)-->  AWAITING VERIFICATION
AWAITING VERIFICATION  --resolve (rating)-->  RESOLVED
AWAITING VERIFICATION  --reopen-->  IN PROGRESS
```

## Uploads

Images (JPG, JPEG, PNG, WEBP; max 5 MB) are stored in `uploads/` and served at `http://localhost:5000/uploads/<file>`. The folder is git-ignored.

## Structure

```
config/db.js            Mongoose connection
controllers/            auth, ticket, worker, notification, stats
middleware/             authMiddleware (JWT + RBAC), uploadMiddleware (multer), errorMiddleware
models/                 User, Ticket, Notification
routes/                 one router per resource
seeds/seedData.js       demo data (the frontend's original mock tickets)
utils/                  serializers (DB → frontend shape), notify, ErrorResponse
server.js               entry point
```
