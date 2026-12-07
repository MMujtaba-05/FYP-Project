# MCM Mirpur — Municipal Complaint Management System

React + Vite frontend for **Mirpur Municipal Corporation (MCM)**, backed by the Express + MongoDB API in [`server/`](server/README.md). Citizens report civic issues, admins assign workers, field staff complete jobs with photo proof, and citizens verify resolution in-app.

## Quick start

Start the backend first (MongoDB must be running):

```bash
cd figma-to-react/server
npm install
npm run seed      # demo data
npm run dev       # API on http://localhost:5000
```

Then the frontend, in a second terminal:

```bash
cd figma-to-react
npm install
npm run dev       # http://localhost:5173
```

On **Login**, picking a role pre-fills that role's demo account:

| Role    | Email                      | Password   | Home route |
|---------|----------------------------|------------|------------|
| Citizen | arsalan.khan@example.com   | citizen123 | `/citizen` |
| Worker  | ahmed.raza@mcmirpur.gov.pk | worker123  | `/worker`  |
| Admin   | admin@mcmirpur.gov.pk      | admin123   | `/admin`   |

Configuration lives in `.env` (`VITE_API_URL`, `VITE_IMAGE_BASE_URL`); see `.env.example`.

## End-to-end workflow

1. **Citizen** — Register (or apply as a field worker), file a report with a photo (`/citizen/report`), track by ID (`/citizen/track`), upvote on the map.
2. **Admin** — Review queue (`/admin/assignments`), assign workers manually or via auto-assign, audit on the live map.
3. **Worker** — Claim jobs on the map or open **Task List**, start work in **Action View**, upload after photo for citizen verification.
4. **Citizen** — Notification in **Settings → Notifications** (bell icon); approve or reject with rating inline or on Track Report.
5. **Settings** — Profile, security prefs, role-specific notifications, and privacy toggles (all roles).

## Scripts

| Command        | Description              |
|----------------|--------------------------|
| `npm run dev`  | Development server       |
| `npm run build`| Production build → `dist`|
| `npm run lint` | ESLint                   |
| `npm run preview` | Preview production build |

## Project structure

```
src/
  api/          axios client (JWT interceptor) + auth/ticket/worker/notification/stats services
  context/      AuthContext (login, register, logout, session restore)
  hooks/        useTickets (live ticket list)
  components/   layout, map, auth (RoleRoute), common (ApiErrorToast)
  pages/        Auth, Citizen, Worker, Admin, Settings
  utils/        ticketState.js (API-backed cache store), liveMapHelpers.js
```

## How data flows

- `utils/ticketState.js` keeps an in-memory cache of tickets and notifications, loaded from the API at login and refreshed every 5 seconds. Pages read it synchronously and re-render on the `mcms-tickets-updated` / `mcms-notifications-updated` events.
- Mutations (assign, start, complete, resolve, ...) call the API and update the cache from the server response. Failures show a toast (`ApiErrorToast`).
- The JWT is stored in `localStorage` (`mcms_token`). An expired token sends the user back to `/login`.
- Photos are uploaded as `multipart/form-data` and served by the API from `/uploads`.
- Reset demo data with `npm run seed` in `server/`.

## Pages added for a fully working UI

| Route | What it does |
|---|---|
| `/support` | Support Center: FAQ and a help-desk form (works signed in or out); signed-in users see their past requests and replies |
| `/contact` | Contact City Hall: office details, hours, map and a message form. **Set the real phone and email in `src/config/contact.js`** (empty values are hidden) |
| `/privacy`, `/terms` | Privacy Policy and Terms of Use. Have them reviewed by the municipality's legal office before launch |
| `/admin/support` | Support Inbox for administrators: read, reply, resolve or reopen requests |

Other behaviour worth knowing:
- **Keep me signed in** (login): checked = stays signed in after closing the browser; unchecked = signed out when the browser closes.
- **Session timeout** (Settings → Security): signs the user out after 15 / 30 / 60 minutes without activity.
- **Header search**: citizens can type a ticket ID to open it directly, or any text to search reports; workers search their task list.
- **Worker shift clock** is stored on the server; clocked-out workers appear as *Away* to dispatch.

## Maps

- All three map views (`/citizen/map`, `/worker/map`, `/admin/map`) and the report location picker use a real map of **Mirpur, Azad Jammu & Kashmir** (centre ≈ 33.1486° N, 73.7482° E), built with Leaflet + react-leaflet.
- Base layers: OpenStreetMap streets and Esri World Imagery satellite (switcher at top right). Panning is limited to the Mirpur area.
- The report picker supports clicking or dragging the pin, address search, and "use my location" (browser GPS, accepted only inside Mirpur). Addresses come from OpenStreetMap Nominatim; if it is unreachable the coordinates are used instead.
- Municipal zones are derived from the pin position (`src/utils/geo.js`, mirrored in `server/seeds/mirpurLocations.js`).
- Tiles and geocoding need an internet connection. Before a production launch, review the [OSM tile](https://operations.osmfoundation.org/policies/tiles/) and [Nominatim](https://operations.osmfoundation.org/policies/nominatim/) usage policies or switch to a commercial tile/geocoding provider.
- `server/` is a separate Node project with its own `package.json`; it is excluded from this app's ESLint config.
