// Client-side store backed by the MCMS Express API.
// Pages read synchronously from an in-memory cache (getTickets, getNotificationsForRole, ...)
// that is loaded from the server at login and refreshed by polling. Mutations call the API,
// update the cache from the server response, and broadcast events so open views re-render.
import { ROLE_KEY, getErrorMessage, resolveImageUrl, clearToken } from '../api/axios';
import * as ticketApi from '../api/ticketService';
import * as notificationApi from '../api/notificationService';
import * as authApi from '../api/authService';

// Ticket status constants
export const STATUS_REPORTED = 'REPORTED';
export const STATUS_ASSIGNED = 'ASSIGNED';
export const STATUS_IN_PROGRESS = 'IN PROGRESS';
export const STATUS_AWAITING_VERIFICATION = 'AWAITING VERIFICATION';
export const STATUS_RESOLVED = 'RESOLVED';
export const STATUS_HELP_PENDING = 'HELP PENDING';
export const STATUS_DELAYED = 'DELAYED';

// Events views listen to for live updates
export const TICKETS_UPDATED_EVENT = 'mcms-tickets-updated';
export const NOTIFICATIONS_UPDATED_EVENT = 'mcms-notifications-updated';
export const API_ERROR_EVENT = 'mcms-api-error';
export const USER_UPDATED_EVENT = 'mcms-user-updated';

// Each poll asks only for tickets changed since the last sync; every FULL_SYNC_EVERY polls it
// reloads the whole list so server-formatted labels ("JUST NOW", "TODAY, 10:45") stay current.
const POLL_INTERVAL_MS = 10000;
const FULL_SYNC_EVERY = 6; // ≈ once a minute

const state = {
  user: null,
  tickets: [],
  notifications: [],
  pollTimer: null,
  pollCount: 0,
  // serverTime of the last successful ticket sync (sent back as ?since=)
  syncedAt: null,
  // Bumped on every login/logout so responses from a previous session are discarded
  session: 0,
  // Bumped on every ticket mutation so a poll that started earlier can't overwrite fresher data
  ticketVersion: 0,
};

const emit = (name, detail) => {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(name, { detail }));
};
const broadcastTicketsUpdated = () => emit(TICKETS_UPDATED_EVENT);
const broadcastNotificationsUpdated = () => emit(NOTIFICATIONS_UPDATED_EVENT);

// Surfaces an API failure to the global toast and returns null
const reportError = (error, fallback) => {
  const message = getErrorMessage(error, fallback);
  emit(API_ERROR_EVENT, { message });
  console.error('[MCMS API]', message, error);
  return null;
};

const normalizeTicket = (t) => ({
  ...t,
  beforePhoto: resolveImageUrl(t.beforePhoto),
  afterPhoto: resolveImageUrl(t.afterPhoto),
});

const normalizeNotification = (n) => ({ ...n, afterPhoto: resolveImageUrl(n.afterPhoto) });

const upsertTicket = (ticket) => {
  if (!ticket) return null;
  const t = normalizeTicket(ticket);
  state.ticketVersion += 1;
  const idx = state.tickets.findIndex((x) => x.id === t.id);
  if (idx >= 0) state.tickets = state.tickets.map((x, i) => (i === idx ? t : x));
  else state.tickets = [t, ...state.tickets];
  broadcastTicketsUpdated();
  return t;
};

// ---------------------------------------------------------------------------
// Session & sync
// ---------------------------------------------------------------------------

export const getCurrentUser = () => state.user;

export const setCurrentUser = (user) => {
  state.user = user;
  if (user?.role) localStorage.setItem(ROLE_KEY, user.role);
  emit(USER_UPDATED_EVENT);
};

const byNewest = (a, b) => new Date(b.createdAt) - new Date(a.createdAt);

