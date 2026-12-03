// Weather for the clock widget (Open-Meteo, no key).
//
// Why this is more careful than a plain fetch:
// - The last result is kept per device and shown at once, so the weather never
//   "disappears" while a new one loads or when a request fails (flaky Wi-Fi,
//   iOS resuming the home-screen app, Cloudflare hiccups). Failed loads retry
//   with back-off, and the weather refreshes when the app comes back to the front.
// - GPS: iOS home-screen apps often forget a granted location permission, so
//   asking on every load means a prompt every time. The position is remembered
//   (on this device and in the Home OS settings, so the LAN address — plain
//   http, where browsers never give a position — uses it too). The browser is
//   only asked when Home OS has no position yet, or silently when the
//   permission is still "granted". "Update location" in Settings asks on purpose.
import { useEffect, useRef, useState } from 'react';

const WX_KEY = 'homeos_weather2'; // v2: more fields for the Weather app
const GPS_KEY = 'homeos_gps';
const ASKED_KEY = 'homeos_gps_asked';
const FRESH_MS = 20 * 60 * 1000; // refetch after
const KEEP_MS = 12 * 60 * 60 * 1000; // show a cached result up to
const GPS_REFRESH_MS = 3 * 60 * 60 * 1000;
const ASK_AGAIN_MS = 7 * 24 * 60 * 60 * 1000;

function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null');
  } catch {
    return null;
  }
}
function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage unavailable
  }
}

async function getJSON(url, ms = 9000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}

// "Hà Nội, Hanoi, Vietnam" → "Hà Nội"; administrative prefixes dropped.
export const shortPlace = (name) =>
  (name || '')
    .split(',')[0]
    .trim()
    .replace(/^(Thành phố|Thị xã|Tỉnh|Quận|Huyện|City of)\s+/i, '');

// Location from the device time zone ("America/Denver" → Denver).
async function timezoneLocation(lang) {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  if (!tz.includes('/')) return null;
  const cached = read('homeos_tz_geo');
  if (cached && cached.tz === tz && cached.lang === lang) return cached;
  const legacy = { Saigon: 'Ho Chi Minh City', Calcutta: 'Kolkata', Katmandu: 'Kathmandu', Rangoon: 'Yangon', Kiev: 'Kyiv', Ulan_Bator: 'Ulaanbaatar' };
  const last = tz.split('/').pop();
  const city = (legacy[last] || last).replace(/_/g, ' ');
  const d = await getJSON(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&format=json&language=${lang === 'vi' ? 'vi' : 'en'}`
  );
  const hit = d?.results?.[0];
  if (!hit) return null;
  const loc = { tz, lang, lat: hit.latitude, lon: hit.longitude, name: hit.name };
  write('homeos_tz_geo', loc);
  return loc;
}

// City name for a GPS position (keyless reverse geocoding), cached per ~1 km.
async function placeName(lat, lon, lang) {
  const key = `${lat.toFixed(2)},${lon.toFixed(2)},${lang}`;
  const cached = read('homeos_gps_place');
  if (cached && cached.key === key) return cached.name;
  const d = await getJSON(
    `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=${lang === 'vi' ? 'vi' : 'en'}`
  );
  const name = d?.city || d?.locality || d?.principalSubdivision || '';
  if (name) write('homeos_gps_place', { key, name });
  return name;
}

function position(timeout) {
  return new Promise((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude, at: Date.now() }),
      reject,
      { timeout, maximumAge: GPS_REFRESH_MS, enableHighAccuracy: false }
    )
  );
}

async function permissionState() {
  try {
    const st = await navigator.permissions?.query({ name: 'geolocation' });
    return st?.state || 'unknown';
  } catch {
    return 'unknown';
  }
}

export const canUseGps = () => typeof window !== 'undefined' && window.isSecureContext && !!navigator.geolocation;

// Asks the browser for the position now (Settings → "Update location").
export async function locateNow(lang) {
  if (!canUseGps()) throw new Error('insecure');
  write(ASKED_KEY, Date.now());
  const pos = await position(15000);
  const name = await placeName(pos.lat, pos.lon, lang).catch(() => '');
  const fix = { ...pos, name };
  write(GPS_KEY, fix);
  return fix;
}

// Best known device position: this device's cache or the one shared through
// the Home OS settings (newest wins).
function knownFix(shared) {
  const local = read(GPS_KEY);
  const list = [local, shared].filter((f) => f && Number.isFinite(f.lat) && Number.isFinite(f.lon));
  list.sort((a, b) => (b.at || 0) - (a.at || 0));
  return list[0] || null;
}

async function deviceLocation(lang, shared) {
  const known = knownFix(shared);
  if (canUseGps()) {
    const state = await permissionState();
    const stale = !known || Date.now() - (known.at || 0) > GPS_REFRESH_MS;
    const askedRecently = Date.now() - (read(ASKED_KEY) || 0) < ASK_AGAIN_MS;
    // Ask only when allowed without a prompt, or when there is no position at all
    // (and we didn't ask in the last week).
    const mayAsk = state === 'granted' ? stale : state !== 'denied' && !known && !askedRecently;
    if (mayAsk) {
      if (state !== 'granted') write(ASKED_KEY, Date.now());
      try {
        const pos = await position(8000);
        const name = await placeName(pos.lat, pos.lon, lang).catch(() => '');
        const fix = { ...pos, name };
        write(GPS_KEY, fix);
        return { ...fix, fresh: true };
      } catch {
        // denied / timed out: fall through to what we know
      }
    }
  }
  if (known) {
    const name = known.name || (await placeName(known.lat, known.lon, lang).catch(() => ''));
    return { ...known, name };
  }
  return null;
}

// Device-copy key for a saved place in the Weather app.
export const placeStore = (p) => `homeos_wx_${Number(p.lat).toFixed(2)},${Number(p.lon).toFixed(2)}`;

// "Hà Nội, Hanoi, Vietnam" style label for a geocoding result.
export const placeLabel = (r) => [r.name, r.admin1, r.country].filter(Boolean).join(', ');

// Place search: through the Home OS server (cached), straight to Open-Meteo if it can't help.
export async function searchPlaces(q, lang, signal) {
  const l = lang === 'vi' ? 'vi' : 'en';
  const get = async (url) => {
    const r = await fetch(url, { signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  };
  const d = await get(`/api/weather/search?q=${encodeURIComponent(q)}&lang=${l}`).catch((e) => {
    if (e?.name === 'AbortError') throw e;
    return get(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=8&language=${l}&format=json`);
  });
  return d?.results || [];
}

