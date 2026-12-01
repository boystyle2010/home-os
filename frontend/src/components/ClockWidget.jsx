import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Cloud, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Droplets, MapPin, Sun } from 'lucide-react';

function formatDate(now, format, lang) {
  const locale = lang === 'vi' ? 'vi-VN' : 'en-US';
  const pad = (n) => String(n).padStart(2, '0');
  if (format === 'dmy') return `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`;
  if (format === 'mdy') return `${pad(now.getMonth() + 1)}/${pad(now.getDate())}/${now.getFullYear()}`;
  const text = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' }).format(now);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// WMO weather codes → icon + label
function weatherInfo(code, lang) {
  const vi = lang === 'vi';
  if (code === 0) return { Icon: Sun, kind: 'sun', label: vi ? 'Trời quang' : 'Clear' };
  if (code <= 3) return { Icon: CloudSun, kind: 'cloud', label: vi ? 'Ít mây' : 'Partly cloudy' };
  if (code === 45 || code === 48) return { Icon: CloudFog, kind: 'cloud', label: vi ? 'Sương mù' : 'Fog' };
  if (code >= 95) return { Icon: CloudLightning, kind: 'storm', label: vi ? 'Giông' : 'Thunderstorm' };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { Icon: CloudSnow, kind: 'snow', label: vi ? 'Tuyết' : 'Snow' };
  if (code >= 51) return { Icon: CloudRain, kind: 'rain', label: vi ? 'Có mưa' : 'Rain' };
  return { Icon: Cloud, kind: 'cloud', label: vi ? 'Nhiều mây' : 'Cloudy' };
}

function readCache(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null');
  } catch {
    return null;
  }
}
function writeCache(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage unavailable
  }
}

// Location from the device's time zone (e.g. "America/Denver" → Denver), used
// when GPS isn't available — browsers only allow geolocation over HTTPS, so a
// home-screen app opened via http://<lan-ip> never gets a position.
async function timezoneLocation(lang) {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  if (!tz.includes('/')) return null;
  const cached = readCache('homeos_tz_geo');
  if (cached && cached.tz === tz && cached.lang === lang) return cached;
  // Some engines report legacy zone names; map them to today's city names.
  const legacy = { Saigon: 'Ho Chi Minh City', Calcutta: 'Kolkata', Katmandu: 'Kathmandu', Rangoon: 'Yangon', Kiev: 'Kyiv', Ulan_Bator: 'Ulaanbaatar' };
  const last = tz.split('/').pop();
  const city = (legacy[last] || last).replace(/_/g, ' ');
  const r = await fetch(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&format=json&language=${lang === 'vi' ? 'vi' : 'en'}`
  );
  const d = await r.json();
  const hit = d?.results?.[0];
  if (!hit) return null;
  const loc = { tz, lang, lat: hit.latitude, lon: hit.longitude, name: hit.name };
  writeCache('homeos_tz_geo', loc);
  return loc;
}

// City name for a GPS position (keyless reverse geocoding). Cached per ~1 km
// cell so moving around the house never refetches.
async function placeName(lat, lon, lang) {
  const key = `${lat.toFixed(2)},${lon.toFixed(2)},${lang}`;
  const cached = readCache('homeos_gps_place');
  if (cached && cached.key === key) return cached.name;
  const r = await fetch(
    `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=${lang === 'vi' ? 'vi' : 'en'}`
  );
  const d = await r.json();
  const name = d?.city || d?.locality || d?.principalSubdivision || '';
  if (name) writeCache('homeos_gps_place', { key, name });
  return name;
}

// "Hà Nội, Hanoi, Vietnam" (a city picked in Settings) → "Hà Nội".
// Administrative prefixes ("Thành phố Hồ Chí Minh", "City of London") are dropped.
const shortPlace = (name) =>
  (name || '')
    .split(',')[0]
    .trim()
    .replace(/^(Thành phố|Thị xã|Tỉnh|Quận|Huyện|City of)\s+/i, '');

// Weather from Open-Meteo (no key). Location: the city chosen in Settings,
// else the device location, else the device's time zone.
function useWeather({ weatherEnabled = true, weatherUnit = 'c', weatherCity = null, lang = 'vi' }) {
  const [weather, setWeather] = useState(null);
  const lat = weatherCity?.lat;
  const lon = weatherCity?.lon;
  const cityName = weatherCity?.name;
  useEffect(() => {
    if (!weatherEnabled) {
      setWeather(null);
      return undefined;
    }
    let cancelled = false;
    const fetchWeather = (la, lo, place) => {
      fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${la}&longitude=${lo}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&forecast_days=1&timezone=auto&temperature_unit=${
          weatherUnit === 'f' ? 'fahrenheit' : 'celsius'
        }`
      )
        .then((r) => r.json())
        .then(async (d) => {
          if (cancelled || !d?.current) return;
          const round = (v) => (v != null ? Math.round(v) : null);
          const base = {
            temp: Math.round(d.current.temperature_2m),
            code: d.current.weather_code,
            feels: round(d.current.apparent_temperature),
            humidity: round(d.current.relative_humidity_2m),
            hi: round(d.daily?.temperature_2m_max?.[0]),
            lo: round(d.daily?.temperature_2m_min?.[0]),
          };
          const name = typeof place === 'function' ? await place().catch(() => '') : place;
          if (!cancelled) setWeather({ ...base, place: shortPlace(name) });
        })
        .catch(() => {});
    };
    const byTimezone = () =>
      timezoneLocation(lang)
        .then((loc) => {
          if (loc && !cancelled) fetchWeather(loc.lat, loc.lon, loc.name);
        })
        .catch(() => {});
    const load = () => {
      if (lat != null && lon != null) {
        fetchWeather(lat, lon, cityName);
      } else if (window.isSecureContext && navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const { latitude, longitude } = pos.coords;
            // GPS city name, else the time-zone city as a rough label.
            fetchWeather(latitude, longitude, () =>
              placeName(latitude, longitude, lang).catch(() => '').then((n) => n || timezoneLocation(lang).then((l) => l?.name || ''))
            );
          },
          byTimezone,
          { timeout: 5000, maximumAge: 30 * 60 * 1000 }
        );
      } else {
        byTimezone();
      }
    };
    load();
    const timer = setInterval(() => !document.hidden && load(), 30 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [weatherEnabled, weatherUnit, lat, lon, cityName, lang]);
  return weather;
}

