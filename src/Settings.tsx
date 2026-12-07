import { useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { MorningPushPanel, useMorningPush } from './MorningPush.tsx';
import type { LocationStatus } from './geolocation.ts';
import { blockIds, outingBlocks } from './outings.ts';
import type { BlockId, OutingSchedule } from './outings.ts';
import { activeSchedule, currentWarmth, warmthDescription } from './preferences.ts';
import type { Preferences } from './preferences.ts';
import type { recommend } from './recommendation.ts';
import { locations } from './weather.ts';
import type { LocationId } from './weather.ts';

type Panel = 'overview' | 'location' | 'outing' | 'warmth' | 'push';
type OutfitPreview = NonNullable<ReturnType<typeof recommend>>['outfit'];
const titles: Record<Panel, string> = { overview: '설정', location: '예보 지역', outing: '외출 시간', warmth: '체감 기준', push: '아침 옷차림 알림' };

interface SettingsProps {
  value: Preferences;
  day: string;
  locationLabel: string;
  locationStatus: LocationStatus;
  onLocate: () => void;
  onManualLocation: (id: LocationId) => void;
  onSchedule: (schedule: OutingSchedule, daily: boolean) => void;
  onWarmth: (warmth: number) => void;
  onMotion: (motion: boolean) => void;
  previewOutfit: (warmth: number) => OutfitPreview | null;
}

const quickOutings = [
  { label: '낮에도 밖', blocks: ['dawn', 'morning', 'noon', 'afternoon'] },
  { label: '저녁 약속', blocks: ['evening'] },
  { label: '하루 종일', blocks: blockIds },
] satisfies { label: string; blocks: BlockId[] }[];

const locationHelp: Record<LocationStatus, string> = {
  idle: '이 기기의 위치로 예보를 확인해요.',
  finding: '현재 위치를 확인하는 중이에요.',
  ready: '현재 위치의 예보를 사용 중이에요.',
  denied: '브라우저의 이 사이트 설정과 기기 위치 서비스에서 위치를 허용해 주세요.',
  blocked: '이 화면에서는 위치 요청이 차단돼요. Safari나 Chrome에서 열거나 아래에서 지역을 골라 주세요.',
  unsupported: '이 브라우저에서는 위치 기능을 쓸 수 없어요. Safari나 Chrome에서 열어 보세요.',
  unavailable: '기기에서 위치 신호를 받지 못했어요. 위치 서비스를 확인하거나 Safari나 Chrome에서 열어 보세요.',
  timeout: '위치 확인에 시간이 오래 걸려요. 연결을 확인하고 다시 시도하거나 아래에서 지역을 골라 주세요.',
};

const locationDetails: Partial<Record<LocationId, string>> = { seoul: '시청 기준', mangwon: '마포구 망원동 기준' };

function Chevron({ back = false }: { back?: boolean }) {
  return <svg className={back ? 'chevron chevron-back' : 'chevron'} viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m8 5 5 5-5 5" /></svg>;
}

function SettingRow({ label, summary, onClick }: { label: string; summary: string; onClick: () => void }) {
  return <button className="setting-row" type="button" onClick={onClick}>
    <span className="row-label">{label}</span><span className="row-value">{summary}</span><Chevron />
  </button>;
}

function PanelForm({ children, onSubmit, disabled = false }: { children: ReactNode; onSubmit: () => void; disabled?: boolean }) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!disabled) onSubmit();
  }
  return <form className="settings-form" onSubmit={submit}>
    <div className="panel-fields">{children}</div>
    <footer className="settings-footer"><button className="primary-button" type="submit" disabled={disabled}>적용</button></footer>
  </form>;
}

