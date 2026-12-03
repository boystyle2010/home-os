// Apple-style weather widget: a sky-coloured card (by condition, day / night),
// city with a location arrow, big light temperature, condition and H/L, then
// the next hours (M) and the next days (L). The data comes from useWeather.
import { useWeather } from '../weather';

export function wxKind(code) {
  if (code === 0 || code === 1) return 'clear';
  if (code === 2) return 'partly';
  if (code === 3) return 'cloud';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 95) return 'storm';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 51) return 'rain';
  return 'cloud';
}

const LABELS = {
  vi: { clear: 'Trời quang', partly: 'Ít mây', cloud: 'Nhiều mây', fog: 'Sương mù', storm: 'Giông', snow: 'Tuyết', rain: 'Có mưa', drizzle: 'Mưa phùn' },
  en: { clear: 'Clear', partly: 'Partly Cloudy', cloud: 'Cloudy', fog: 'Fog', storm: 'Thunderstorm', snow: 'Snow', rain: 'Rain', drizzle: 'Drizzle' },
};
export const wxLabel = (code, lang) => {
  const L = LABELS[lang === 'en' ? 'en' : 'vi'];
  if (code >= 51 && code <= 57) return L.drizzle;
  return L[wxKind(code)];
};

// Filled, coloured, gently animated weather symbols (like the iOS widgets):
// sun rays turn, clouds drift, raindrops and snowflakes fall, lightning
// flickers, the moon glows. Used everywhere weather is shown.
export function WxIcon({ code, day = true, size = 22, className = '', animate = true }) {
  const kind = wxKind(code);
  const cloud = (fill = '#fff', dx = 0, dy = 0) => (
    <g transform={`translate(${dx} ${dy})`}>
      <path className="wxi-cloud" d="M7.2 19.5h10.3a4 4 0 0 0 .6-7.95A5.6 5.6 0 0 0 7.4 10.1 4.7 4.7 0 0 0 7.2 19.5Z" fill={fill} />
    </g>
  );
  const sun = (cx = 12, cy = 12, r = 4.6) => (
    <g>
      <g className="wxi-rays">
        {Array.from({ length: 8 }).map((_, i) => {
          const a = (i * Math.PI) / 4;
          return (
            <line
              key={i}
              x1={cx + Math.cos(a) * (r + 2)}
              y1={cy + Math.sin(a) * (r + 2)}
              x2={cx + Math.cos(a) * (r + 3.8)}
              y2={cy + Math.sin(a) * (r + 3.8)}
              stroke="#ffd60a"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
          );
        })}
      </g>
      <circle className="wxi-glow" cx={cx} cy={cy} r={r} fill="#ffd60a" />
    </g>
  );
  // Crescent moon, centred on (cx, cy), radius ~6.5 * k.
  const moon = (cx = 12, cy = 12, k = 1) => (
    <g transform={`translate(${cx} ${cy}) scale(${k})`}>
      <path className="wxi-moon" d="M2.5 -7a7 7 0 1 0 4.6 11.4A5.6 5.6 0 0 1 2.5 -7Z" fill="#e5e7eb" />
    </g>
  );
  const drops = (color = '#64d2ff') =>
    [8, 12, 16].map((x, i) => (
      <line key={x} className="wxi-drop" style={{ animationDelay: `${i * 0.27}s` }} x1={x} y1="20.6" x2={x - 1} y2="22.9" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
    ));
  let body;
  switch (kind) {
    case 'clear':
      body = day ? sun() : moon();
      break;
    case 'partly':
      body = (
        <>
          {day ? sun(15.5, 8.5, 3.6) : moon(15, 8.5, 0.6)}
          {cloud('#fff', -1, 1)}
        </>
      );
      break;
    case 'fog':
      body = (
        <>
          {cloud('#e5e7eb', 0, -2)}
          {[19, 22].map((y, i) => (
            <line key={y} className="wxi-fog" style={{ animationDelay: `${i * 1.2}s` }} x1="5" y1={y} x2="19" y2={y} stroke="#e5e7eb" strokeWidth="1.6" strokeLinecap="round" />
          ))}
        </>
      );
      break;
    case 'rain':
      body = (
        <>
          {cloud('#fff', 0, -2)}
          {drops()}
        </>
      );
      break;
    case 'snow':
      body = (
        <>
          {cloud('#fff', 0, -2)}
          {[8, 12, 16].map((x, i) => (
            <circle key={x} className="wxi-flake" style={{ animationDelay: `${i * 0.6}s` }} cx={x} cy="21.2" r="1.1" fill="#fff" />
          ))}
        </>
      );
      break;
    case 'storm':
      body = (
        <>
          {cloud('#d1d5db', 0, -2)}
          {drops('#9bd8ff').slice(0, 1)}
          <path className="wxi-bolt" d="M12.5 16.5 10 20.6h2.4L11 24l3.6-4.8h-2.4l1.4-2.7Z" fill="#ffd60a" />
        </>
      );
      break;
    default:
      body = cloud('#fff');
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 25"
      aria-hidden
      data-wx-icon={kind}
      className={`wxi ${animate ? 'wxi-on' : ''} shrink-0 overflow-visible drop-shadow-[0_1px_2px_rgba(0,0,0,0.2)] ${className}`}
    >
      {body}
    </svg>
  );
}

