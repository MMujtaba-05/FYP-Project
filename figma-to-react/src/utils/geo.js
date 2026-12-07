// Geography helpers for Mirpur city, Azad Jammu & Kashmir (Pakistan).
// Coordinates verified against OpenStreetMap (Chowk Shaheedan ≈ 33.1490, 73.7486).
// Keep CITY_BOUNDS in sync with the API (server/utils/geo.js).

export const MIRPUR_CENTER = [33.1486, 73.7482];

// Main city of Mirpur — the municipal service area. Pins outside it are rejected.
export const MIRPUR_BOUNDS = { minLat: 33.11, maxLat: 33.185, minLng: 73.7, maxLng: 73.795 };

// Leaflet [[south, west], [north, east]] form of the city box
export const CITY_LATLNG_BOUNDS = [
  [MIRPUR_BOUNDS.minLat, MIRPUR_BOUNDS.minLng],
  [MIRPUR_BOUNDS.maxLat, MIRPUR_BOUNDS.maxLng],
];

// Panning limit: the city plus a thin margin so pins on the edge can still be centred
const PAN_MARGIN = 0.012;
export const MIRPUR_MAX_BOUNDS = [
  [MIRPUR_BOUNDS.minLat - PAN_MARGIN, MIRPUR_BOUNDS.minLng - PAN_MARGIN],
  [MIRPUR_BOUNDS.maxLat + PAN_MARGIN, MIRPUR_BOUNDS.maxLng + PAN_MARGIN],
];

// Wider panning area for the live maps, which may zoom out past the city for context
const WIDE_MARGIN = 0.16;
export const MIRPUR_WIDE_BOUNDS = [
  [MIRPUR_BOUNDS.minLat - WIDE_MARGIN, MIRPUR_BOUNDS.minLng - WIDE_MARGIN],
  [MIRPUR_BOUNDS.maxLat + WIDE_MARGIN, MIRPUR_BOUNDS.maxLng + WIDE_MARGIN],
];

// Municipal works depot — route origin when the device location is unavailable or outside the city
export const MCM_DEPOT = { lat: 33.1365, lng: 73.7505, label: 'MCM Works Depot, Sector F-1' };

export const isInsideMirpur = (lat, lng) =>
  Number.isFinite(lat) &&
  Number.isFinite(lng) &&
  lat >= MIRPUR_BOUNDS.minLat &&
  lat <= MIRPUR_BOUNDS.maxLat &&
  lng >= MIRPUR_BOUNDS.minLng &&
  lng <= MIRPUR_BOUNDS.maxLng;

export const OUTSIDE_CITY_MESSAGE =
  'That spot is outside Mirpur city. MCM can only accept complaints inside the city limits (the highlighted area).';

export const toLatLng = (coords) => {
  const lat = parseFloat(coords?.lat);
  const lng = parseFloat(coords?.lng);
  return Number.isFinite(lat) && Number.isFinite(lng) ? [lat, lng] : MIRPUR_CENTER;
};

// Great-circle distance in metres between {lat,lng} points
export const distanceMeters = (a, b) => {
  const R = 6371000;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

export const formatDistance = (m) => (m == null ? '—' : m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);

// Municipal zone from position relative to the city centre
export const zoneForLatLng = (lat, lng) => {
  if (lat >= 33.156) return 'Zone 02 - Mirpur North';
  if (lat <= 33.138) return 'Zone 01 - Mirpur South';
  if (lng <= 73.738) return 'Zone 03 - Mirpur West';
  if (lng >= 73.758) return 'Zone 05 - Mirpur East';
  return 'Zone 04 - Mirpur Central';
};

/**
 * One-shot device position. Resolves { lat, lng, accuracy, inside } or rejects with a
 * human-readable Error ('denied' | 'unavailable' | 'timeout' in error.code).
 */
export const getDevicePosition = (options = {}) =>
  new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      const err = new Error('Location services are not available in this browser.');
      err.code = 'unavailable';
      reject(err);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        resolve({
          lat: coords.latitude,
          lng: coords.longitude,
          accuracy: Math.round(coords.accuracy || 0),
          inside: isInsideMirpur(coords.latitude, coords.longitude),
        }),
      (e) => {
        const code = e.code === 1 ? 'denied' : e.code === 3 ? 'timeout' : 'unavailable';
        const err = new Error(
          code === 'denied'
            ? 'Location permission was denied.'
            : code === 'timeout'
              ? 'Getting your location took too long.'
              : 'Your location could not be determined.'
        );
        err.code = code;
        reject(err);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000, ...options }
    );
  });

const NOMINATIM = 'https://nominatim.openstreetmap.org';
const VIEWBOX = `${MIRPUR_BOUNDS.minLng},${MIRPUR_BOUNDS.maxLat},${MIRPUR_BOUNDS.maxLng},${MIRPUR_BOUNDS.minLat}`;

const fallbackAddress = (lat, lng) => `Near ${lat.toFixed(4)}, ${lng.toFixed(4)}, Mirpur`;

// Street-level address for a point (OpenStreetMap Nominatim; falls back to coordinates)
export const reverseGeocode = async (lat, lng) => {
  try {
    const res = await fetch(`${NOMINATIM}/reverse?format=json&zoom=17&accept-language=en&lat=${lat}&lon=${lng}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const a = data.address || {};
    const area = a.suburb || a.neighbourhood || a.quarter || a.village || a.hamlet;
    const parts = [a.road, area].filter(Boolean);
    return parts.length ? `${parts.join(', ')}, Mirpur` : fallbackAddress(lat, lng);
  } catch {
    return fallbackAddress(lat, lng);
  }
};

// Address search restricted to Mirpur city; returns { lat, lng, label } or null
export const searchMirpur = async (query) => {
  const q = query.trim();
  if (!q) return null;
  try {
    const url = `${NOMINATIM}/search?format=json&limit=5&accept-language=en&countrycodes=pk&bounded=1&viewbox=${VIEWBOX}&q=${encodeURIComponent(q)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const hits = await res.json();
    const hit = hits.find((h) => isInsideMirpur(parseFloat(h.lat), parseFloat(h.lon)));
    if (!hit) return null;
    return { lat: parseFloat(hit.lat), lng: parseFloat(hit.lon), label: hit.display_name };
  } catch {
    return null;
  }
};

/**
 * Driving route between two points via the public OSRM router (OpenStreetMap road network).
 * Returns { path: [[lat,lng]...], distanceM, durationS, source: 'road' } or a straight-line
 * fallback { ..., source: 'direct' } when the router is unreachable.
 */
export const fetchRoute = async (from, to) => {
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const route = data.routes?.[0];
    if (!route) throw new Error('no route');
    return {
      path: route.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
      distanceM: route.distance,
      durationS: route.duration,
      source: 'road',
    };
  } catch {
    const d = distanceMeters(from, to);
    // ~22 km/h average city speed, with a 1.3 detour factor
    return { path: [[from.lat, from.lng], [to.lat, to.lng]], distanceM: d * 1.3, durationS: (d * 1.3) / (22000 / 3600), source: 'direct' };
  }
};

export const formatDuration = (s) => {
  if (s == null) return '—';
  const m = Math.max(1, Math.round(s / 60));
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m} min`;
};