export function Settings(props: SettingsProps) {
  const { value, day, locationLabel, locationStatus } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [panel, setPanel] = useState<Panel>('overview');
  const push = useMorningPush(value);
  const schedule = activeSchedule(value, day);
  const todayOnly = value.todaySchedule?.day === day;

  function go(next: Panel) {
    setPanel(next);
    requestAnimationFrame(() => heading.current?.focus());
  }

  function open(next: Panel) {
    go(next);
    dialog.current?.showModal();
  }

  const timeSummary = schedule.outingBlocks?.length
    ? schedule.outingBlocks.length === blockIds.length ? '하루 종일' : blockIds.filter((id) => schedule.outingBlocks?.includes(id)).map((id) => outingBlocks[id].name).join('·')
    : `${schedule.departure} · ${schedule.returnTime}`;

  return <>
    <button className="location location-trigger" type="button" aria-label={`예보 지역 · ${locationLabel}`} onClick={() => open('location')}>
      <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M15.6 8.3c0 4.1-5.6 8.2-5.6 8.2s-5.6-4.1-5.6-8.2a5.6 5.6 0 1 1 11.2 0Z"/><circle cx="10" cy="8.2" r="1.7"/></svg>
      {locationLabel}
    </button>
    <button className="icon-button" type="button" aria-label="설정" onClick={() => open('overview')}>
      <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><path d="M4 7h5m4 0h7M4 17h9m4 0h3"/><circle cx="11" cy="7" r="2"/><circle cx="15" cy="17" r="2"/></svg>
    </button>
    <dialog className="settings" ref={dialog} aria-labelledby="settings-title">
      <header className="settings-heading">
        {panel !== 'overview' && <button className="sheet-icon" type="button" aria-label="설정 목록으로" onClick={() => go('overview')}><Chevron back /></button>}
        <h2 id="settings-title" ref={heading} tabIndex={-1}>{titles[panel]}</h2>
        <button className="sheet-icon" type="button" aria-label="설정 닫기" onClick={() => dialog.current?.close()}>
          <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="m5 5 10 10m0-10L5 15"/></svg>
        </button>
      </header>
      <div className="settings-content" key={panel}>
        {panel === 'overview' && <>
          <div className="setting-list">
            <SettingRow label="예보 지역" summary={locationLabel} onClick={() => go('location')} />
            <SettingRow label="외출 시간" summary={timeSummary + (todayOnly ? ' (오늘)' : '')} onClick={() => go('outing')} />
            <SettingRow label="아침 옷차림 알림" summary={push.saved ? `매일 ${push.saved.time}` : '꺼짐'} onClick={() => go('push')} />
            <SettingRow label="체감 기준" summary={value.calibrated ? warmthDescription(currentWarmth(value, day), true) : '맞추기'} onClick={() => go('warmth')} />
          </div>
          <label className="setting-row motion-row"><span className="row-label">배경 움직임</span><input className="motion-switch" type="checkbox" role="switch" checked={value.motion} onChange={(event) => props.onMotion(event.target.checked)} /></label>
        </>}
        {panel === 'location' && <div className="location-panel">
          <button className="current-location-row" type="button" onClick={props.onLocate} disabled={locationStatus === 'finding'}>
            <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.55" aria-hidden="true"><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/><path d="M12 3v3m0 12v3M3 12h3m12 0h3"/></svg>
            <span>현재 위치 사용</span>
            {value.locationMode === 'auto' && locationStatus === 'ready' && <span className="check-mark" aria-label="선택됨">✓</span>}
          </button>
          <p className="location-help" role="status">{locationStatus === 'ready' && value.locationMode === 'manual' ? locationHelp.idle : locationHelp[locationStatus]}</p>
          <h3 className="settings-section-label">지역 직접 선택</h3>
          <div className="setting-list city-list" aria-label="직접 고를 지역">
            {Object.entries(locations).map(([id, city]) => <button className="setting-row" key={id} type="button" aria-pressed={value.locationMode === 'manual' && id === value.location} onClick={() => props.onManualLocation(id as LocationId)}>
              <span className="row-label">{city.name}</span>
              {locationDetails[id as LocationId] && <span className="row-value">{locationDetails[id as LocationId]}</span>}
              {value.locationMode === 'manual' && id === value.location && <span className="check-mark" aria-hidden="true">✓</span>}
            </button>)}
          </div>
        </div>}
        {panel === 'push' && <MorningPushPanel push={push} location={value.location} />}
        {panel === 'outing' && <OutingPanel schedule={schedule} daily={!todayOnly} onApply={(next, daily) => { props.onSchedule(next, daily); go('overview'); }} />}
        {panel === 'warmth' && <WarmthPanel value={value} previewOutfit={props.previewOutfit} onApply={(warmth) => { props.onWarmth(warmth); go('overview'); }} />}
      </div>
    </dialog>
  </>;
}

