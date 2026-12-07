import { useEffect } from 'react';
import { MapContainer, TileLayer, LayersControl, LayerGroup, ZoomControl, Polygon, Rectangle, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import { MIRPUR_CENTER, MIRPUR_MAX_BOUNDS, MIRPUR_WIDE_BOUNDS, CITY_LATLNG_BOUNDS } from '../../utils/geo';

// Shaded "outside the city" mask: a large ring with the Mirpur city box cut out of it
const [[S, W], [N, E]] = MIRPUR_MAX_BOUNDS;
const OUTSIDE_MASK = [
  [
    [S - 2, W - 2],
    [S - 2, E + 2],
    [N + 2, E + 2],
    [N + 2, W - 2],
  ],
  [
    [CITY_LATLNG_BOUNDS[0][0], CITY_LATLNG_BOUNDS[0][1]],
    [CITY_LATLNG_BOUNDS[1][0], CITY_LATLNG_BOUNDS[0][1]],
    [CITY_LATLNG_BOUNDS[1][0], CITY_LATLNG_BOUNDS[1][1]],
    [CITY_LATLNG_BOUNDS[0][0], CITY_LATLNG_BOUNDS[1][1]],
  ],
];
const MASK_STYLE = { stroke: false, fillColor: '#0b1f44', fillOpacity: 0.32, interactive: false };
const OUTLINE_STYLE = { color: '#003178', weight: 2, dashArray: '6 6', fill: false, interactive: false };

// Keeps the view inside Mirpur city. The minimum zoom is computed from the container size so the
// map can never zoom out past the city — the map keeps its full size, only the reachable area is limited.
// `zoomOutLevels` lets a map zoom out that many steps past "city fills the view" (live maps use 2)
// so the surroundings are visible for context; pins are still only accepted inside the city.
function CityLock({ zoomOutLevels = 0 }) {
  const map = useMap();
  useEffect(() => {
    const city = L.latLngBounds(MIRPUR_MAX_BOUNDS);
    const panBounds = L.latLngBounds(zoomOutLevels ? MIRPUR_WIDE_BOUNDS : MIRPUR_MAX_BOUNDS);
    const apply = () => {
      const size = map.getSize();
      if (!size.x || !size.y) return;
      const minZoom = Math.max(10, map.getBoundsZoom(city, true) - zoomOutLevels);
      map.setMinZoom(minZoom);
      if (map.getZoom() < minZoom) map.setZoom(minZoom, { animate: false });
      map.panInsideBounds(panBounds, { animate: false });
    };
    apply();
    map.on('resize', apply);
    return () => map.off('resize', apply);
  }, [map, zoomOutLevels]);
  return null;
}

// Deepest zoom the maps allow. Each source declares its own `maxNativeZoom` — beyond it Leaflet
// enlarges the last real tiles instead of requesting missing ones (Esri imagery over Mirpur ends at
// z18; asking for z19+ returns the grey "Map data not yet available" tile).
const MAX_ZOOM = 20;
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';
const OSM_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

export const TILE_LAYERS = {
  satellite: {
    url: `${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`,
    attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics',
    maxNativeZoom: 18,
    maxZoom: MAX_ZOOM,
  },
  // Transparent overlays drawn on top of the imagery: road lines + road names, and place names
  roadsOverlay: {
    url: `${ESRI}/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}`,
    attribution: 'Roads &copy; Esri',
    maxNativeZoom: 18,
    maxZoom: MAX_ZOOM,
  },
  placesOverlay: {
    url: `${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`,
    attribution: 'Labels &copy; Esri',
    maxNativeZoom: 18,
    maxZoom: MAX_ZOOM,
  },
  // Detailed street map (OpenStreetMap): every lane, building, office/shop and road name in Mirpur.
  // Keyless; the most detailed street source for the city (Esri's street map is sparse here).
  street: {
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: OSM_ATTR,
    maxNativeZoom: 19,
    maxZoom: MAX_ZOOM,
  },
};

// Selectable base maps. 'hybrid' (satellite + street names) is the default for live maps and the location picker.
export const MAP_LAYERS = {
  hybrid: { name: 'Satellite + street names', tiles: ['satellite', 'roadsOverlay', 'placesOverlay'] },
  satellite: { name: 'Satellite (photo only)', tiles: ['satellite'] },
  street: { name: 'Detailed street map', tiles: ['street'] },
};
MAP_LAYERS.detailed = MAP_LAYERS.street; // alias
const LAYER_ORDER = ['hybrid', 'satellite', 'street'];

function BaseLayerTiles({ layer }) {
  const def = MAP_LAYERS[layer] || MAP_LAYERS.street;
  return def.tiles.map((t) => <TileLayer key={t} {...TILE_LAYERS[t]} />);
}

// lucide "map-pin" glyph, inlined for Leaflet div icons
const PIN_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="rgba(255,255,255,0.25)" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>';

// Pointer below the round head of an issue pin; its tip is the exact reported coordinate
const POINTER_H = 9;

/**
 * Teardrop issue marker: coloured round head + pointer. Anchored at the pointer tip — the same way
 * the report location picker is — so a pin on the live map sits exactly where the citizen dropped it.
 * `colorClass` / `ringClass` are Tailwind classes; the pointer colour follows the head.
 */
export const createIssueIcon = ({ colorClass, ringClass = '', active = false, pulse = '' }) => {
  const size = active ? 40 : 32;
  const height = size + POINTER_H;
  const pulseRing = pulse
    ? `<span class="absolute -inset-2 rounded-full ${pulse} pointer-events-none"></span>`
    : '';
  return L.divIcon({
    className: '',
    iconSize: [size, height],
    iconAnchor: [size / 2, height], // pointer tip = the coordinate
    popupAnchor: [0, -height],
    html:
      `<div class="relative flex flex-col items-center" style="width:${size}px;height:${height}px">` +
      `<div class="relative" style="width:${size}px;height:${size}px">${pulseRing}` +
      `<div class="relative w-full h-full rounded-full border-2 border-white shadow-lg flex items-center justify-center text-white ${colorClass} ${ringClass}">${PIN_SVG}</div></div>` +
      `<div class="${colorClass}" style="width:10px;height:${POINTER_H + 2}px;margin-top:-3px;clip-path:polygon(0 0,100% 0,50% 100%)"></div>` +
      `</div>`,
  });
};

/** Teardrop pin used for "drop a pin here" pickers. */
export const createPickerIcon = () =>
  L.divIcon({
    className: '',
    iconSize: [32, 42],
    iconAnchor: [16, 42],
    html: '<div class="flex flex-col items-center"><div class="w-8 h-8 rounded-full bg-red-600 border-2 border-white flex items-center justify-center shadow-lg"><div class="w-2.5 h-2.5 bg-white rounded-full"></div></div><div style="width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-top:8px solid #dc2626;margin-top:-1px"></div></div>',
  });

/** Pulsing blue dot for the worker's own position (or the depot when GPS is unavailable). */
export const createPositionIcon = (variant = 'gps') =>
  L.divIcon({
    className: '',
    iconSize: [22, 22],
    iconAnchor: [11, 11],
    html:
      variant === 'depot'
        ? '<div style="width:22px;height:22px" class="rounded-md bg-slate-700 border-2 border-white shadow-lg flex items-center justify-center text-white text-[10px] font-black">D</div>'
        : '<div class="relative" style="width:22px;height:22px"><span class="absolute inset-0 rounded-full bg-blue-500/40 animate-ping"></span><span class="absolute inset-[3px] rounded-full bg-blue-600 border-2 border-white shadow-lg"></span></div>',
  });

/** Fits the map to the given [lat,lng] points once they are known. */
export function FitPoints({ points, padding = 40, maxZoom = 16 }) {
  const map = useMap();
  const key = points.map((p) => p.join(',')).join('|');
  useEffect(() => {
    if (!points.length) return;
    if (points.length === 1) map.setView(points[0], Math.max(map.getZoom(), 15));
    else map.fitBounds(L.latLngBounds(points), { padding: [padding, padding], maxZoom });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map]);
  return null;
}

/** Smoothly re-centres the map whenever the position ([lat, lng]) changes. */
export function FlyTo({ position, zoom }) {
  const map = useMap();
  const [lat, lng] = position;
  useEffect(() => {
    map.flyTo([lat, lng], zoom ?? Math.max(map.getZoom(), 15), { duration: 0.5 });
  }, [lat, lng, zoom, map]);
  return null;
}

function ClickHandler({ onClick }) {
  useMapEvents({ click: (e) => onClick?.(e.latlng) });
  return null;
}

// Leaflet measures its container once; re-measure whenever the container changes size
// (modal opening, sidebar toggle, window resize) so dragging and pan limits stay correct.
function SizeFix() {
  const map = useMap();
  useEffect(() => {
    const t = setTimeout(() => map.invalidateSize(), 150);
    const container = map.getContainer();
    let frame;
    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => map.invalidateSize({ pan: false }));
          })
        : null;
    observer?.observe(container);
    return () => {
      clearTimeout(t);
      cancelAnimationFrame(frame);
      observer?.disconnect();
    };
  }, [map]);
  return null;
}

