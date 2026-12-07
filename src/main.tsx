import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { FormEvent } from 'react';
import { canGiveFeedback, currentWarmth, loadStored, preferencesKey, readPreferences, recordFeedback, setDaySeen, storeLocal } from './preferences.ts';
import type { Preferences } from './preferences.ts';
import { recommend } from './recommendation.ts';
import type { Feedback } from './recommendation.ts';
import { dateKey, fetchForecast, locations, TIME_ZONE } from './weather.ts';
import type { Forecast, LocationId } from './weather.ts';
import './style.css';

const dateFormatter = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'long', timeZone: TIME_ZONE });
const timeFormatter = new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit', timeZone: TIME_ZONE });
const feedbackChoices: { value: Feedback; label: string }[] = [
  { value: 'cold', label: '추웠어요' }, { value: 'fine', label: '괜찮았어요' }, { value: 'hot', label: '더웠어요' },
];

function useForecast(location: LocationId, day: string, refresh: number) {
  const [forecast, setForecast] = useState<Forecast | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    const key = `hmm:forecast:v1:${location}`;
    const cached = loadStored<Forecast>(key);
    const controller = new AbortController();
    let active = true;
    const timeout = window.setTimeout(() => controller.abort(), 9000);
    setForecast(cached);
    setStatus('loading');
    fetchForecast(location, controller.signal).then((data) => {
      if (!active) return;
      storeLocal(key, data);
      setForecast(data);
      setStatus('ready');
    }).catch(() => {
      if (active) setStatus('error');
    }).finally(() => window.clearTimeout(timeout));
    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [location, day, refresh]);

  const current = forecast?.location === location && dateKey(new Date(forecast.fetchedAt)) === day
    && forecast.hours.some(({ time }) => time.startsWith(day));
  return { forecast: current ? forecast : null, status };
}

type EditablePreferences = Pick<Preferences, 'location' | 'departure' | 'returnTime' | 'warmth'>;

function Settings({ value, onSave }: { value: Preferences; onSave: (prefs: EditablePreferences) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    onSave({
      location: fields.get('location') as LocationId,
      departure: String(fields.get('departure')),
      returnTime: String(fields.get('returnTime')),
      warmth: Number(fields.get('warmth')),
    });
    dialog.current?.close();
  }

  return <>
    <button className="icon-button" type="button" aria-label="설정" onClick={() => {
      dialog.current?.querySelector('form')?.reset();
      dialog.current?.showModal();
    }}>
      <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
        <path d="M4 7h5m4 0h7M4 17h9m4 0h3" /><circle cx="11" cy="7" r="2" /><circle cx="15" cy="17" r="2" />
      </svg>
    </button>
    <dialog ref={dialog} aria-labelledby="settings-title">
      <form onSubmit={save}>
        <div className="settings-heading"><h2 id="settings-title">내 기준 맞추기</h2><button className="icon-button" type="button" aria-label="설정 닫기" onClick={() => dialog.current?.close()}>×</button></div>
        <label>지역<select name="location" defaultValue={value.location}>
          {Object.entries(locations).map(([id, city]) => <option key={id} value={id}>{city.name}</option>)}
        </select></label>
        <fieldset><legend>외출 시간</legend><div className="settings-times">
          <label>출근<input type="time" name="departure" defaultValue={value.departure} required /></label>
          <label>퇴근<input type="time" name="returnTime" defaultValue={value.returnTime} required /></label>
        </div></fieldset>
        <label>평소 체감<select name="warmth" defaultValue={value.warmth}>
          <option value={-2}>더위를 타는 편</option><option value={0}>보통</option><option value={2}>추위를 타는 편</option>
        </select></label>
        <button className="primary-button" type="submit">저장</button>
      </form>
    </dialog>
  </>;
}

