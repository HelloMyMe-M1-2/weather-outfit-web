import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { blockIds, outingBlocks } from './outings.ts';
import type { BlockId, OutingSchedule } from './outings.ts';
import { activeSchedule, currentWarmth, warmthDescription } from './preferences.ts';
import type { Preferences } from './preferences.ts';
import { locations } from './weather.ts';
import type { LocationId } from './weather.ts';

export interface SettingsChange {
  location: LocationId;
  motion: boolean;
  warmth: number;
  calibrated: boolean;
  daily: boolean;
  schedule: OutingSchedule;
}

const presets = [
  { label: '출퇴근만', blocks: [] },
  { label: '낮에도 밖', blocks: ['dawn', 'morning', 'noon', 'afternoon'] },
  { label: '저녁 약속', blocks: ['evening'] },
  { label: '하루 종일', blocks: blockIds },
] satisfies { label: string; blocks: BlockId[] }[];

export function Settings({ value, day, onSave }: { value: Preferences; day: string; onSave: (patch: SettingsChange) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(() => makeDraft(value, day));
  const [sampled, setSampled] = useState<number | null>(null);
  const adjustment = currentWarmth(value, day) - value.warmth;
  const effectiveWarmth = draft.warmth + adjustment;
  const activeToday = value.todaySchedule?.day === day;

  function open() {
    setDraft(makeDraft(value, day));
    setSampled(null);
    dialog.current?.showModal();
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSave(draft);
    dialog.current?.close();
  }

  function setBlocks(blocks: BlockId[]) {
    setDraft((current) => ({ ...current, schedule: { ...current.schedule, outingBlocks: blocks.length ? blocks : undefined } }));
  }

  function selectBlock(block: BlockId) {
    const selected = draft.schedule.outingBlocks ?? [];
    setBlocks(selected.includes(block) ? selected.filter((id) => id !== block) : [...selected, block]);
  }

  function setWarmth(warmth: number) {
    setDraft((current) => ({ ...current, warmth, calibrated: true }));
  }

  return <>
    <button className="icon-button" type="button" aria-label="설정" onClick={open}>
      <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
        <path d="M4 7h5m4 0h7M4 17h9m4 0h3" /><circle cx="11" cy="7" r="2" /><circle cx="15" cy="17" r="2" />
      </svg>
    </button>
    <dialog ref={dialog} aria-labelledby="settings-title">
      <form onSubmit={save}>
        <div className="settings-heading"><h2 id="settings-title">설정</h2><button className="icon-button" type="button" aria-label="설정 닫기" onClick={() => dialog.current?.close()}>×</button></div>
        <label>지역<select name="location" value={draft.location} onChange={(event) => setDraft({ ...draft, location: event.target.value as LocationId })}>
          {Object.entries(locations).map(([id, city]) => <option key={id} value={id}>{city.name}</option>)}
        </select></label>
        <fieldset className="settings-section"><legend>밖에 있는 시간</legend>
          <div className="selection-row" role="group" aria-label="외출 시간 빠른 선택">
            {presets.map(({ label, blocks }) => <button key={label} type="button" aria-pressed={blocks.length === (draft.schedule.outingBlocks?.length ?? 0) && blocks.every((id) => draft.schedule.outingBlocks?.includes(id))} onClick={() => setBlocks(blocks)}>{label}</button>)}
          </div>
          <div className="selection-row outing-blocks" role="group" aria-label="외출 시간대">
            {blockIds.map((id) => <button key={id} type="button" aria-pressed={draft.schedule.outingBlocks?.includes(id) ?? false} onClick={() => selectBlock(id)}>{outingBlocks[id].name}</button>)}
          </div>
          {!draft.schedule.outingBlocks?.length && <div className="settings-times">
            <label>출근<input type="time" name="departure" value={draft.schedule.departure} onChange={(event) => setDraft({ ...draft, schedule: { ...draft.schedule, departure: event.target.value } })} required /></label>
            <label>퇴근<input type="time" name="returnTime" value={draft.schedule.returnTime} onChange={(event) => setDraft({ ...draft, schedule: { ...draft.schedule, returnTime: event.target.value } })} required /></label>
          </div>}
          <div className="apply-choice" role="group" aria-label="외출 시간 적용 범위">
            <label><input type="radio" name="apply" checked={draft.daily} onChange={() => setDraft({ ...draft, daily: true })} />매일 적용</label>
            <label><input type="radio" name="apply" checked={!draft.daily} onChange={() => setDraft({ ...draft, daily: false })} />오늘만</label>
          </div>
        </fieldset>
        <fieldset className="settings-section"><legend>내 체감 기준</legend>
          {!value.calibrated && <div className="calibration">
            <p>체감 12°에 긴팔과 가벼운 재킷을 입으면 어때요?</p>
            <div className="selection-row" role="group" aria-label="예시 날씨 체감 선택">
              {[{ label: '더워요', warmth: -2 }, { label: '적당해요', warmth: 0 }, { label: '추워요', warmth: 2 }].map(({ label, warmth }) => <button key={label} type="button" aria-pressed={sampled === warmth} onClick={() => { setSampled(warmth); setWarmth(warmth); }}>{label}</button>)}
            </div>
          </div>}
          <label htmlFor="warmth">{warmthDescription(effectiveWarmth)}</label>
          <input id="warmth" type="range" name="warmth" min="-4" max="4" value={draft.warmth} aria-label="체감 기준 조정" aria-valuetext={warmthDescription(effectiveWarmth)} onChange={(event) => { setSampled(null); setWarmth(event.target.valueAsNumber); }} />
          <div className="range-labels"><span>더위를 타요</span><span>추위를 타요</span></div>
        </fieldset>
        <label className="motion-toggle"><span>날씨 배경 움직임</span><input name="motion" type="checkbox" checked={draft.motion} onChange={(event) => setDraft({ ...draft, motion: event.target.checked })} /></label>
        <button className="primary-button" type="submit">{activeToday && !draft.daily ? '오늘 설정 저장' : '저장'}</button>
      </form>
    </dialog>
  </>;
}

function makeDraft(value: Preferences, day: string): SettingsChange {
  return {
    location: value.location, warmth: value.warmth, motion: value.motion, calibrated: value.calibrated,
    daily: value.todaySchedule?.day !== day, schedule: activeSchedule(value, day),
  };
}