function OutingPanel({ schedule, daily, onApply }: { schedule: OutingSchedule; daily: boolean; onApply: (schedule: OutingSchedule, daily: boolean) => void }) {
  const [draft, setDraft] = useState(schedule);
  const [applyDaily, setApplyDaily] = useState(daily);
  const [byBlocks, setByBlocks] = useState(Boolean(schedule.outingBlocks?.length));
  const selected = draft.outingBlocks ?? [];
  const ordered = blockIds.filter((id) => selected.includes(id));
  const selectedTimes = ordered.length === blockIds.length ? '하루 종일'
    : ordered.map((id) => `${outingBlocks[id].name} ${outingBlocks[id].time}–${outingBlocks[id].endTime}`).join(' · ');
  return <PanelForm disabled={byBlocks && !selected.length} onSubmit={() => onApply({ ...draft, outingBlocks: byBlocks ? selected : undefined }, applyDaily)}>
    <div className="mode-picker" role="group" aria-label="외출 시간 설정 방식">
      <button type="button" aria-pressed={!byBlocks} onClick={() => setByBlocks(false)}>출퇴근 시각</button>
      <button type="button" aria-pressed={byBlocks} onClick={() => { setByBlocks(true); if (!selected.length) setDraft({ ...draft, outingBlocks: ['dawn', 'evening'] }); }}>시간대 선택</button>
    </div>
    {byBlocks ? <>
      <div className="quick-outings" role="group" aria-label="외출 시간 빠른 선택">
        {quickOutings.map(({ label, blocks }) => <button key={label} type="button" aria-pressed={blocks.length === selected.length && blocks.every((id) => selected.includes(id))} onClick={() => setDraft({ ...draft, outingBlocks: blocks })}>{label}</button>)}
      </div>
      <fieldset className="outing-picker"><legend className="visually-hidden">밖에 있는 시간대</legend>
        {blockIds.map((id) => {
          const block = outingBlocks[id];
          return <button key={id} type="button" aria-label={`${block.name} ${block.time}–${block.endTime}`} aria-pressed={selected.includes(id)} onClick={() => setDraft({ ...draft, outingBlocks: selected.includes(id) ? selected.filter((block) => block !== id) : [...selected, id] })}>{block.name}</button>;
        })}
      </fieldset>
      <output className="outing-summary" aria-label="선택한 외출 시간">{selectedTimes || '밖에 있는 시간대를 골라 주세요.'}</output>
    </> : <div className="setting-list time-list">
      <label className="setting-row"><span className="row-label">출근</span><input type="time" value={draft.departure} required onChange={(event) => setDraft({ ...draft, departure: event.target.value })} /></label>
      <label className="setting-row"><span className="row-label">퇴근</span><input type="time" value={draft.returnTime} required onChange={(event) => setDraft({ ...draft, returnTime: event.target.value })} /></label>
    </div>}
    <fieldset className="apply-choice"><legend>적용 기간</legend>
      <label><input type="radio" name="apply" checked={applyDaily} onChange={() => setApplyDaily(true)} />매일</label>
      <label><input type="radio" name="apply" checked={!applyDaily} onChange={() => setApplyDaily(false)} />오늘만</label>
    </fieldset>
  </PanelForm>;
}

const warmthSteps = [-4, -2, 0, 2, 4];

function WarmthPanel({ value, previewOutfit, onApply }: { value: Preferences; previewOutfit: SettingsProps['previewOutfit']; onApply: (warmth: number) => void }) {
  const [warmth, setWarmth] = useState(value.warmth);
  const summary = warmthDescription(warmth, true);
  const step = warmthSteps.findIndex((value) => warmthDescription(value, true) === summary);
  const lighter = warmthSteps[step - 1];
  const warmer = warmthSteps[step + 1];
  const preview = previewOutfit(warmth);

  return <PanelForm onSubmit={() => onApply(warmth)}>
    {preview && <figure className="warmth-preview">
      <img key={preview.asset} src={`/assets/character/character-${preview.asset}.webp`} width="460" height="700" alt="" />
      <figcaption><span>오늘의 옷차림 미리보기</span><strong>{preview.headline}</strong></figcaption>
    </figure>}
    <div className="warmth-adjust" role="group" aria-label="추천 옷차림 조정">
      <button type="button" disabled={lighter === undefined} onClick={() => setWarmth(lighter)}>가볍게</button>
      <output aria-label="체감 기준">{summary}</output>
      <button type="button" disabled={warmer === undefined} onClick={() => setWarmth(warmer)}>따뜻하게</button>
    </div>
  </PanelForm>;
}
