import type { OutfitDisplay } from './push.ts';

export function OutfitScene({ display, night, motion }: { display: OutfitDisplay; night: boolean; motion: boolean }) {
  const { backdrop, condition, outfit } = display;
  return <figure className="outfit" aria-label="추천 의류와 소품">
    <div className={`scene scene-${backdrop}${night ? ' scene-night' : ''}${motion ? ' scene-motion' : ''}`}>
      {backdrop !== 'snow' && backdrop !== 'cloudy' && <img className="backdrop" src={`/assets/weather/weather-${backdrop}.webp`} alt="" />}
      <span className="condition">{condition}</span>
      <img className="character" src={`/assets/character/character-${outfit.asset}.webp`} width="460" height="700" alt="" fetchPriority="high" />
    </div>
    <figcaption><dl className="clothing">
      {outfit.outer && <div><dt>겉옷</dt><dd>{outfit.outer}</dd></div>}
      {outfit.top && <div><dt>상의</dt><dd>{outfit.top}</dd></div>}
      {outfit.accessory && <div><dt>소품</dt><dd>{outfit.accessory}</dd></div>}
    </dl></figcaption>
  </figure>;
}