// Applies an incremental response: replace/add changed tickets, drop ones deleted on the server.
// Returns true when the cache actually changed.
const applyDelta = ({ tickets, ids }) => {
  const alive = new Set(ids);
  const changed = new Map(tickets.map((t) => [t.id, normalizeTicket(t)]));
  const before = state.tickets;
  const kept = before.filter((t) => alive.has(t.id)).map((t) => changed.get(t.id) || t);
  const added = [...changed.values()].filter((t) => !before.some((x) => x.id === t.id));
  if (!changed.size && kept.length === before.length) return false;
  state.tickets = [...kept, ...added].sort(byNewest);
  return true;
};

export const refreshTickets = async () => {
  const session = state.session;
  try {
    const { tickets, serverTime } = await ticketApi.syncTickets();
    if (session !== state.session) return state.tickets; // logged out meanwhile
    state.tickets = tickets.map(normalizeTicket);
    state.syncedAt = serverTime;
    broadcastTicketsUpdated();
  } catch (e) {
    if (e?.response?.status !== 401) reportError(e, 'Could not load tickets');
  }
  return state.tickets;
};

export const refreshNotifications = async () => {
  const session = state.session;
  try {
    const { notifications } = await notificationApi.getNotifications();
    if (session !== state.session) return state.notifications;
    state.notifications = notifications.map(normalizeNotification);
    broadcastNotificationsUpdated();
  } catch (e) {
    if (e?.response?.status !== 401) console.warn('[MCMS API] notifications refresh failed', e);
  }
  return state.notifications;
};

const silentRefresh = async () => {
  if (typeof document !== 'undefined' && document.hidden) return;
  const session = state.session;
  const version = state.ticketVersion;
  state.pollCount += 1;
  const full = !state.syncedAt || state.pollCount % FULL_SYNC_EVERY === 0;
  try {
    const [sync, notif] = await Promise.all([
      ticketApi.syncTickets(full ? null : state.syncedAt),
      notificationApi.getNotifications(),
    ]);
    if (session !== state.session) return; // a response from before logout / account switch
    // Skip the tickets if a mutation landed while this poll was in flight; syncedAt is not
    // advanced, so the next poll fetches those changes again
    if (version === state.ticketVersion) {
      let changed = true;
      if (sync.delta) changed = applyDelta(sync);
      else state.tickets = sync.tickets.map(normalizeTicket);
      state.syncedAt = sync.serverTime;
      if (changed) broadcastTicketsUpdated();
    }
    const nextNotifications = notif.notifications.map(normalizeNotification);
    if (JSON.stringify(nextNotifications) !== JSON.stringify(state.notifications)) {
      state.notifications = nextNotifications;
      broadcastNotificationsUpdated();
    }
  } catch {
    /* transient polling errors are ignored; next tick retries */
  }
};

// Called by AuthContext after login / session restore
export const startSession = async (user) => {
  state.session += 1;
  setCurrentUser(user);
  await Promise.all([refreshTickets(), refreshNotifications()]);
  clearInterval(state.pollTimer);
  state.pollTimer = setInterval(silentRefresh, POLL_INTERVAL_MS);
};

// Called by AuthContext on logout
export const endSession = () => {
  state.session += 1;
  state.syncedAt = null;
  state.pollCount = 0;
  clearInterval(state.pollTimer);
  state.pollTimer = null;
  state.user = null;
  state.tickets = [];
  state.notifications = [];
  clearToken();
  broadcastTicketsUpdated();
  broadcastNotificationsUpdated();
};

export const getActiveRole = () => state.user?.role || localStorage.getItem(ROLE_KEY) || 'citizen';

// Ownership helpers (replace the old hardcoded demo persona names)
export const isMyReport = (ticket) => Boolean(state.user && ticket?.citizenId === String(state.user._id));
export const isAssignedToMe = (ticket) => Boolean(state.user && ticket?.assignedWorkerId === String(state.user._id));

// ---------------------------------------------------------------------------
// Tickets (reads)
// ---------------------------------------------------------------------------

export const getTickets = () => state.tickets;

export const getTicketById = (ticketId) => {
  const id = ticketId?.trim().toUpperCase();
  return state.tickets.find((t) => t.id.toUpperCase() === id) || null;
};