// Card colours by condition and time of day.
export function sky(code, day) {
  const k = wxKind(code);
  if (k === 'clear' || k === 'partly') return day ? 'linear-gradient(170deg, #2a6fc9 0%, #5aa4e6 100%)' : 'linear-gradient(170deg, #0b1633 0%, #26355f 100%)';
  if (k === 'rain' || k === 'storm') return day ? 'linear-gradient(170deg, #4b5a70 0%, #74849b 100%)' : 'linear-gradient(170deg, #1d2533 0%, #3a4558 100%)';
  if (k === 'snow' || k === 'fog') return day ? 'linear-gradient(170deg, #6b7f98 0%, #a3b3c6 100%)' : 'linear-gradient(170deg, #2a3343 0%, #4b5567 100%)';
  return day ? 'linear-gradient(170deg, #50698a 0%, #8399b3 100%)' : 'linear-gradient(170deg, #1e2a3d 0%, #3a4860 100%)';
}

function Arrow() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" aria-hidden className="shrink-0">
      <path d="M21 3 3 10.5l7.6 2.9L13.5 21Z" fill="currentColor" />
    </svg>
  );
}

const hourLabel = (h, i, lang, use24h) => {
  if (i === 0) return lang === 'en' ? 'Now' : 'Bây giờ';
  const n = Number(h.t.slice(0, 2));
  return use24h ? String(n) : `${n % 12 || 12}${n >= 12 ? 'PM' : 'AM'}`;
};

// Light, looping weather effects behind the card content (CSS in index.css;
// off with "Reduce motion" / Settings → motion off).
export function WxFx({ code, day }) {
  const kind = wxKind(code);
  const n = (k) => Array.from({ length: k });
  return (
    <div className="wxfx" aria-hidden data-fx={kind}>
      {(kind === 'clear' || kind === 'partly') && day && (
        <>
          <span className="wxfx-sun" />
          <span className="wxfx-rays" />
        </>
      )}
      {(kind === 'clear' || kind === 'partly') && !day &&
        n(14).map((_, i) => <span key={i} className="wxfx-star" style={{ left: `${(i * 37) % 100}%`, top: `${(i * 23) % 70}%`, animationDelay: `${(i % 7) * 0.6}s` }} />)}
      {(kind === 'partly' || kind === 'cloud' || kind === 'fog' || kind === 'rain' || kind === 'storm' || kind === 'snow') &&
        [0, 1, 2].map((i) => <span key={i} className={`wxfx-cloud wxfx-cloud-${i}`} />)}
      {kind === 'fog' && [0, 1].map((i) => <span key={i} className={`wxfx-mist wxfx-mist-${i}`} />)}
      {(kind === 'rain' || kind === 'storm') &&
        n(28).map((_, i) => (
          <span key={i} className="wxfx-drop" style={{ left: `${(i * 3.7 + (i % 3) * 11) % 100}%`, animationDelay: `${((i * 0.137) % 1).toFixed(2)}s`, animationDuration: `${0.65 + (i % 5) * 0.08}s` }} />
        ))}
      {kind === 'storm' && <span className="wxfx-flash" />}
      {kind === 'snow' &&
        n(22).map((_, i) => (
          <span key={i} className="wxfx-flake" style={{ left: `${(i * 4.6) % 100}%`, animationDelay: `${(i % 9) * 0.55}s`, animationDuration: `${4 + (i % 4)}s` }} />
        ))}
    </div>
  );
}