// Hook: { temp, code, feels, humidity, hi, lo, place, hours: [{t, temp, code}] } or null.
// `store` keeps a separate device copy (the Weather app's other places use their own).
export function useWeather({ weatherEnabled = true, weatherUnit = 'c', weatherCity = null, weatherFix = null, lang = 'vi' }, onFix, ready = true, store = WX_KEY) {
  const [weather, setWeather] = useState(() => {
    const c = read(store);
    return c && c.unit === weatherUnit && Date.now() - c.at < KEEP_MS ? c.data : null;
  });
  const onFixRef = useRef(onFix);
  onFixRef.current = onFix;
  const sharedRef = useRef(weatherFix);
  sharedRef.current = weatherFix;
  const lat = weatherCity?.lat;
  const lon = weatherCity?.lon;
  const cityName = weatherCity?.name;

  useEffect(() => {
    if (!weatherEnabled) {
      setWeather(null);
      return undefined;
    }
    // Wait for the saved settings (they hold the shared position) before asking for GPS.
    if (!ready) return undefined;
    let alive = true;
    let retryTimer = null;
    let failures = 0;
    let busy = false;

    const where = async () => {
      if (lat != null && lon != null) return { lat, lon, name: cityName, key: 'city' };
      const dev = await deviceLocation(lang, sharedRef.current).catch(() => null);
      if (dev) {
        if (dev.fresh) onFixRef.current?.({ lat: dev.lat, lon: dev.lon, name: dev.name || '', at: dev.at });
        return { ...dev, key: 'gps' };
      }
      const tz = await timezoneLocation(lang);
      return tz ? { ...tz, key: 'tz' } : null;
    };

    const load = async (force = false) => {
      if (busy) return;
      const cached = read(store);
      const wanted = lat != null ? `city:${lat},${lon}` : null;
      const sameSource = cached && (wanted ? cached.src === wanted : !String(cached.src).startsWith('city:'));
      if (!force && sameSource && cached.unit === weatherUnit && Date.now() - cached.at < FRESH_MS) {
        setWeather(cached.data);
        return;
      }
      busy = true;
      try {
        const loc = await where();
        if (!loc) throw new Error('no location');
        // Through the Home OS server first (cached there, same data on LAN and Cloudflare);
        // straight to Open-Meteo if the server can't help.
        const f = weatherUnit === 'f';
        const d = await getJSON(`/api/weather?lat=${loc.lat}&lon=${loc.lon}&unit=${f ? 'f' : 'c'}`).catch(() =>
          getJSON(
            `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}` +
              '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day,wind_speed_10m,wind_direction_10m,wind_gusts_10m,precipitation,surface_pressure' +
              '&hourly=temperature_2m,weather_code,is_day,precipitation_probability,precipitation,wind_speed_10m,visibility,dew_point_2m' +
              '&daily=temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max,precipitation_sum,uv_index_max,sunrise,sunset' +
              `&forecast_days=10&timezone=auto${f ? '&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch' : ''}`
          )
        );
        if (!d?.current) throw new Error('bad answer');
        const round = (v) => (v != null ? Math.round(v) : null);
        // Next hours, starting with the current one.
        const hours = [];
        const times = d.hourly?.time || [];
        const nowHour = (d.current.time || '').slice(0, 13);
        const start = Math.max(0, times.findIndex((x) => x.slice(0, 13) === nowHour));
        for (let i = start; i < times.length && hours.length < 25; i++) {
          hours.push({
            t: times[i].slice(11, 16),
            temp: round(d.hourly.temperature_2m[i]),
            code: d.hourly.weather_code[i],
            day: d.hourly.is_day ? d.hourly.is_day[i] !== 0 : true,
            rain: round(d.hourly.precipitation_probability?.[i]),
            wind: round(d.hourly.wind_speed_10m?.[i]),
          });
        }
        const days = (d.daily?.time || []).map((date, i) => ({
          date,
          hi: round(d.daily.temperature_2m_max[i]),
          lo: round(d.daily.temperature_2m_min[i]),
          code: d.daily.weather_code?.[i],
          rain: round(d.daily.precipitation_probability_max?.[i]),
          uv: round(d.daily.uv_index_max?.[i]),
          sunrise: (d.daily.sunrise?.[i] || '').slice(11, 16),
          sunset: (d.daily.sunset?.[i] || '').slice(11, 16),
        }));
        const data = {
          temp: Math.round(d.current.temperature_2m),
          code: d.current.weather_code,
          feels: round(d.current.apparent_temperature),
          humidity: round(d.current.relative_humidity_2m),
          hi: round(d.daily?.temperature_2m_max?.[0]),
          lo: round(d.daily?.temperature_2m_min?.[0]),
          place: shortPlace(loc.name),
          gps: loc.key === 'gps',
          isDay: d.current.is_day !== 0,
          wind: round(d.current.wind_speed_10m),
          windDir: round(d.current.wind_direction_10m),
          gust: round(d.current.wind_gusts_10m),
          visibility: d.hourly?.visibility?.[start] ?? null, // metres
          dewPoint: round(d.hourly?.dew_point_2m?.[start]),
          precipToday: d.daily?.precipitation_sum?.[0] ?? null,
          precipNext24: (d.hourly?.precipitation || []).slice(start, start + 24).reduce((a, b) => a + (b || 0), 0),
          precip: d.current.precipitation ?? null,
          pressure: round(d.current.surface_pressure),
          windUnit: f ? 'mph' : 'km/h',
          precipUnit: f ? 'in' : 'mm',
          lat: loc.lat,
          lon: loc.lon,
          uv: round(d.daily?.uv_index_max?.[0]),
          rainToday: round(d.daily?.precipitation_probability_max?.[0]),
          hours,
          days,
        };
        failures = 0;
        write(store, { at: Date.now(), unit: weatherUnit, src: loc.key === 'city' ? `city:${lat},${lon}` : loc.key, data });
        if (alive) setWeather(data);
      } catch {
        // Keep showing the last weather; try again soon (1, 2, 4… up to 10 min).
        failures += 1;
        clearTimeout(retryTimer);
        retryTimer = setTimeout(() => alive && load(true), Math.min(10, 2 ** (failures - 1)) * 60 * 1000);
      } finally {
        busy = false;
      }
    };

    load();
    const timer = setInterval(() => !document.hidden && load(), 5 * 60 * 1000);
    const wake = () => !document.hidden && load();
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    window.addEventListener('pageshow', wake);
    return () => {
      alive = false;
      clearTimeout(retryTimer);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
      window.removeEventListener('pageshow', wake);
    };
  }, [weatherEnabled, weatherUnit, lat, lon, cityName, lang, ready, store]);

  return weather;
}