// Fetches a ticket from the server (for tracking IDs not yet in the cache)
export const fetchTicketById = async (ticketId) => {
  try {
    return upsertTicket(await ticketApi.getTicketById(ticketId.trim()));
  } catch (e) {
    if (e?.response?.status === 404) return null;
    return reportError(e, 'Could not load ticket');
  }
};

export const isAwaitingCitizenVerification = (status) => status === STATUS_AWAITING_VERIFICATION;

// Flat shape used by TrackReport
export const mapTicketForTracking = (t) => ({
  trackingId: t.id,
  title: t.title,
  reportedDate: t.reportedDate || 'Unknown',
  description: t.description || '',
  location: t.location || '',
  status: t.status,
  category: t.category,
  beforePhoto: t.beforePhoto || null,
  afterPhoto: t.afterPhoto || null,
  assignedWorker: t.assignedWorker || 'Unassigned',
  rating: t.rating || 0,
  feedbackText: t.feedbackText || '',
  updates: t.updates || [],
  upvotes: t.upvotes || 0,
  citizenId: t.citizenId,
});

// KPI statistics from the live ticket cache
export const getStats = () => {
  const tickets = state.tickets;
  const resolved = tickets.filter((t) => t.status === STATUS_RESOLVED);
  const rated = resolved.filter((t) => t.rating > 0);
  const avgRating = rated.length ? (rated.reduce((s, t) => s + t.rating, 0) / rated.length).toFixed(1) : '0.0';
  return { activeCount: tickets.length - resolved.length, resolvedCount: resolved.length, avgRating };
};

// ---------------------------------------------------------------------------
// Tickets (mutations) — each returns the updated ticket, or null on failure
// ---------------------------------------------------------------------------

const afterMutation = (ticket) => {
  const t = upsertTicket(ticket);
  refreshNotifications();
  return t;
};

/**
 * Files a new citizen report.
 * @param {object} data { title, description, category, location, coordinates:{lat,lng}, municipalZone,
 *                        photoFile?: File, beforePhoto?: string (http URL), confirmDifferent?: boolean }
 * @returns the new ticket; { duplicate, canOverride } when the server found a likely duplicate
 *          nearby (no toast — the page offers "vote instead"); null on any other failure.
 */
