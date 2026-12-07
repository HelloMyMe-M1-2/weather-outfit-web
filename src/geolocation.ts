import { useCallback, useEffect, useRef, useState } from 'react';

export interface LocalArea {
  latitude: number;
  longitude: number;
}

export type LocationStatus = 'idle' | 'finding' | 'ready' | 'denied' | 'unavailable';

export function localArea(latitude: number, longitude: number): LocalArea {
  return { latitude: Math.round(latitude * 100) / 100, longitude: Math.round(longitude * 100) / 100 };
}

export function useCurrentLocation(enabled: boolean) {
  const [area, setArea] = useState<LocalArea | null>(null);
  const [status, setStatus] = useState<LocationStatus>('idle');
  const requesting = useRef(false);

  const request = useCallback((clearPrevious = false) => {
    if (requesting.current) return;
    if (clearPrevious) setArea(null);
    if (!navigator.geolocation) {
      setStatus('unavailable');
      return;
    }
    requesting.current = true;
    setStatus('finding');
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      requesting.current = false;
      const next = localArea(coords.latitude, coords.longitude);
      setArea((current) => current?.latitude === next.latitude && current.longitude === next.longitude ? current : next);
      setStatus('ready');
    }, (error) => {
      requesting.current = false;
      setArea(null);
      setStatus(error.code === 1 ? 'denied' : 'unavailable');
    }, { enableHighAccuracy: false, maximumAge: 300_000, timeout: 6500 });
  }, []);

  useEffect(() => {
    if (!enabled || !navigator.permissions) return;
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
