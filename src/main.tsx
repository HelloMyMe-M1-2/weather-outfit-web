import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Settings } from './Settings.tsx';
import type { SettingsChange } from './Settings.tsx';
import { selectedTrips } from './outings.ts';
import { activeSchedule, canGiveFeedback, currentWarmth, loadStored, preferencesKey, readPreferences, recordFeedback, setDaySeen, storeLocal } from './preferences.ts';
import type { Preferences } from './preferences.ts';
import { recommend } from './recommendation.ts';
import type { Feedback } from './recommendation.ts';
import { dateKey, fetchForecast, isNight, locations, TIME_ZONE } from './weather.ts';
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

function App() {
  const [settings, setSettings] = useState(readPreferences);
  const [now, setNow] = useState(() => new Date());
  const [refresh, setRefresh] = useState(0);
  const [feedbackPromptDay, setFeedbackPromptDay] = useState<string | null>(null);
  const day = dateKey(now);
  const { forecast, status } = useForecast(settings.location, day, refresh);
  const schedule = activeSchedule(settings, day);
  const recommendation = forecast && recommend(forecast.hours, day, selectedTrips(schedule), currentWarmth(settings, day));
  const night = forecast && isNight(forecast, now);
  const showBlockTimes = Boolean(schedule.outingBlocks?.length);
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

  function saveSettings({ daily, schedule, ...patch }: SettingsChange) {
    setSettings((current) => daily
      ? { ...current, ...patch, ...schedule, todaySchedule: undefined }
      : { ...current, ...patch, todaySchedule: { day, value: schedule } });
  }

  return <div className="page">
    <header className="topbar">
      <span className="wordmark" aria-label="HMM">HMM<span>.</span></span>
      <div className="topbar-right">
        <span className="location">
          <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M15.6 8.3c0 4.1-5.6 8.2-5.6 8.2s-5.6-4.1-5.6-8.2a5.6 5.6 0 1 1 11.2 0Z"/><circle cx="10" cy="8.2" r="1.7"/></svg>
          {locations[settings.location].name}
        </span>
        <Settings value={settings} day={day} onSave={saveSettings} />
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
      <figure className={`scene scene-${recommendation.backdrop}${night ? ' scene-night' : ''}${settings.motion ? ' scene-motion' : ''}`}>
        {recommendation.backdrop !== 'snow' && recommendation.backdrop !== 'cloudy' && <img className="backdrop" src={`/assets/weather/weather-${recommendation.backdrop}.webp`} alt="" />}
        <span className="condition">{recommendation.condition}</span>
        <img className="character" src={`/assets/character/character-${recommendation.outfit.asset}.webp`} width="460" height="700" alt="" fetchPriority="high" />
        <figcaption className="clothing" aria-label="추천 의류와 소품">
          {recommendation.outfit.outer && <span><small>겉옷</small> {recommendation.outfit.outer}</span>}
          {recommendation.outfit.top && <span><small>상의</small> {recommendation.outfit.top}</span>}
          {recommendation.outfit.accessory && <span><small>소품</small> {recommendation.outfit.accessory}</span>}
        </figcaption>
      </figure>
      <section className="details" aria-label="외출 시간대별 체감온도">
        <div className="details-heading"><h2>{showBlockTimes ? '시간대별 최저 체감온도' : '외출할 때 체감온도'}</h2>{status === 'error' && <button className="text-button" onClick={() => setRefresh((count) => count + 1)}>다시 확인</button>}</div>
        <ul className={`periods${showBlockTimes ? ' periods-blocks' : ''}`}>
          {recommendation.periods.map((period) => <li className="period" key={period.name}>
            <div><span className="period-name">{period.name}</span><span className="period-time">{period.time}{period.endTime && <span>–{period.endTime}</span>}</span></div>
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
      <h1>{status === 'loading' ? '오늘 예보를 불러오는 중' : '예보를 불러오지 못했어요'}</h1>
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