export const addTicket = async (data) => {
  const form = new FormData();
  ['title', 'description', 'category', 'location', 'municipalZone', 'severity', 'confirmDifferent'].forEach((k) => {
    if (data[k] !== undefined && data[k] !== null) form.append(k, data[k]);
  });
  if (data.coordinates) {
    form.append('lat', data.coordinates.lat);
    form.append('lng', data.coordinates.lng);
  }
  if (data.photoFile) form.append('beforePhoto', data.photoFile);
  else if (data.beforePhoto && /^https?:\/\//.test(data.beforePhoto)) form.append('beforePhotoUrl', data.beforePhoto);

  try {
    return afterMutation(await ticketApi.createTicket(form));
  } catch (e) {
    const body = e?.response?.data;
    if (e?.response?.status === 409 && body?.duplicateOf) {
      return { duplicate: body.duplicateOf, canOverride: Boolean(body.canOverride), message: body.message };
    }
    return reportError(e, 'Could not submit the report');
  }
};

/**
 * Admin assigns a ticket to a worker ({ _id } object, id string, or name).
 * Workers don't assign themselves — they use requestClaim and an admin approves.
 */
export const assignTicket = async (ticketId, worker) => {
  let body;
  if (worker && typeof worker === 'object') body = { workerId: worker._id || worker.id };
  else if (/^[a-f0-9]{24}$/i.test(String(worker))) body = { workerId: worker };
  else body = { workerName: worker };
  try {
    return afterMutation(await ticketApi.assignTicket(ticketId, body));
  } catch (e) {
    return reportError(e, 'Could not assign the ticket');
  }
};

export const autoAssignTickets = async () => {
  try {
    const result = await ticketApi.autoAssignTickets();
    result.tickets.forEach(upsertTicket);
    refreshNotifications();
    return result;
  } catch (e) {
    return reportError(e, 'Auto-assign failed');
  }
};

/** @param gps optional { lat, lng, accuracy } device fix for the on-site check-in */
export const startTicket = async (ticketId, gps) => {
  try {
    return afterMutation(await ticketApi.startTicket(ticketId, gps || {}));
  } catch (e) {
    return reportError(e, 'Could not start the work session');
  }
};

/** Saves the required-gear checklist: items = [{ key, checked }] */
export const updateGear = async (ticketId, items) => {
  try {
    return upsertTicket(await ticketApi.updateGear(ticketId, items));
  } catch (e) {
    return reportError(e, 'Could not save the gear checklist');
  }
};

/** Admin reply to a worker's help request / impediment */
export const respondEscalation = async (ticketId, escalationId, response) => {
  try {
    return afterMutation(await ticketApi.respondEscalation(ticketId, escalationId, response));
  } catch (e) {
    return reportError(e, 'Could not send the response');
  }
};

/**
 * @param photo File (camera/gallery upload) or http URL string
 * @param proof optional { gps: {lat,lng,accuracy}, photoTakenAt: ms timestamp }
 */
export const completeTicket = async (ticketId, photo, proof = {}) => {
  if (!photo) return null;
  const form = new FormData();
  if (typeof photo === 'string') form.append('afterPhotoUrl', photo);
  else form.append('afterPhoto', photo);
  if (proof.gps) {
    form.append('lat', proof.gps.lat);
    form.append('lng', proof.gps.lng);
    if (proof.gps.accuracy != null) form.append('accuracy', proof.gps.accuracy);
  }
  if (proof.photoTakenAt) form.append('photoTakenAt', proof.photoTakenAt);
  try {
    return afterMutation(await ticketApi.completeTicket(ticketId, form));
  } catch (e) {
    return reportError(e, 'Could not submit the completion photo');
  }
};

export const resolveTicket = async (ticketId, rating, feedback) => {
  try {
    return afterMutation(await ticketApi.resolveTicket(ticketId, rating, feedback));
  } catch (e) {
    return reportError(e, 'Could not confirm the resolution');
  }
};

export const reopenTicket = async (ticketId, reason) => {
  try {
    return afterMutation(await ticketApi.reopenTicket(ticketId, reason));
  } catch (e) {
    return reportError(e, 'Could not reopen the ticket');
  }
};

/**
 * Worker flags the job.
 * assistance: { type, category, resource, quantity, urgency, reason } -> HELP PENDING
 * impediment: { type, category, expectedDelayHours, urgency, reason } -> DELAYED
 */
export const escalateTicket = async (ticketId, payload) => {
  try {
    return afterMutation(await ticketApi.escalateTicket(ticketId, payload));
  } catch (e) {
    return reportError(e, 'Could not send the escalation');
  }
};

/** Admin nudges the assigned worker. */
export const remindWorker = async (ticketId) => {
  try {
    return afterMutation(await ticketApi.remindWorker(ticketId));
  } catch (e) {
    return reportError(e, 'Could not send the reminder');
  }
};

/** Citizen severity vote (decides the report's priority). Returns the API result or null. */
export const voteTicket = async (ticketId, level) => {
  try {
    const res = await ticketApi.voteTicket(ticketId, level);
    upsertTicket(res.ticket);
    return res;
  } catch (e) {
    return reportError(e, 'Could not record your vote');
  }
};

/** Worker asks to take a job from the live map; an admin approves or declines. */
export const requestClaim = async (ticketId, note) => {
  try {
    return afterMutation(await ticketApi.requestClaim(ticketId, note));
  } catch (e) {
    return reportError(e, 'Could not send the job request');
  }
};

export const withdrawClaim = async (ticketId) => {
  try {
    return afterMutation(await ticketApi.withdrawClaim(ticketId));
  } catch (e) {
    return reportError(e, 'Could not withdraw the request');
  }
};

/** Admin: approve a worker's job request (assigns the job to them) */
export const approveClaim = async (ticketId, workerId) => {
  try {
    return afterMutation(await ticketApi.approveClaim(ticketId, workerId));
  } catch (e) {
    return reportError(e, 'Could not approve the request');
  }
};

export const rejectClaim = async (ticketId, workerId, reason) => {
  try {
    return afterMutation(await ticketApi.rejectClaim(ticketId, workerId, reason));
  } catch (e) {
    return reportError(e, 'Could not decline the request');
  }
};

/** @param opts { spam: true } (admin) — removed as fake / spam; the reporter gets a strike. Returns the API result or false. */
export const deleteTicket = async (ticketId, opts = {}) => {
  try {
    const result = await ticketApi.deleteTicket(ticketId, opts.spam ? { spam: true } : {});
    state.ticketVersion += 1;
    state.tickets = state.tickets.filter((t) => t.id.toUpperCase() !== String(ticketId).toUpperCase());
    broadcastTicketsUpdated();
    return result || true;
  } catch (e) {
    reportError(e, 'Could not delete the report');
    return false;
  }
};

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

// The server already scopes notifications to the logged-in user's role
export const getNotificationsForRole = () => state.notifications;
export const getCitizenNotifications = () => state.notifications;
export const getUnreadNotificationCount = () => state.notifications.filter((n) => !n.read).length;

export const markNotificationRead = (notificationId) => {
  state.notifications = state.notifications.map((n) => (n.id === notificationId ? { ...n, read: true } : n));
  broadcastNotificationsUpdated();
  notificationApi.markNotificationRead(notificationId).catch((e) => console.warn('[MCMS API] mark read failed', e));
};

export const markNotificationsReadForTicket = (ticketId) => {
  const id = ticketId?.toUpperCase();
  state.notifications = state.notifications.map((n) => (n.ticketId?.toUpperCase() === id ? { ...n, read: true } : n));
  broadcastNotificationsUpdated();
  notificationApi.markTicketNotificationsRead(id).catch((e) => console.warn('[MCMS API] mark read failed', e));
};

export const markAllNotificationsRead = () => {
  state.notifications = state.notifications.map((n) => ({ ...n, read: true }));
  broadcastNotificationsUpdated();
  notificationApi.markAllNotificationsRead().catch((e) => console.warn('[MCMS API] mark all read failed', e));
};

// ---------------------------------------------------------------------------
// Preferences (stored on the user document)
// ---------------------------------------------------------------------------

const defaultPrivacyPrefs = { shareLocation: true, emailUpdates: true };
const defaultSecurityPrefs = { loginAlerts: true, sessionTimeout: '30' };

export const getPrivacyPrefs = () => ({ ...defaultPrivacyPrefs, ...state.user?.preferences?.privacy });
export const getSecurityPrefs = () => ({ ...defaultSecurityPrefs, ...state.user?.preferences?.security });

const savePreferences = async (patch) => {
  if (!state.user) return null;
  const previous = state.user.preferences;
  // Optimistic update so toggles feel instant
  state.user = {
    ...state.user,
    preferences: {
      privacy: { ...getPrivacyPrefs(), ...patch.privacy },
      security: { ...getSecurityPrefs(), ...patch.security },
    },
  };
  emit(USER_UPDATED_EVENT);
  try {
    const preferences = await authApi.updatePreferences(patch);
    if (!state.user) return null; // logged out while saving
    state.user = { ...state.user, preferences };
    emit(USER_UPDATED_EVENT);
    return preferences;
  } catch (e) {
    // Roll back so the UI doesn't show a setting the server never stored
    if (state.user) {
      state.user = { ...state.user, preferences: previous };
      emit(USER_UPDATED_EVENT);
    }
    return reportError(e, 'Could not save preferences');
  }
};

export const savePrivacyPrefs = (_role, prefs) => savePreferences({ privacy: prefs });
export const saveSecurityPrefs = (_role, prefs) => savePreferences({ security: prefs });