// "Rain stopping around 14:00", "Rain likely at 15:00" – from the next hours.
export function summary(weather, lang) {
  const vi = lang !== 'en';
  const wet = (c) => c >= 51 && c <= 99 && !(c >= 71 && c <= 77) && c !== 85 && c !== 86;
  const hours = weather.hours || [];
  if (wet(weather.code)) {
    const stop = hours.slice(1).find((h) => !wet(h.code));
    if (stop) return vi ? `${wxLabel(weather.code, lang)}, tạnh khoảng ${stop.t}` : `${wxLabel(weather.code, lang)} stopping around ${stop.t}`;
    return vi ? `${wxLabel(weather.code, lang)} trong vài giờ tới` : `${wxLabel(weather.code, lang)} for the next hours`;
  }
  if (wxKind(weather.code) === 'snow') return wxLabel(weather.code, lang);
  const start = hours.slice(1).find((h) => wet(h.code));
  if (start) return vi ? `Có thể mưa lúc ${start.t}` : `Rain likely at ${start.t}`;
  return vi ? `${wxLabel(weather.code, lang)}, chưa có mưa` : `${wxLabel(weather.code, lang)}, no rain soon`;
}

// The card itself (also used under the clock at size L).
// Weather always keeps its sky colours (its signature look), whatever the widget background setting.
export function WeatherCard({ weather, size = 'md', variant = 'hourly', lang, use24h = true, t, onOpen }) {
  const vi = lang !== 'en';
  const shell = `wxcard relative h-full overflow-hidden text-white p-3.5 isolate ${onOpen ? 'cursor-pointer active:scale-[0.985] transition-transform' : ''}`;
  const style = { borderRadius: 'var(--radius-card)', background: weather ? sky(weather.code, weather.isDay) : 'linear-gradient(170deg,#334155,#475569)' };
  const tap = onOpen ? { role: 'button', tabIndex: 0, onClick: onOpen, onKeyDown: (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onOpen()) } : {};
  if (!weather) {
    return (
      <section className={`${shell} ${size === 'sm' ? 'aspect-square' : ''} flex items-center justify-center text-[13px] opacity-90`} style={style} aria-label={t.widget_weather}>
        <span className="opacity-80">{t.weatherLoading}</span>
      </section>
    );
  }
  const H = vi ? 'C' : 'H';
  const L = vi ? 'T' : 'L';
  const label = wxLabel(weather.code, lang);
  const city = (
    <div className="flex items-center gap-1 text-[15px] font-semibold leading-tight min-w-0">
      <span className="truncate">{weather.place || (vi ? 'Vị trí của tôi' : 'My Location')}</span>
      {weather.gps && <Arrow />}
    </div>
  );
  const aria = [weather.place, `${weather.temp}°`, label, `${H} ${weather.hi}° ${L} ${weather.lo}°`].filter(Boolean).join(', ');

  // XS: short tile — city, big temperature with the symbol, condition and H/L on one line.
  if (size === 'xs') {
    return (
      <section data-weather="xs" {...tap} className={`${shell} flex flex-col justify-between gap-1`} style={style} aria-label={aria}>
        <WxFx code={weather.code} day={weather.isDay} />
        {city}
        <div className="flex items-center justify-between gap-2">
          <div className="font-display text-[40px] leading-none font-light tracking-tight tabular-nums">{weather.temp}°</div>
          <WxIcon code={weather.code} day={weather.isDay} size={26} />
        </div>
        <div className="text-[12.5px] font-semibold opacity-85 truncate tabular-nums">
          {label}
          {weather.hi != null && ` · ${H}:${weather.hi}° ${L}:${weather.lo}°`}
        </div>
      </section>
    );
  }

  if (size === 'sm') {
    return (
      <section data-weather="sm" {...tap} className={`${shell} aspect-square flex flex-col`} style={style} aria-label={aria}>
        <WxFx code={weather.code} day={weather.isDay} />
        <div className="flex items-start justify-between gap-1.5">
          <div className="min-w-0 flex-1">{city}</div>
          <WxIcon code={weather.code} day={weather.isDay} size={20} />
        </div>
        <div className="flex items-start justify-between">
          <div className="font-display text-[44px] leading-none font-light tracking-tight tabular-nums">{weather.temp}°</div>
          {weather.hi != null && (
            <div className="text-[13px] font-semibold leading-[1.3] text-right tabular-nums mt-1">
              <div>↑{weather.hi}°</div>
              <div className="opacity-80">↓{weather.lo}°</div>
            </div>
          )}
        </div>
        <div className="mt-auto">
          <div className="text-[13px] font-semibold truncate">{label}</div>
          <div className="text-[12px] opacity-80 truncate tabular-nums">
            {weather.feels != null && weather.feels !== weather.temp ? `${vi ? 'Cảm giác' : 'Feels'} ${weather.feels}°` : `${vi ? 'Độ ẩm' : 'Humidity'} ${weather.humidity}%`}
          </div>
        </div>
      </section>
    );
  }

  const hours = (weather.hours || []).slice(0, 6);
  const hourly = hours.length > 0 && (
    <div className="grid grid-cols-6 gap-1 pt-2.5 mt-2.5 border-t border-white/25">
      {hours.map((h, i) => (
        <div key={h.t} className="flex flex-col items-center gap-1 min-w-0">
          <span className="text-[12px] font-semibold opacity-85">{hourLabel(h, i, lang, use24h)}</span>
          <span className="h-[24px] flex items-center">
            <WxIcon code={h.code} day={h.day} size={22} />
          </span>
          <span className="text-[14px] font-semibold tabular-nums">{h.temp}°</span>
        </div>
      ))}
    </div>
  );
  const head = (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        {city}
        <div className="font-display text-[44px] leading-[1.05] font-light tracking-tight tabular-nums">{weather.temp}°</div>
      </div>
      <div className="flex flex-col items-end text-right shrink-0 pt-0.5">
        <WxIcon code={weather.code} day={weather.isDay} size={24} />
        <div className="mt-1.5 text-[13.5px] font-semibold">{label}</div>
        {weather.hi != null && (
          <div className="text-[13.5px] font-semibold tabular-nums">
            {H}:{weather.hi}° {L}:{weather.lo}°
          </div>
        )}
      </div>
    </div>
  );

  // M, "week": the iOS Forecast layout on top, the coming days below.
  if (size === 'md' && variant === 'week') {
    const days = (weather.days || []).slice(0, 6);
    const fmt = new Intl.DateTimeFormat(vi ? 'vi-VN' : 'en-US', { weekday: 'short' });
    return (
      <section data-weather="md-week" {...tap} className={shell} style={style} aria-label={aria}>
        <WxFx code={weather.code} day={weather.isDay} />
        <div className="flex items-start justify-between gap-3">
          <div className="shrink-0 max-w-[55%]">
            {city}
            <div className="font-display text-[46px] leading-[1.02] font-light tracking-tight tabular-nums">{weather.temp}°</div>
          </div>
          <div className="flex-1 flex flex-col items-end text-right min-w-0 pt-0.5">
            <WxIcon code={weather.code} day={weather.isDay} size={24} />
            <div className="mt-2 text-[13.5px] font-semibold leading-snug line-clamp-2">{summary(weather, lang)}</div>
          </div>
        </div>
        <div className="text-[13px] font-semibold mt-1.5">{vi ? 'Dự báo trong tuần' : 'This Week'}</div>
        <div className="grid grid-cols-6 gap-1 pt-2 mt-1.5 border-t border-dashed border-white/30">
          {days.map((d, i) => {
            const [y, m, dd] = d.date.split('-').map(Number);
            const name = i === 0 ? (vi ? 'Nay' : 'Today') : fmt.format(new Date(y, m - 1, dd));
            return (
              <div key={d.date} className="flex flex-col items-center gap-1 min-w-0">
                <span className={`text-[12px] font-semibold truncate ${i === 0 ? '' : 'opacity-85'}`}>{name.charAt(0).toUpperCase() + name.slice(1)}</span>
                <span className="h-[24px] flex items-center">
                  <WxIcon code={d.code} size={22} />
                </span>
                <span className="text-[13.5px] font-semibold tabular-nums leading-none">{d.hi}°</span>
                <span className="text-[12px] font-semibold tabular-nums opacity-65 leading-none">{d.lo}°</span>
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  if (size !== 'lg') {
    return (
      <section data-weather="md" {...tap} className={shell} style={style} aria-label={aria}>
        <WxFx code={weather.code} day={weather.isDay} />
        {head}
        {hourly}
      </section>
    );
  }

  // L: + the next 5 days with temperature range bars.
  const days = (weather.days || []).slice(0, 5);
  const min = Math.min(...days.map((d) => d.lo));
  const max = Math.max(...days.map((d) => d.hi));
  const span = Math.max(1, max - min);
  const fmt = new Intl.DateTimeFormat(vi ? 'vi-VN' : 'en-US', { weekday: 'short' });
  return (
    <section data-weather="lg" {...tap} className={shell} style={style} aria-label={aria}>
      <WxFx code={weather.code} day={weather.isDay} />
      {head}
      {hourly}
      <ul className="mt-2.5 pt-2 border-t border-white/25 space-y-1.5">
        {days.map((d, i) => {
          const [y, m, dd] = d.date.split('-').map(Number);
          const name = i === 0 ? (vi ? 'Hôm nay' : 'Today') : fmt.format(new Date(y, m - 1, dd));
          return (
            <li key={d.date} className="grid grid-cols-[4.2rem_1.8rem_2rem_1fr_2rem] items-center gap-2 text-[14px] font-semibold tabular-nums">
              <span className="truncate">{name.charAt(0).toUpperCase() + name.slice(1)}</span>
              <WxIcon code={d.code} size={20} />
              <span className="text-right opacity-70">{d.lo}°</span>
              <span className="h-[5px] rounded-full bg-black/20 relative overflow-hidden">
                <span
                  className="absolute inset-y-0 rounded-full"
                  style={{ left: `${((d.lo - min) / span) * 100}%`, right: `${((max - d.hi) / span) * 100}%`, background: 'linear-gradient(90deg,#7dd3fc,#fde047,#fb923c)' }}
                />
              </span>
              <span>{d.hi}°</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default function WeatherWidget({ size, variant, settings, t, onFix, ready, onOpen }) {
  const weather = useWeather(settings, onFix, ready);
  if (settings.weatherEnabled === false) {
    return (
      <section className="h-full p-3.5 text-white text-[13px] flex items-center" style={{ borderRadius: 'var(--radius-card)', background: 'linear-gradient(170deg,#334155,#475569)' }}>
        {t.weatherOff}
      </section>
    );
  }
  return <WeatherCard weather={weather} size={size} variant={variant} lang={settings.lang} use24h={settings.use24h} t={t} onOpen={onOpen} />;
}
