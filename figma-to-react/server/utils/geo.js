// Service-area geography for Mirpur city, Azad Jammu & Kashmir.
// Keep CITY_BOUNDS in sync with the frontend (src/utils/geo.js).

// Main city of Mirpur — complaints can only be pinned inside this box
const CITY_BOUNDS = { minLat: 33.11, maxLat: 33.185, minLng: 73.7, maxLng: 73.795 };

// Municipal depot (Mirpur Development Authority works yard, Sector F-1) — fallback route origin
const DEPOT = { lat: 33.1365, lng: 73.7505, label: 'MCM Works Depot, Sector F-1' };

const isInsideCity = (lat, lng) =>
  Number.isFinite(lat) &&
  Number.isFinite(lng) &&
  lat >= CITY_BOUNDS.minLat &&
  lat <= CITY_BOUNDS.maxLat &&
  lng >= CITY_BOUNDS.minLng &&
  lng <= CITY_BOUNDS.maxLng;

// Great-circle distance in metres
const distanceMeters = (a, b) => {
  const R = 6371000;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

// Same zoning rule as the frontend
const zoneForLatLng = (lat, lng) => {
  if (lat >= 33.156) return 'Zone 02 - Mirpur North';
  if (lat <= 33.138) return 'Zone 01 - Mirpur South';
  if (lng <= 73.738) return 'Zone 03 - Mirpur West';
  if (lng >= 73.758) return 'Zone 05 - Mirpur East';
  return 'Zone 04 - Mirpur Central';
};

// Parses a {lat,lng} pair from strings/numbers; returns null when invalid
const parsePoint = (lat, lng) => {
  const p = { lat: parseFloat(lat), lng: parseFloat(lng) };
  return Number.isFinite(p.lat) && Number.isFinite(p.lng) ? p : null;
};

module.exports = { CITY_BOUNDS, DEPOT, isInsideCity, distanceMeters, zoneForLatLng, parsePoint };
