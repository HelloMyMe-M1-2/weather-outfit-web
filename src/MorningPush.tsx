import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { loadStored, storeLocal } from './preferences.ts';
import type { Preferences } from './preferences.ts';
import { defaultNotificationTime, notificationTimes } from './push.ts';
import type { PushProfile, PushSettings } from './push.ts';
import { fetchForecast, locations } from './weather.ts';
import type { LocationId } from './weather.ts';

const tokenKey = 'hmm:push-token:v1';
const settingKey = 'hmm:push-settings:v1';

class PushError extends Error {
  constructor(readonly status: number) { super('Push request failed'); }
}

async function api<T>(path: string, method = 'GET', token?: string, data?: unknown): Promise<T> {
  const headers = new Headers();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (data) headers.set('Content-Type', 'application/json');
  const response = await fetch(`/api/push/${path}`, {
    method, headers, body: data ? JSON.stringify(data) : undefined, signal: AbortSignal.timeout(22_000),
  });
  if (!response.ok) throw new PushError(response.status);
  if (!response.headers.get('Content-Type')?.startsWith('application/json')) throw new PushError(503);
  return response.json() as Promise<T>;
}

function randomToken() {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function decodeKey(key: string) {
  return Uint8Array.from(atob(key.replaceAll('-', '+').replaceAll('_', '/')), (character) => character.charCodeAt(0));
}

function support() {
  const standalone = matchMedia('(display-mode: standalone)').matches
    || ('standalone' in navigator && navigator.standalone === true);
  const mobileApple = /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (mobileApple && !standalone) return 'home-screen';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  return 'ready';
}

async function pushManager() {
  // Register eagerly from the enable action if the page load has not finished.
  await navigator.serviceWorker.register('/sw.js');
  const timeout = AbortSignal.timeout(8_000);
  const registration = await new Promise<ServiceWorkerRegistration>((resolve, reject) => {
    const onTimeout = () => reject(timeout.reason);
    timeout.addEventListener('abort', onTimeout, { once: true });
    void navigator.serviceWorker.ready.then((ready) => {
      timeout.removeEventListener('abort', onTimeout);
      resolve(ready);
    }, reject);
  });
  return registration.pushManager;
}

function profileOf(value: Preferences): PushProfile {
  const { departure, returnTime, outingBlocks, warmth, feedback, todaySchedule } = value;
  return {
    daily: { departure, returnTime, outingBlocks }, warmth,
    feedback: feedback && { day: feedback.day, before: feedback.before, after: feedback.after },
    today: todaySchedule,
  };
}

export function useMorningPush(value: Preferences) {
  const [token, setToken] = useState(() => loadStored<string>(tokenKey));
  const [saved, setSaved] = useState(() => loadStored<PushSettings>(settingKey));
  const profile = JSON.stringify(profileOf(value));
  const lastSynced = useRef('');
  const syncQueue = useRef<Promise<void>>(Promise.resolve());
  const revision = useRef(0);

  function update(settings: PushSettings | null) {
    revision.current++;
    storeLocal(settingKey, settings);
    setSaved(settings);
  }

  useEffect(() => {
    if (!token || !saved) return;
    const current = revision.current;
    function sync() {
      syncQueue.current = syncQueue.current.then(async () => {
        if (current !== revision.current || lastSynced.current === profile) return;
        await api('settings', 'PATCH', token ?? undefined, { profile: JSON.parse(profile) });
        lastSynced.current = profile;
      }).catch(() => { /* Retry on the next change or reconnect. */ });
    }
    const delay = window.setTimeout(sync, 300);
    window.addEventListener('online', sync);
    return () => { window.clearTimeout(delay); window.removeEventListener('online', sync); };
  }, [profile, saved, token]);

  async function refresh() {
    if (!token) return;
    const current = revision.current;
    const latest = await api<PushSettings | null>('settings', 'GET', token);
    if (current === revision.current) update(latest);
  }

  async function enable(draft: PushSettings, publicKey: string) {
    const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (permission !== 'granted') return permission;
    const manager = await pushManager();
    let subscription = await manager.getSubscription();
    if (subscription && !token) { await subscription.unsubscribe(); subscription = null; }
    subscription ??= await manager.subscribe({ userVisibleOnly: true, applicationServerKey: decodeKey(publicKey) });
    const auth = token ?? randomToken();
    if (!token) { storeLocal(tokenKey, auth); setToken(auth); }
    await syncQueue.current;
    const result = await api<PushSettings>('settings', 'PUT', auth, { ...draft, subscription, profile: JSON.parse(profile) });
    lastSynced.current = profile;
    update(result);
    return permission;
  }

  async function disable() {
    if (token) await api('settings', 'DELETE', token);
    update(null);
    if ('serviceWorker' in navigator) {
      try {
        const registration = await navigator.serviceWorker.getRegistration('/');
        const subscription = await registration?.pushManager.getSubscription();
        await subscription?.unsubscribe();
      } catch { /* The server has already stopped sending. */ }
    }
  }

  async function test() {
    if (!token || !saved) throw new PushError(404);
    const forecast = await fetchForecast(saved.location, AbortSignal.timeout(9000));
    await syncQueue.current;
    await api('settings', 'PATCH', token, { profile: JSON.parse(profile) });
    await api('test', 'POST', token, { forecast });
  }

  return { saved, refresh, enable, disable, test };
}

type MorningPush = ReturnType<typeof useMorningPush>;

export function MorningPushPanel({ push, location }: { push: MorningPush; location: LocationId }) {
  const { saved } = push;
  const [draft, setDraft] = useState<PushSettings>(saved ?? { location, time: defaultNotificationTime });
  const [publicKey, setPublicKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [keyFailed, setKeyFailed] = useState(false);
  const availability = support();
  const dirty = draft.time !== saved?.time || draft.location !== saved?.location;

  function loadConfig() {
    setKeyFailed(false);
    void api<{ publicKey: string }>('config').then((config) => setPublicKey(config.publicKey)).catch(() => setKeyFailed(true));
  }

  useEffect(() => {
    if (availability === 'ready') loadConfig();
    void push.refresh().catch(() => {});
  }, [availability]);

  async function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !publicKey) return;
    setBusy(true);
    setMessage('');
    try {
      const permission = await push.enable(draft, publicKey);
      setMessage(permission === 'granted' ? '아침 알림을 설정했어요.'
        : permission === 'denied' ? '이 기기의 앱 또는 사이트 설정에서 알림을 허용해 주세요.' : '알림을 받으려면 권한을 허용해 주세요.');
    } catch { setMessage('알림을 설정하지 못했어요. 연결을 확인하고 다시 시도해 주세요.'); }
    finally { setBusy(false); }
  }

  async function test() {
    setBusy(true);
    setMessage('');
    try {
      await push.test();
      setMessage('테스트 알림을 보냈어요. 이 기기의 알림을 확인해 보세요.');
    } catch (error) {
      if (error instanceof PushError && (error.status === 404 || error.status === 410)) {
        void push.refresh().catch(() => {});
        setMessage('알림 연결이 끊겼어요. 알림을 다시 켜 주세요.');
      } else {
        setMessage(error instanceof PushError && error.status === 429 ? '잠시 후 다시 보내 주세요.' : '테스트 알림을 보내지 못했어요. 잠시 후 다시 시도해 주세요.');
      }
    } finally { setBusy(false); }
  }

  async function disable() {
    setBusy(true);
    setMessage('');
    try { await push.disable(); setMessage('아침 알림을 껐어요.'); }
    catch { setMessage('알림을 끄지 못했어요. 연결을 확인하고 다시 시도해 주세요.'); }
    finally { setBusy(false); }
  }

  return <form className="settings-form push-form" onSubmit={apply}>
    <div className="panel-fields">
      <p className="push-intro">외출 준비 전에 오늘 입을 옷과 챙길 소품을 알려드려요.</p>
      {availability === 'home-screen' && <p className="push-help">Safari에서 공유 버튼을 눌러 <strong>홈 화면에 추가</strong>한 뒤, 홈 화면에서 HMM을 열어 알림을 켜 주세요.</p>}
      {availability === 'unsupported' && <p className="push-help">이 브라우저에서는 알림을 받을 수 없어요. Safari 또는 Chrome에서 열어 보세요.</p>}
      {availability === 'ready' && <>
        <div className="setting-list push-list">
          <label className="setting-row"><span className="row-label">매일 받는 시간</span>
            <select value={draft.time} disabled={busy} onChange={(event) => setDraft({ ...draft, time: event.target.value })}>
              {notificationTimes.map((time) => <option key={time}>{time}</option>)}
            </select>
          </label>
          <label className="setting-row"><span className="row-label">알림 지역</span>
            <select value={draft.location} disabled={busy} onChange={(event) => setDraft({ ...draft, location: event.target.value as LocationId })}>
              {Object.entries(locations).map(([id, place]) => <option key={id} value={id}>{place.name}</option>)}
            </select>
          </label>
        </div>
        <p className="push-help">한국 시간 기준이에요. 알림은 선택한 지역의 예보를 사용하며 몇 분 늦게 도착할 수 있어요.</p>
        {keyFailed && <button className="text-button" type="button" onClick={loadConfig}>알림 설정 다시 연결</button>}
      </>}
      {message && <p className="push-status" role="status">{message}</p>}
    </div>
    {(availability === 'ready' || saved) && <footer className="settings-footer push-footer">
      {availability === 'ready' && (!saved || dirty) && <button className="primary-button" type="submit" disabled={busy || !publicKey}>{saved ? '변경사항 저장' : '아침 알림 켜기'}</button>}
      {saved && <div className="push-actions">
        {availability === 'ready' && <button className="text-button" type="button" disabled={busy || dirty} onClick={test}>테스트 알림 보내기</button>}
        <button className="text-button push-off" type="button" disabled={busy} onClick={disable}>알림 끄기</button>
      </div>}
    </footer>}
  </form>;
}