/**
 * Real map of Mirpur, AJK (OpenStreetMap + Esri satellite).
 * - `layer` ('street' | 'satellite'): controlled base layer; omit to show Leaflet's layer switcher.
 * - `onClick(latlng)`: map click handler.
 * - Panning and zooming are locked to Mirpur city; the area outside the city limits is shaded.
 */
export default function MirpurMap({
  children,
  className = 'absolute inset-0',
  center = MIRPUR_CENTER,
  zoom = 14,
  layer,
  onClick,
  zoomControlPosition = 'topright',
  interactive = true,
  zoomOutLevels = 0,
  defaultLayer = 'hybrid',
}) {
  return (
    <div className={`${className} z-0`}>
      <MapContainer
        center={center}
        zoom={zoom}
        maxZoom={MAX_ZOOM}
        minZoom={zoomOutLevels ? 10 : 12}
        maxBounds={zoomOutLevels ? MIRPUR_WIDE_BOUNDS : MIRPUR_MAX_BOUNDS}
        maxBoundsViscosity={1.0}
        dragging={interactive}
        scrollWheelZoom={interactive}
        doubleClickZoom={interactive}
        touchZoom={interactive}
        keyboard={interactive}
        inertia
        zoomControl={false}
        className="w-full h-full"
      >
        {interactive && <ZoomControl position={zoomControlPosition} />}
        {layer ? (
          <BaseLayerTiles key={layer} layer={layer} />
        ) : (
          // Layer switcher (live maps): satellite with street names is the default view
          <LayersControl position="topright">
            {LAYER_ORDER.map((id) => (
              <LayersControl.BaseLayer key={id} checked={id === defaultLayer} name={MAP_LAYERS[id].name}>
                <LayerGroup>
                  <BaseLayerTiles layer={id} />
                </LayerGroup>
              </LayersControl.BaseLayer>
            ))}
          </LayersControl>
        )}
        <Polygon positions={OUTSIDE_MASK} pathOptions={MASK_STYLE} />
        <Rectangle bounds={CITY_LATLNG_BOUNDS} pathOptions={OUTLINE_STYLE} />
        {onClick && <ClickHandler onClick={onClick} />}
        <SizeFix />
        <CityLock zoomOutLevels={zoomOutLevels} />
        {children}
      </MapContainer>
    </div>
  );
}
