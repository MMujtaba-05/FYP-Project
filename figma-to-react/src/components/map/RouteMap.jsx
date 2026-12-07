import { useEffect, useMemo, useState } from 'react';
import { Marker, Polyline, Popup } from 'react-leaflet';
import MirpurMap, { FitPoints, createPickerIcon, createPositionIcon } from './MirpurMap';
import { fetchRoute } from '../../utils/geo';

/**
 * Driving route from `origin` ({ lat, lng, kind: 'gps' | 'depot', label }) to `target` ({ lat, lng, label }).
 * Calls onRoute({ distanceM, durationS, source }) once the route is known.
 */
export default function RouteMap({ origin, target, className = 'absolute inset-0', onRoute, interactive = true }) {
  const [route, setRoute] = useState(null);
  const targetIcon = useMemo(() => createPickerIcon(), []);
  const originIcon = useMemo(() => createPositionIcon(origin?.kind === 'gps' ? 'gps' : 'depot'), [origin?.kind]);

  const oKey = origin ? `${origin.lat.toFixed(5)},${origin.lng.toFixed(5)}` : '';
  const tKey = target ? `${target.lat.toFixed(5)},${target.lng.toFixed(5)}` : '';

  useEffect(() => {
    if (!origin || !target) return undefined;
    let cancelled = false;
    setRoute(null);
    fetchRoute(origin, target).then((r) => {
      if (cancelled) return;
      setRoute(r);
      onRoute?.(r);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-route only when the endpoints move
  }, [oKey, tKey]);

  if (!target) return null;
  const points = origin ? [[origin.lat, origin.lng], [target.lat, target.lng]] : [[target.lat, target.lng]];

  return (
    <MirpurMap className={className} layer="street" center={[target.lat, target.lng]} zoom={14} zoomControlPosition="bottomright" interactive={interactive}>
      <FitPoints points={route?.path?.length ? [route.path[0], route.path[route.path.length - 1], ...points] : points} padding={36} />
      {route && (
        <Polyline
          positions={route.path}
          pathOptions={{ color: '#003178', weight: 5, opacity: 0.85, dashArray: route.source === 'direct' ? '8 8' : undefined }}
        />
      )}
      {origin && (
        <Marker position={[origin.lat, origin.lng]} icon={originIcon}>
          <Popup>{origin.label}</Popup>
        </Marker>
      )}
      <Marker position={[target.lat, target.lng]} icon={targetIcon}>
        <Popup>{target.label || 'Incident location'}</Popup>
      </Marker>
    </MirpurMap>
  );
}
