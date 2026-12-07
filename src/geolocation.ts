import { useCallback, useEffect, useRef, useState } from 'react';

export interface LocalArea {
  latitude: number;
  longitude: number;
}

export type LocationStatus = 'idle' | 'finding' | 'ready' | 'denied' | 'blocked' | 'unsupported' | 'unavailable' | 'timeout';
type LocationFailure = Extract<LocationStatus, 'denied' | 'blocked' | 'unavailable' | 'timeout'>;

export function localArea(latitude: number, longitude: number): LocalArea {
  return { latitude: Math.round(latitude * 100) / 100, longitude: Math.round(longitude * 100) / 100 };
}

type PositionResult = { area: LocalArea } | { failure: LocationFailure };

export async function findPosition(geolocation: Pick<Geolocation, 'getCurrentPosition'>, retry: boolean): Promise<PositionResult> {
  function attempt(enableHighAccuracy: boolean, timeout: number): Promise<PositionResult> {
    return new Promise((resolve) => {
      try {
        geolocation.getCurrentPosition(({ coords }) => {
          const { latitude, longitude } = coords;
          if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) resolve({ failure: 'unavailable' });
          else resolve({ area: localArea(latitude, longitude) });
        }, (error) => {
          resolve({ failure: error.code === 1 ? 'denied' : error.code === 3 ? 'timeout' : 'unavailable' });
        }, { enableHighAccuracy, maximumAge: enableHighAccuracy ? 0 : 300_000, timeout });
      } catch (error) {
        resolve({ failure: error instanceof DOMException && error.name === 'SecurityError' ? 'blocked' : 'unavailable' });
      }
    });
  }

  const first = await attempt(false, 6500);
  return retry && 'failure' in first && (first.failure === 'timeout' || first.failure === 'unavailable')
    ? attempt(true, 12_000)
    : first;
}

function locationPolicyBlocked(): boolean {
  type Policy = { allowsFeature: (name: string) => boolean };
  const page = document as Document & { permissionsPolicy?: Policy; featurePolicy?: Policy };
  return !window.isSecureContext || (page.permissionsPolicy ?? page.featurePolicy)?.allowsFeature?.('geolocation') === false;
}

export function useCurrentLocation(enabled: boolean) {
  const [area, setArea] = useState<LocalArea | null>(null);
  const [status, setStatus] = useState<LocationStatus>('idle');
  const requesting = useRef(false);

  const request = useCallback((fromButton = false) => {
    if (requesting.current) return;
    if (locationPolicyBlocked()) {
      setArea(null);
      setStatus('blocked');
      return;
    }
    if (!navigator.geolocation) {
      setArea(null);
      setStatus('unsupported');
      return;
    }
    requesting.current = true;
    setStatus('finding');
    void findPosition(navigator.geolocation, fromButton).then((result) => {
      requesting.current = false;
      if ('failure' in result) {
        setArea(null);
        setStatus(result.failure);
        return;
      }
      const next = result.area;
      setArea((current) => current?.latitude === next.latitude && current.longitude === next.longitude ? current : next);
      setStatus('ready');
    });
  }, []);

  useEffect(() => {
    if (!enabled || !navigator.permissions) return;
    if (locationPolicyBlocked()) {
      setArea(null);
      setStatus('blocked');
      return;
    }
    let active = true;
    let permission: PermissionStatus | undefined;
    function sync() {
      if (!active || !permission) return;
      if (permission.state === 'granted') request();
      else if (requesting.current) return;
      else if (permission.state === 'denied') {
        setArea(null);
        setStatus('denied');
      } else {
        setArea(null);
        setStatus('idle');
      }
    }
    const onVisible = () => { if (document.visibilityState === 'visible' && permission?.state === 'granted') request(); };
    navigator.permissions.query({ name: 'geolocation' }).then((result) => {
      if (!active) return;
      permission = result;
      permission.addEventListener('change', sync);
      sync();
    }).catch(() => {});
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      permission?.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, request]);

  return { area, status, request };
}