// Horizontal distance from an element's box edge to the first ink pixel of its
// first character (the glyph's left side bearing), measured with canvas in the
// element's own font. Big display digits have a much larger bearing than the
// small date text, so equal box edges look misaligned.
let measureCtx = null;
function inkOffset(el) {
  if (!el) return 0;
  const text = (el.textContent || '').trim();
  if (!text) return 0;
  const cs = getComputedStyle(el);
  measureCtx = measureCtx || document.createElement('canvas').getContext('2d');
  const stretch = { '50%': 'ultra-condensed', '62.5%': 'extra-condensed', '75%': 'condensed', '87.5%': 'semi-condensed' }[cs.fontStretch] || 'normal';
  measureCtx.font = `${cs.fontStyle} ${cs.fontWeight} ${stretch} ${cs.fontSize} ${cs.fontFamily}`;
  if ('fontStretch' in measureCtx) measureCtx.fontStretch = stretch;
  const m = measureCtx.measureText(text[0]);
  return -m.actualBoundingBoxLeft; // > 0: ink starts to the right of the box edge
}

export default function ClockWidget({ settings, isLight, wide = false }) {
  const [now, setNow] = useState(() => new Date());
  const weather = useWeather(settings);
  const dateRef = useRef(null);
  const faceRef = useRef(null);
  const [inkShift, setInkShift] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const rawHours = now.getHours();
  const displayHours = settings.use24h ? rawHours : rawHours % 12 || 12;
  const hh = String(displayHours).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  // The colon dims on odd seconds; driven by the real clock so it never drifts.
  const colon = (cls = '') => (
    <span className={`clock-colon ${cls}`} data-off={now.getSeconds() % 2 === 1} aria-hidden>
      :
    </span>
  );
  const ampm = settings.use24h ? '' : rawHours >= 12 ? 'PM' : 'AM';
  const dateText = formatDate(now, settings.dateFormat, settings.lang);
  const wx = weather ? weatherInfo(weather.code, settings.lang) : null;

  // Align the ink of the big digits with the ink of the date line.
  const firstDigit = hh[0];
  useLayoutEffect(() => {
    if (settings.clockStyle === 'flip' || settings.clockStyle === 'analog' || settings.clockStyle === 'compact') {
      setInkShift(0);
      return undefined;
    }
    let alive = true;
    const measure = () => alive && setInkShift(Math.round((inkOffset(faceRef.current) - inkOffset(dateRef.current)) * 10) / 10);
    measure();
    document.fonts?.ready.then(measure);
    window.addEventListener('resize', measure);
    return () => {
      alive = false;
      window.removeEventListener('resize', measure);
    };
  }, [firstDigit, dateText, settings.clockStyle, settings.fontScale, wide, settings.showSeconds, ampm]);

  const metaLine = (
    <div className="flex items-center gap-2.5 text-[15px] font-medium opacity-80 min-w-0">
      <span className="truncate">{dateText}</span>
      {wx && (
        <span className="flex items-center gap-1.5 shrink-0" title={wx.label}>
          <span className="w-1 h-1 rounded-full bg-current opacity-50" aria-hidden />
          <wx.Icon size={16} strokeWidth={2} className={`wx-anim wx-${wx.kind}`} aria-hidden />
          <span className="tabular-nums">{weather.temp}°</span>
          <span className="hidden sm:inline opacity-70">{wx.label}</span>
          {weather.place && <span className="hidden md:inline opacity-70">· {weather.place}</span>}
        </span>
      )}
    </div>
  );

  if (settings.clockStyle === 'compact') {
    return (
      <section data-clock className="pt-1 self-center" aria-label="Clock">
        <div className={`flex items-center gap-3 ${wide ? 'justify-start gap-5' : 'justify-between'}`}>
          <div className="font-display text-3xl font-semibold tracking-tight shrink-0">
            {hh}
            {colon()}
            {mm}
            {ampm && <span className="text-sm font-sans font-medium ml-1 opacity-60">{ampm}</span>}
          </div>
          {metaLine}
        </div>
      </section>
    );
  }

  if (settings.clockStyle === 'analog') {
    const secDeg = now.getSeconds() * 6;
    const minDeg = now.getMinutes() * 6 + now.getSeconds() * 0.1;
    const hourDeg = (rawHours % 12) * 30 + now.getMinutes() * 0.5;
    return (
      <section data-clock className="flex items-center gap-5 pt-1" aria-label="Clock">
        <svg viewBox="0 0 100 100" className="w-[108px] h-[108px] shrink-0" aria-hidden>
          <circle cx="50" cy="50" r="47" fill={isLight ? 'rgba(255,255,255,0.6)' : 'rgba(255,255,255,0.06)'} stroke="currentColor" strokeOpacity="0.15" strokeWidth="1.5" />
          {Array.from({ length: 12 }).map((_, i) => (
            <line key={i} x1="50" y1="8" x2="50" y2={i % 3 === 0 ? 15 : 12} stroke="currentColor" strokeOpacity={i % 3 === 0 ? 0.7 : 0.3} strokeWidth={i % 3 === 0 ? 2.4 : 1.4} strokeLinecap="round" transform={`rotate(${i * 30} 50 50)`} />
          ))}
          <line x1="50" y1="50" x2="50" y2="27" stroke="currentColor" strokeWidth="4" strokeLinecap="round" transform={`rotate(${hourDeg} 50 50)`} />
          <line x1="50" y1="50" x2="50" y2="15" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" transform={`rotate(${minDeg} 50 50)`} />
          {settings.showSeconds && (
            <line x1="50" y1="58" x2="50" y2="12" stroke={settings.accent} strokeWidth="1.4" strokeLinecap="round" transform={`rotate(${secDeg} 50 50)`} />
          )}
          <circle cx="50" cy="50" r="3.2" fill={settings.accent} />
        </svg>
        <div className="min-w-0 space-y-1">
          <div className="font-display text-5xl font-semibold tracking-tight leading-none">
            {hh}
            {colon()}
            {mm}
            {ampm && <span className="text-base font-sans font-medium ml-1.5 opacity-60">{ampm}</span>}
          </div>
          <div className="text-[15px] font-medium opacity-80">{dateText}</div>
          {weather?.place && (
            <div className="flex items-center gap-1 text-[13px] font-medium opacity-65">
              <MapPin size={13} aria-hidden />
              {weather.place}
            </div>
          )}
          {wx && (
            <div className="flex items-center gap-1.5 text-[14px] font-medium opacity-75" title={wx.label}>
              <wx.Icon size={16} strokeWidth={2} className={`wx-anim wx-${wx.kind}`} aria-hidden />
              <span className="tabular-nums">{weather.temp}°</span>
              <span className="opacity-80">{wx.label}</span>
              {weather.hi != null && (
                <span className="opacity-60 tabular-nums">
                  · {settings.lang === 'vi' ? 'C' : 'H'} {weather.hi}° {settings.lang === 'vi' ? 'T' : 'L'} {weather.lo}°
                </span>
              )}
            </div>
          )}
        </div>
      </section>
    );
  }

  const tile = isLight ? 'bg-white/70 shadow-sm' : 'bg-white/[0.07] ring-1 ring-white/10';

  const vi = settings.lang === 'vi';
  // Seconds or AM/PM make the clock wider: shrink the clock and use a compact weather block.
  const crowded = settings.showSeconds || !!ampm;

  // Feels-like (only when it differs) and humidity.
  const feels = weather?.feels != null && weather.feels !== weather.temp ? `${vi ? 'Cảm giác' : 'Feels'} ${weather.feels}°` : '';
  const humidity = weather?.humidity != null ? `${vi ? 'Độ ẩm' : 'Humidity'} ${weather.humidity}%` : '';
  const extras = [feels, humidity].filter(Boolean);

  // Weather block that sits to the right of the clock.
  const weatherBlock = wx && (
    <div className={`shrink-0 pb-1 min-w-0 ${wide ? 'text-left pl-6 border-l' : 'text-right'}`} style={wide ? { borderColor: isLight ? 'rgba(15,23,42,0.12)' : 'rgba(255,255,255,0.14)' } : undefined} aria-label={[weather.place, wx.label, `${weather.temp}°`].filter(Boolean).join(', ')}>
      {weather.place && (
        <div className={`mb-1.5 flex items-center gap-1 text-[13px] font-semibold opacity-80 max-w-[220px] ${wide ? 'justify-start' : 'justify-end'}`}>
          <MapPin size={13} className="shrink-0" aria-hidden />
          <span className="truncate">{weather.place}</span>
        </div>
      )}
      <div className={`flex items-center gap-1.5 ${wide ? 'justify-start' : 'justify-end'}`}>
        <wx.Icon
          strokeWidth={1.8}
          className={`wx-anim wx-${wx.kind} opacity-90 shrink-0 ${crowded ? 'w-[22px] h-[22px]' : 'w-[30px] h-[30px] @max-[350px]:w-6 @max-[350px]:h-6'}`}
          aria-hidden
        />
        <span
          className={`font-display leading-none font-medium tabular-nums tracking-tight ${
            crowded ? 'text-[32px]' : 'text-[44px] @max-[350px]:text-[36px]'
          }`}
        >
          {weather.temp}°
        </span>
      </div>
      {!crowded && (
        <div className="mt-1.5 text-[13px] font-medium opacity-75 truncate @max-[300px]:hidden">{wx.label}</div>
      )}
      {weather.hi != null && (
        <div className={`text-[12.5px] opacity-55 tabular-nums whitespace-nowrap ${crowded ? 'mt-1' : ''}`}>
          {vi ? 'C' : 'H'} {weather.hi}° · {vi ? 'T' : 'L'} {weather.lo}°
        </div>
      )}
      {extras.length > 0 && <div className="mt-0.5 text-[12.5px] opacity-55 tabular-nums whitespace-nowrap">{extras.join(' · ')}</div>}
    </div>
  );

  // Short landscape phones get a smaller clock so clock + weather fit side by side.
  const clockSize = crowded
    ? 'text-[80px] @max-[350px]:text-[66px] @min-[520px]:text-[112px] [@media(max-height:500px)]:text-[64px]'
    : 'text-[104px] @max-[350px]:text-[86px] @min-[520px]:text-[128px] [@media(max-height:500px)]:text-[84px]';

  const hiLo = weather?.hi != null ? `${vi ? 'C' : 'H'} ${weather.hi}° · ${vi ? 'T' : 'L'} ${weather.lo}°` : '';
  const clockFace = (
    settings.clockStyle === 'flip' ? (
          <div
            className={`flex items-center gap-1.5 font-display leading-none font-semibold tabular-nums pt-2 min-w-0 ${
              crowded ? 'text-[44px] @max-[350px]:text-[38px]' : 'text-[60px] @max-[350px]:text-[50px]'
            }`}
          >
            <span className={`px-2.5 pt-2 pb-1.5 rounded-2xl ${tile}`}>{hh}</span>
            {colon('opacity-40 text-[0.75em]')}
            <span className={`px-2.5 pt-2 pb-1.5 rounded-2xl ${tile}`}>{mm}</span>
            {settings.showSeconds && (
              <span className={`px-2 pt-1.5 pb-1 rounded-xl text-[0.5em] ml-0.5 ${tile}`}>{ss}</span>
            )}
            {ampm && <span className="text-[14px] font-sans font-semibold ml-0.5 opacity-60">{ampm}</span>}
          </div>
        ) : (
          <div
            ref={faceRef}
            style={inkShift ? { marginLeft: `${-inkShift}px` } : undefined}
            className={`font-display leading-[0.88] tracking-[-0.035em] tabular-nums whitespace-nowrap ${clockSize} ${
              settings.clockStyle === 'bold' ? 'font-extrabold' : 'font-light'
            }`}
          >
            {hh}
            {colon('opacity-45')}
            {mm}
            {(settings.showSeconds || ampm) && (
              // Seconds over AM/PM in one small column, top-aligned with the digits.
              <span className="inline-flex flex-col items-start align-top ml-[0.08em] mt-[0.08em] tracking-normal leading-[1.05]">
                {settings.showSeconds && <span className="text-[0.34em] font-normal opacity-55 tabular-nums">{ss}</span>}
                {ampm && <span className="text-[0.17em] font-sans font-semibold opacity-60 mt-[0.15em]">{ampm}</span>}
              </span>
            )}
          </div>
        )
  );

  if (wide) {
    // Wide screens: date above, weather beside the clock behind a divider.
    return (
      <section data-clock className="@container pt-1 space-y-1" aria-label="Clock">
        <div ref={dateRef} className="text-[15px] font-medium opacity-80 truncate">{dateText}</div>
        <div className="flex items-end justify-start gap-6">
          {clockFace}
          {weatherBlock}
        </div>
      </section>
    );
  }

  // Phones: the date on its own line, then the clock with a weather column
  // beside it, bottom-aligned with the digits:
  //   Thứ Tư, 2 tháng 12
  //                     ⛅ 31°
  //   04:24          📍 Hồ Chí Minh
  //                Ít mây · 33°/25°
  //                 💧 72% · ~35°
  return (
    <section
      data-clock
      className="@container pt-1"
      aria-label={wx ? [dateText, weather.place, wx.label, `${weather.temp}°`].filter(Boolean).join(', ') : dateText}
    >
      <div ref={dateRef} className="text-[15px] font-medium opacity-80 truncate">{dateText}</div>
      <div className="mt-1 flex items-end justify-between gap-3">
        {clockFace}
        {wx && (
          <div data-wx className="min-w-0 flex flex-col items-end text-right pb-[0.3rem]">
            <div className="flex items-center gap-1.5">
              <wx.Icon
                strokeWidth={1.8}
                className={`wx-anim wx-${wx.kind} opacity-90 shrink-0 ${crowded ? 'w-5 h-5' : 'w-6 h-6 @max-[350px]:w-5 @max-[350px]:h-5'}`}
                aria-hidden
              />
              <span
                className={`font-display leading-none font-medium tabular-nums tracking-tight ${
                  crowded ? 'text-[28px]' : 'text-[34px] @max-[350px]:text-[30px]'
                }`}
              >
                {weather.temp}°
              </span>
            </div>
            {weather.place && (
              <div data-wx-place className="mt-1.5 max-w-full flex items-center gap-1 text-[13px] font-semibold opacity-85">
                <MapPin size={12} className="shrink-0" aria-hidden />
                <span className="truncate">{weather.place}</span>
              </div>
            )}
            <div className="mt-0.5 max-w-full text-[12.5px] font-medium opacity-60 truncate tabular-nums">
              {wx.label}
              {weather.hi != null && ` · ${weather.hi}°/${weather.lo}°`}
            </div>
            {(weather.humidity != null || feels) && !crowded && (
              <div data-wx-details className="mt-0.5 flex items-center gap-1 text-[12.5px] font-medium opacity-60 tabular-nums whitespace-nowrap @max-[330px]:hidden">
                {weather.humidity != null && (
                  <>
                    <Droplets size={11} aria-hidden />
                    {weather.humidity}%
                  </>
                )}
                {weather.humidity != null && feels && <span aria-hidden>·</span>}
                {feels && <span>{vi ? 'Cảm giác' : 'Feels'} {weather.feels}°</span>}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
