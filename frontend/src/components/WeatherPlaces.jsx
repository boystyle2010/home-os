// Places list of the Weather app (iOS style): "My Location" (what the widgets use)
// and the saved places (`settings.weatherPlaces`), each as a sky-coloured card with
// its temperature. Search adds a place; Edit removes places or picks the one the
// widgets follow (`settings.weatherCity`, empty = GPS / automatic).
import { useEffect, useState } from 'react';
import { Check, Loader2, MapPin, Navigation, Search, Trash2, X } from 'lucide-react';
import { placeLabel, placeStore, searchPlaces, useWeather } from '../weather';
import { sky, wxLabel } from './WeatherWidget';
import { DragHandle, useDragSort } from './DragSort';

const T = {
  vi: {
    title: 'Thời tiết', search: 'Tìm thành phố hoặc sân bay', edit: 'Sửa', done: 'Xong', cancel: 'Huỷ', myLocation: 'Vị trí của tôi',
    widget: 'Widget', useForWidget: 'Dùng cho widget', useGps: 'Dùng vị trí GPS', remove: 'Xoá', added: 'Đã có trong danh sách',
    noResult: 'Không tìm thấy địa điểm', move: 'Kéo để sắp xếp', hint: 'Thêm thành phố để xem nhanh thời tiết ở nơi khác. Chọn "Dùng cho widget" để widget theo địa điểm đó.',
  },
  en: {
    title: 'Weather', search: 'Search for a city or airport', edit: 'Edit', done: 'Done', cancel: 'Cancel', myLocation: 'My Location',
    widget: 'Widgets', useForWidget: 'Use for widgets', useGps: 'Use GPS location', remove: 'Remove', added: 'Already in the list',
    noResult: 'No places found', move: 'Drag to reorder', hint: 'Add cities to check the weather elsewhere. Pick "Use for widgets" to make the widgets follow a place.',
  },
};

const MAX_PLACES = 20;
const same = (a, b) => a && b && Math.abs(a.lat - b.lat) < 0.01 && Math.abs(a.lon - b.lon) < 0.01;

function PlaceCard({ settings, place, title, subtitle, badge, onOpen, editing, actions, lang, rowRef, rowStyle, handle }) {
  const weather = useWeather(place ? { ...settings, weatherEnabled: true, weatherCity: place } : settings, undefined, true, place ? placeStore(place) : undefined);
  const H = lang === 'vi' ? 'C' : 'H';
  const Lo = lang === 'vi' ? 'T' : 'L';
  return (
    <div className="relative" ref={rowRef} style={rowStyle} data-place-card={place ? placeStore(place) : 'default'}>
      <button
        onClick={editing ? undefined : onOpen}
        className="w-full text-left rounded-[22px] overflow-hidden px-4 pt-3 pb-3.5 flex justify-between gap-3 transition-transform active:scale-[0.98] shadow-[0_6px_20px_rgba(0,0,0,0.25)]"
        style={{ background: weather ? sky(weather.code, weather.isDay) : 'linear-gradient(170deg,#334155,#475569)' }}
      >
        <div className="min-w-0 flex flex-col">
          <div className="text-[21px] font-bold leading-tight truncate">{title || weather?.place || '—'}</div>
          <div className="text-[13px] font-medium text-white/80 flex items-center gap-1 truncate">
            {badge}
            <span className="truncate">{subtitle}</span>
          </div>
          <div className="mt-auto pt-5 text-[14px] font-medium text-white/90 truncate">{weather ? wxLabel(weather.code, lang) : ''}</div>
        </div>
        <div className="shrink-0 flex flex-col items-end">
          <div className="text-[48px] font-light leading-none tabular-nums">{weather ? `${weather.temp}°` : '—'}</div>
          {weather?.hi != null && (
            <div className="mt-auto pt-3 text-[14px] font-medium tabular-nums">
              {H}:{weather.hi}° {Lo}:{weather.lo}°
            </div>
          )}
        </div>
      </button>
      {editing && (actions || handle) && (
        <div className="mt-2 flex flex-wrap items-center gap-2 justify-end">
          {handle && <div className="mr-auto -ml-1">{handle}</div>}
          {actions}
        </div>
      )}
    </div>
  );
}

