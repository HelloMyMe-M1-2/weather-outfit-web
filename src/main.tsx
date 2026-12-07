import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Settings } from './Settings.tsx';
import { useCurrentLocation } from './geolocation.ts';
import { selectedTrips } from './outings.ts';
import type { OutingSchedule } from './outings.ts';
import { activeSchedule, canGiveFeedback, currentWarmth, loadStored, preferencesKey, readPreferences, recordFeedback, setDaySeen, storeLocal } from './preferences.ts';
import type { Preferences } from './preferences.ts';
import { recommend } from './recommendation.ts';
import type { Feedback } from './recommendation.ts';
import { dateKey, fetchForecast, isNight, locations, placeKey, TIME_ZONE } from './weather.ts';
import type { Forecast, ForecastPlace } from './weather.ts';
import './style.css';

const dateFormatter = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'long', timeZone: TIME_ZONE });
const timeFormatter = new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit', timeZone: TIME_ZONE });
const feedbackChoices: { value: Feedback; label: string }[] = [
  { value: 'cold', label: '추웠어요' }, { value: 'fine', label: '괜찮았어요' }, { value: 'hot', label: '더웠어요' },
];

function useForecast(location: ForecastPlace, day: string, refresh: number) {
  const [forecast, setForecast] = useState<Forecast | null>(null);
  const [result, setResult] = useState<{ key: string; status: 'ready' | 'error' } | null>(null);
  const id = placeKey(location);
  const requestKey = `${id}:${day}:${refresh}`;

  useEffect(() => {
    const key = typeof location === 'string' ? `hmm:forecast:v1:${location}` : null;
    const cached = key ? loadStored<Forecast>(key) : null;
    const controller = new AbortController();
    let active = true;
    const timeout = window.setTimeout(() => controller.abort(), 9000);
    setForecast((current) => current?.location === id ? current : cached);
    fetchForecast(location, controller.signal).then((data) => {
      if (!active) return;
      if (key) storeLocal(key, data);
      setForecast(data);
      setResult({ key: requestKey, status: 'ready' });
    }).catch(() => {
      if (active) setResult({ key: requestKey, status: 'error' });
    }).finally(() => window.clearTimeout(timeout));
    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [location, id, requestKey]);

  const current = forecast?.location === id && dateKey(new Date(forecast.fetchedAt)) === day
    && forecast.hours.some(({ time }) => time.startsWith(day));
  const status = result?.key === requestKey ? result.status : 'loading';
  return { forecast: current ? forecast : null, status };
}

function App() {
  const [settings, setSettings] = useState(readPreferences);
  const [now, setNow] = useState(() => new Date());
  const [refresh, setRefresh] = useState(0);
  const [feedbackPromptDay, setFeedbackPromptDay] = useState<string | null>(null);
  const day = dateKey(now);
  const autoLocation = settings.locationMode === 'auto';
  const geo = useCurrentLocation(autoLocation);
  const currentArea = autoLocation ? geo.area : null;
  const locationLabel = currentArea ? '현재 위치' : locations[settings.location].name;
  const { forecast, status } = useForecast(currentArea ?? settings.location, day, refresh);
  const schedule = activeSchedule(settings, day);
  const trips = selectedTrips(schedule);
  const warmth = currentWarmth(settings, day);
  const recommendation = forecast && recommend(forecast.hours, day, trips, warmth);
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

  function saveSchedule(schedule: OutingSchedule, daily: boolean) {
    setSettings((current) => daily
      ? { ...current, ...schedule, todaySchedule: undefined }
      : { ...current, todaySchedule: { day, value: schedule } });
  }

  function useDeviceLocation() {
    setSettings((current) => ({ ...current, locationMode: 'auto' }));
    geo.request(!autoLocation);
  }

  return <div className="page">
    <header className="topbar">
      <span className="wordmark" aria-label="HMM">HMM<span>.</span></span>
      <div className="topbar-right">
        <Settings value={settings} day={day} locationLabel={locationLabel} locationStatus={geo.status}
          onLocate={useDeviceLocation}
          onManualLocation={(location) => setSettings((current) => ({ ...current, location, locationMode: 'manual' }))}
          onSchedule={saveSchedule}
          onWarmth={(warmth) => setSettings((current) => ({ ...current, warmth, calibrated: true }))}
          onMotion={(motion) => setSettings((current) => ({ ...current, motion }))}
          previewOutfit={(preference) => forecast ? recommend(forecast.hours, day, trips, preference + warmth - settings.warmth)?.outfit ?? null : null} />
      </div>
    </header>

    {recommendation && forecast ? <main className="dashboard" aria-label="오늘의 옷차림">
      <section className="headline">
        <div className="dayline">
          <p className="date"><time dateTime={day}>{dateFormatter.format(now)}</time></p>
          {autoLocation && !currentArea && geo.status === 'idle' && <button className="text-button location-offer" type="button" onClick={useDeviceLocation}>내 위치로 보기</button>}
          {autoLocation && !currentArea && geo.status === 'finding' && <span className="location-pending" role="status">위치 확인 중</span>}
        </div>
        <h1>{recommendation.outfit.headline}</h1>
        {recommendation.alerts.length > 0 && <ul className="alerts" aria-label="주의 정보">
          {recommendation.alerts.map((alert) => <li key={alert}>{alert}</li>)}
        </ul>}
      </section>
      <figure className="outfit" aria-label="추천 의류와 소품">
        <div className={`scene scene-${recommendation.backdrop}${night ? ' scene-night' : ''}${settings.motion ? ' scene-motion' : ''}`}>
          {recommendation.backdrop !== 'snow' && recommendation.backdrop !== 'cloudy' && <img className="backdrop" src={`/assets/weather/weather-${recommendation.backdrop}.webp`} alt="" />}
          <span className="condition">{recommendation.condition}</span>
          <img className="character" src={`/assets/character/character-${recommendation.outfit.asset}.webp`} width="460" height="700" alt="" fetchPriority="high" />
        </div>
        <figcaption><dl className="clothing">
          {recommendation.outfit.outer && <div><dt>겉옷</dt><dd>{recommendation.outfit.outer}</dd></div>}
          {recommendation.outfit.top && <div><dt>상의</dt><dd>{recommendation.outfit.top}</dd></div>}
          {recommendation.outfit.accessory && <div><dt>소품</dt><dd>{recommendation.outfit.accessory}</dd></div>}
        </dl></figcaption>
      </figure>
      <section className="details" aria-label="외출 시간대별 체감온도">
        <div className="details-heading"><h2>{showBlockTimes ? '시간대별 최저 체감온도' : '외출할 때 체감온도'}</h2>{status === 'error' && <button className="text-button" onClick={() => setRefresh((count) => count + 1)}>다시 확인</button>}</div>
        <ul className={`periods${showBlockTimes ? ' periods-blocks' : ''}`}>
          {recommendation.periods.map((period) => <li className="period" key={period.name}>
            <div>
              <span className="period-name">{period.name}</span>
              <span className="period-time">{period.time}{period.endTime && <span>–{period.endTime}</span>}</span>
            </div>
            <div className="period-reading">
              <strong>{period.forecast ? `${Math.round(period.forecast.feelsLike)}°` : '—'}</strong>
              {period.rain && recommendation.periods.length > 1 && <span className="period-rain">비</span>}
            </div>
          </li>)}
        </ul>
        <p className="data-note">{status === 'ready' ? '예보 확인' : '저장된 예보'} <time dateTime={forecast.fetchedAt}>{timeFormatter.format(new Date(forecast.fetchedAt))}</time> <span aria-hidden="true">·</span> <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a></p>
      </section>
      {feedbackPromptDay === day && canGiveFeedback(settings, day) && <section className="feedback" aria-label="전날 옷차림 피드백">
        <h2>어제 외출할 때 어땠어요?</h2><div>{feedbackChoices.map(({ value, label }) => <button key={value} onClick={() => setSettings((current) => recordFeedback(current, day, value))}>{label}</button>)}</div>
      </section>}
      {settings.feedback?.day === day && <p className="feedback-saved" role="status">내일 옷차림 추천에 반영할게요.</p>}
    </main> : <main className={`dashboard forecast-state${status === 'loading' ? '' : ' forecast-error'}`} aria-live="polite" aria-busy={status === 'loading'}>
      <section className="headline">
        <p className="date"><time dateTime={day}>{dateFormatter.format(now)}</time></p>
        <h1>{status === 'loading' ? '오늘 예보를 불러오는 중' : '예보를 불러오지 못했어요'}</h1>
      </section>
      {status === 'loading' && <div className="forecast-placeholder" aria-hidden="true" />}
      {status !== 'loading' && <section className="details forecast-recovery">
        <p>{locationLabel} 예보를 다시 확인하거나 위에서 다른 지역을 골라 주세요.</p>
        <button className="primary-button" onClick={() => setRefresh((count) => count + 1)}>다시 확인</button>
      </section>}
    </main>}
  </div>;
}

createRoot(document.getElementById('root')!).render(<App />);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
