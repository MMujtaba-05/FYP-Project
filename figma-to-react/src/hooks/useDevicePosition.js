import { useCallback, useEffect, useState } from 'react';
import { getDevicePosition, MCM_DEPOT } from '../utils/geo';
import { shareLocation } from '../api/authService';

// Last fix shared across screens so the browser is not asked again on every page
let lastFix = null;

/**
 * Device position for field screens.
 * - status: 'locating' | 'gps' (inside Mirpur) | 'outside' (device outside the city) | 'unavailable'
 * - origin: the point routes start from — the device when it is inside Mirpur, otherwise the MCM depot
 * - share: when true, a usable fix is sent to the API (stored only if "Share live GPS" is on in Settings)
 */
export default function useDevicePosition({ share = false } = {}) {
  const [state, setState] = useState(() =>
    lastFix ? { status: lastFix.inside ? 'gps' : 'outside', position: lastFix, error: '' } : { status: 'locating', position: null, error: '' }
  );

  const locate = useCallback(async () => {
    setState((s) => ({ ...s, status: s.position ? s.status : 'locating' }));
    try {
      const fix = await getDevicePosition();
      lastFix = fix;
      setState({ status: fix.inside ? 'gps' : 'outside', position: fix, error: '' });
      if (share) shareLocation({ lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy }).catch(() => {});
      return fix;
    } catch (e) {
      setState({ status: 'unavailable', position: null, error: e.message });
      return null;
    }
  }, [share]);

  useEffect(() => {
    locate();
  }, [locate]);

  const origin =
    state.status === 'gps' && state.position
      ? { lat: state.position.lat, lng: state.position.lng, label: 'Your current location', kind: 'gps' }
      : { ...MCM_DEPOT, kind: 'depot' };

  return { ...state, origin, refresh: locate };
}