export default function WeatherPlaces({ settings, onSettings, current, onPick, onClose }) {
  const lang = settings.lang === 'en' ? 'en' : 'vi';
  const L = T[lang];
  const places = Array.isArray(settings.weatherPlaces) ? settings.weatherPlaces : [];
  const widgetCity = settings.weatherCity || null;
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults(null);
      setLoading(false);
      return undefined;
    }
    setLoading(true);
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      searchPlaces(q, lang, ctrl.signal)
        .then((list) => setResults(list))
        .catch((e) => e?.name !== 'AbortError' && setResults([]))
        .finally(() => setLoading(false));
    }, 300);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [query, lang]);

  const save = (patch) => onSettings({ ...settings, ...patch });
  // Saved places can be dragged into a new order; "My Location" (GPS) always stays first.
  const sort = useDragSort(
    places.map((p) => placeStore(p)),
    (ids) => save({ weatherPlaces: ids.map((id) => places.find((p) => placeStore(p) === id)).filter(Boolean) })
  );
  const add = (r) => {
    const p = { name: r.name, region: [r.admin1, r.country].filter(Boolean).join(', '), lat: r.latitude, lon: r.longitude };
    if (!places.some((x) => same(x, p))) save({ weatherPlaces: [...places, p].slice(-MAX_PLACES) });
    setQuery('');
    onPick(p);
  };
  const pill = 'h-8 px-3 rounded-full text-[13px] font-semibold flex items-center gap-1.5 bg-white/15 active:bg-white/25';

  return (
    <div className="fixed inset-0 z-50 text-white bg-black/80 backdrop-blur-2xl animate-app-open flex flex-col" role="dialog" aria-label={L.title} data-weather-places>
      <div className="max-w-xl w-full mx-auto px-safe [--gutter:16px] flex flex-col min-h-0 flex-1" style={{ paddingTop: 'calc(var(--bar-top) + 8px)' }}>
        <div className="flex items-center justify-between h-10">
          <button onClick={() => setEditing((v) => !v)} className={pill}>
            {editing ? L.done : L.edit}
          </button>
          <button onClick={onClose} aria-label={L.done} className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center">
            <X size={18} />
          </button>
        </div>
        <h1 className="text-[34px] font-bold leading-tight mt-1">{L.title}</h1>
        <label className="mt-2 h-10 px-3 rounded-xl bg-white/12 flex items-center gap-2">
          {loading ? <Loader2 size={16} className="animate-spin text-white/60" /> : <Search size={16} className="text-white/60" />}
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={L.search}
            className="flex-1 bg-transparent outline-none text-[16px] placeholder:text-white/45"
            autoCorrect="off"
            aria-label={L.search}
          />
          {query && (
            <button onClick={() => setQuery('')} aria-label={L.cancel} className="text-white/60">
              <X size={16} />
            </button>
          )}
        </label>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain pt-3 pb-10 -mx-1 px-1">
          {results ? (
            <ul className="rounded-2xl bg-white/8 divide-y divide-white/8 overflow-hidden" data-place-results>
              {results.length === 0 && !loading && <li className="px-4 py-3 text-white/60 text-[15px]">{L.noResult}</li>}
              {results.map((r) => {
                const has = places.some((x) => same(x, { lat: r.latitude, lon: r.longitude }));
                return (
                  <li key={r.id || `${r.latitude},${r.longitude}`}>
                    <button onClick={() => add(r)} className="w-full text-left px-4 py-3 flex items-center gap-2.5 active:bg-white/10">
                      <MapPin size={16} className="shrink-0 text-white/50" />
                      <span className="flex-1 min-w-0 truncate text-[15px]">{placeLabel(r)}</span>
                      {has && <span className="shrink-0 text-[12px] text-white/50">{L.added}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="space-y-3">
              <PlaceCard
                settings={settings}
                place={null}
                lang={lang}
                title={widgetCity ? widgetCity.name.split(',')[0] : L.myLocation}
                subtitle={widgetCity ? L.widget : ''}
                badge={widgetCity ? null : <Navigation size={11} className="fill-current rotate-45 shrink-0" />}
                onOpen={() => onPick(null)}
                editing={editing}
                actions={
                  widgetCity && (
                    <button className={pill} onClick={() => save({ weatherCity: null })}>
                      <Navigation size={13} /> {L.useGps}
                    </button>
                  )
                }
              />
              {places.map((p) => {
                const isWidget = same(p, widgetCity);
                return (
                  <PlaceCard
                    key={placeStore(p)}
                    settings={settings}
                    place={p}
                    lang={lang}
                    title={p.name}
                    subtitle={isWidget ? `${L.widget} · ${p.region || ''}` : p.region}
                    badge={same(p, current) ? <Check size={12} className="shrink-0" /> : null}
                    onOpen={() => onPick(p)}
                    editing={editing}
                    rowRef={sort.ref(placeStore(p))}
                    rowStyle={sort.rowStyle(placeStore(p))}
                    handle={places.length > 1 ? <DragHandle onPointerDown={sort.start(placeStore(p))} label={L.move} className="opacity-90" /> : null}
                    actions={
                      <>
                        {!isWidget && (
                          <button className={pill} onClick={() => save({ weatherCity: { name: p.name, lat: p.lat, lon: p.lon } })}>
                            <MapPin size={13} /> {L.useForWidget}
                          </button>
                        )}
                        <button
                          className={`${pill} text-[#ff6b6b]`}
                          onClick={() => {
                            save({ weatherPlaces: places.filter((x) => !same(x, p)) });
                            if (same(p, current)) onPick(null);
                          }}
                        >
                          <Trash2 size={13} /> {L.remove}
                        </button>
                      </>
                    }
                  />
                );
              })}
              <p className="text-[13px] text-white/50 px-1 pt-1 leading-snug">{L.hint}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