function App() {
  const [settings, setSettings] = useState(readPreferences);
  const [now, setNow] = useState(() => new Date());
  const [refresh, setRefresh] = useState(0);
  const [feedbackPromptDay, setFeedbackPromptDay] = useState<string | null>(null);
  const day = dateKey(now);
  const { forecast, status } = useForecast(settings.location, day, refresh);
  const recommendation = forecast && recommend(forecast.hours, day, [
    { name: '출근', time: settings.departure }, { name: '퇴근', time: settings.returnTime },
  ], currentWarmth(settings, day));
  const hasRecommendation = Boolean(recommendation);

  useEffect(() => {
    const update = () => setNow(new Date());
    const clock = window.setInterval(update, 60_000);
    const refreshTimer = window.setInterval(() => setRefresh((count) => count + 1), 20 * 60_000);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearInterval(clock);
      window.clearInterval(refreshTimer);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);

  useEffect(() => { storeLocal(preferencesKey, settings); }, [settings]);
  useEffect(() => {
    if (hasRecommendation) setSettings((current) => setDaySeen(current, day));
  }, [day, hasRecommendation]);
  useEffect(() => {
    if (!hasRecommendation || settings.promptedDay === day || !canGiveFeedback(settings, day)) return;
    setFeedbackPromptDay(day);
    setSettings((current) => ({ ...current, promptedDay: day }));
  }, [day, hasRecommendation, settings]);

  return <div className="page">
    <header className="topbar">
      <span className="wordmark" aria-label="HMM">HMM<span>.</span></span>
      <div className="topbar-right">
        <span className="location">
          <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M15.6 8.3c0 4.1-5.6 8.2-5.6 8.2s-5.6-4.1-5.6-8.2a5.6 5.6 0 1 1 11.2 0Z"/><circle cx="10" cy="8.2" r="1.7"/></svg>
          {locations[settings.location].name}
        </span>
        <Settings value={settings} onSave={(patch) => setSettings((current) => ({ ...current, ...patch }))} />
      </div>
    </header>

    {recommendation && forecast ? <main className="dashboard" aria-label="오늘의 옷차림">
      <section className="headline">
        <p className="date"><time dateTime={day}>{dateFormatter.format(now)}</time></p>
        <h1>{recommendation.outfit.headline}</h1>
        {recommendation.alerts.length > 0 && <ul className="alerts" aria-label="주의 정보">
          {recommendation.alerts.map((alert) => <li key={alert}>{alert}</li>)}
        </ul>}
      </section>
      <div className={`scene scene-${recommendation.backdrop}`}>
        {recommendation.backdrop !== 'snow' && recommendation.backdrop !== 'cloudy' && <img className="backdrop" src={`/assets/weather/weather-${recommendation.backdrop}.webp`} alt="" />}
        <span className="condition"><span aria-hidden="true" />{recommendation.condition}</span>
        <img className="character" src={`/assets/character/character-${recommendation.outfit.asset}.webp`} width="460" height="700" alt="" fetchPriority="high" />
        <ul className="clothing" aria-label="추천 의류와 소품">
          {recommendation.outfit.clothing.map((item) => <li key={item}>{item}</li>)}
        </ul>
      </div>
      <section className="details" aria-label="외출 시간대별 체감온도">
        <div className="details-heading"><h2>외출할 때 체감온도</h2>{status === 'error' && <button className="text-button" onClick={() => setRefresh((count) => count + 1)}>다시 확인</button>}</div>
        <ul className="periods">
          {recommendation.periods.map((period) => <li className="period" key={period.name}>
            <div><span className="period-name">{period.name}</span><time dateTime={period.time}>{period.time}</time></div>
            <strong>{period.forecast ? `${Math.round(period.forecast.feelsLike)}°` : '—'}</strong>
          </li>)}
        </ul>
        <p className="data-note">{status === 'ready' ? '예보 확인' : '저장된 예보'} <time dateTime={forecast.fetchedAt}>{timeFormatter.format(new Date(forecast.fetchedAt))}</time> <span aria-hidden="true">·</span> <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a></p>
      </section>
      {feedbackPromptDay === day && canGiveFeedback(settings, day) && <section className="feedback" aria-label="전날 옷차림 피드백">
        <h2>어제 외출할 때 어땠어요?</h2><div>{feedbackChoices.map(({ value, label }) => <button key={value} onClick={() => setSettings((current) => recordFeedback(current, day, value))}>{label}</button>)}</div>
      </section>}
      {settings.feedback?.day === day && <p className="feedback-saved" role="status">내일 옷차림 추천에 반영할게요.</p>}
    </main> : <main className="empty" aria-live="polite" aria-busy={status === 'loading'}>
      <p className="date">{dateFormatter.format(now)}</p>
      <h1>{status === 'loading' ? '오늘의 옷차림을 고르고 있어요' : '예보를 불러오지 못했어요'}</h1>
      {status !== 'loading' && <button className="primary-button" onClick={() => setRefresh((count) => count + 1)}>다시 확인</button>}
    </main>}
  </div>;
}

createRoot(document.getElementById('root')!).render(<App />);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
