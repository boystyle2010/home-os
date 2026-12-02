import { useEffect, useState } from 'react';
import { Loader2, LocateFixed, MapPin, Navigation, Search } from 'lucide-react';
import { canUseGps, locateNow } from '../weather';

// Weather options inside Settings → Clock & Date. Changes go to the draft like
// every other UI setting (previewed live, saved with the Save bar).
export default function WeatherSettings({ draft, update, t, isLight, accent, cardBg, muted, Toggle, Segmented }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState('');
  const field = isLight ? 'bg-slate-900/[0.04] border-slate-900/10' : 'bg-white/[0.06] border-white/12';

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      return undefined;
    }
    setLoading(true);
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      fetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=${
          draft.lang === 'vi' ? 'vi' : 'en'
        }&format=json`,
        { signal: ctrl.signal }
      )
        .then((r) => r.json())
        .then((d) => setResults(d.results || []))
        .catch(() => {})
        .finally(() => setLoading(false));
    }, 300);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [query, draft.lang]);

  const place = (r) => [r.name, r.admin1, r.country].filter(Boolean).join(', ');

  return (
    <div className={`liquid-glass border p-4 space-y-4 ${cardBg}`}>
      <Toggle label={t.weatherShow} checked={draft.weatherEnabled !== false} onToggle={() => update({ weatherEnabled: draft.weatherEnabled === false })} />
      {draft.weatherEnabled !== false && (
        <Toggle label={t.clockWeatherLabel} checked={draft.clockWeather !== false} onToggle={() => update({ clockWeather: draft.clockWeather === false })} />
      )}
      {draft.weatherEnabled !== false && (
        <>
          <div>
            <span className={`block text-[13px] mb-1.5 ${muted}`}>{t.weatherUnit}</span>
            <Segmented
              value={draft.weatherUnit || 'c'}
              onChange={(v) => update({ weatherUnit: v })}
              options={[
                { id: 'c', label: '°C' },
                { id: 'f', label: '°F' },
              ]}
              accent={accent}
              isLight={isLight}
            />
          </div>
          <div className="space-y-2">
            <span className={`block text-[13px] ${muted}`}>{t.weatherLocation}</span>
            <div className={`flex items-center gap-2.5 r-control px-3.5 py-3 ${isLight ? 'bg-slate-900/[0.04]' : 'bg-white/[0.05]'}`}>
              {draft.weatherCity ? <MapPin size={17} style={{ color: accent }} /> : <LocateFixed size={17} style={{ color: accent }} />}
              <span className="flex-1 min-w-0 text-[15px] truncate">{draft.weatherCity ? draft.weatherCity.name : t.weatherAuto}</span>
              {draft.weatherCity && (
                <button onClick={() => update({ weatherCity: null })} className="text-[13px] font-medium" style={{ color: accent }}>
                  {t.weatherUseDevice}
                </button>
              )}
            </div>
            {!draft.weatherCity && (
              <div className="flex items-start gap-3">
                <p className={`flex-1 text-[12.5px] leading-snug ${muted}`}>
                  {draft.weatherFix?.name ? `${t.weatherSavedFix}: ${draft.weatherFix.name}. ` : ''}
                  {canUseGps() ? t.weatherGpsHelp : t.weatherGpsInsecure}
                </p>
                {canUseGps() && (
                  <button
                    type="button"
                    disabled={locating === 'busy'}
                    onClick={async () => {
                      setLocating('busy');
                      try {
                        const fix = await locateNow(draft.lang);
                        update({ weatherFix: fix });
                        setLocating('');
                      } catch {
                        setLocating('error');
                      }
                    }}
                    className={`shrink-0 h-9 px-3 rounded-full text-[13px] font-semibold flex items-center gap-1.5 ${isLight ? 'glass-pill-light' : 'glass-pill'}`}
                    style={{ color: locating === 'error' ? 'var(--bad)' : accent }}
                  >
                    {locating === 'busy' ? <Loader2 size={14} className="animate-spin" /> : <Navigation size={14} />}
                    {locating === 'error' ? t.weatherLocateFailed : t.weatherLocate}
                  </button>
                )}
              </div>
            )}
            <label className={`h-11 px-3.5 r-control border flex items-center gap-2 focus-within:ring-2 ${field}`} style={{ '--tw-ring-color': accent }}>
              {loading ? <Loader2 size={16} className={`animate-spin ${muted}`} /> : <Search size={16} className={muted} />}
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.weatherSearch}
                className="flex-1 bg-transparent outline-none text-[16px]"
                autoCorrect="off"
                aria-label={t.weatherSearch}
              />
            </label>
            {results.length > 0 && (
              <ul className={`r-tile border overflow-hidden divide-y ${isLight ? 'border-slate-900/10 divide-slate-900/8' : 'border-white/10 divide-white/8'}`}>
                {results.map((r) => (
                  <li key={r.id}>
                    <button
                      onClick={() => {
                        update({ weatherCity: { name: place(r), lat: r.latitude, lon: r.longitude } });
                        setQuery('');
                        setResults([]);
                      }}
                      className={`w-full text-left px-3.5 py-2.5 text-[14px] ${isLight ? 'hover:bg-slate-900/[0.03]' : 'hover:bg-white/5'}`}
                    >
                      {place(r)}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  );
}
