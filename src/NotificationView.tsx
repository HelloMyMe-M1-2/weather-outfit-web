import { useEffect, useState } from 'react';
import { OutfitScene } from './OutfitScene.tsx';
import { readPreferences } from './preferences.ts';
import type { PushNotice } from './push.ts';
import { locations, TIME_ZONE } from './weather.ts';

const dateLabel = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'long', timeZone: TIME_ZONE });

export function NotificationView({ id }: { id: string }) {
  const [result, setResult] = useState<PushNotice | 'loading' | 'error'>('loading');
  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort('timeout'), 8000);
    fetch(`/api/push/notice?id=${encodeURIComponent(id)}`, {
      signal: controller.signal,
    }).then(async (response) => {
      if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) throw new Error('Notice unavailable');
      const notice = await response.json() as PushNotice;
      if (!controller.signal.aborted) setResult(notice);
    }).catch(() => { if (controller.signal.reason !== 'closed') setResult('error'); })
      .finally(() => window.clearTimeout(timeout));
    return () => { window.clearTimeout(timeout); controller.abort('closed'); };
  }, [id]);

  return <div className="page">
    <header className="topbar">
      <a className="wordmark notice-home" href="/">HMM<span>.</span></a>
    </header>
    {typeof result === 'object' ? <main className="dashboard" aria-label="알림으로 받은 옷차림">
      <section className="headline">
        <p className="date"><time dateTime={result.day}>{dateLabel.format(new Date(`${result.day}T12:00:00+09:00`))}</time> · {locations[result.location].name}</p>
        <h1>{result.outfit.headline}</h1>
        {result.alerts.length > 0 && <ul className="alerts" aria-label="주의 정보">
          {result.alerts.map((alert) => <li key={alert}>{alert}</li>)}
        </ul>}
      </section>
      <OutfitScene display={result} night={result.night} motion={readPreferences().motion} />
      <section className="details" aria-label="외출 시간대별 체감온도">
        <div className="details-heading"><h2>외출할 때 체감온도</h2></div>
        <ul className={`periods${result.periods.some(({ endTime }) => endTime) ? ' periods-blocks' : ''}`}>
          {result.periods.map((period) => <li className="period" key={period.name}>
            <div>
              <span className="period-name">{period.name}</span>
              <span className="period-time">{period.time}{period.endTime && <span>–{period.endTime}</span>}</span>
            </div>
            <div className="period-reading">
              <strong>{period.feelsLike === null ? '—' : `${Math.round(period.feelsLike)}°`}</strong>
              {period.rain && result.periods.length > 1 && <span className="period-rain">비</span>}
            </div>
          </li>)}
        </ul>
        <a className="text-button notice-current" href="/">최신 예보 보기</a>
      </section>
    </main> : <main className="dashboard forecast-state" aria-live="polite" aria-busy={result === 'loading'}>
      <section className="headline"><h1>{result === 'loading' ? '받은 알림을 불러오는 중' : '받은 알림을 불러오지 못했어요'}</h1></section>
      {result === 'error' && <a className="text-button notice-current" href="/">최신 예보 보기</a>}
    </main>}
  </div>;
}
