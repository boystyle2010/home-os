// Home-screen widgets for the Clock app: running timers, the stopwatch and the
// next countdowns. They read the same server state as the app (useClockState)
// and open the app on the matching tab when tapped.
import { CalendarClock, Hourglass, Timer } from 'lucide-react';
import { WidgetShell } from './PimWidgets';
import { dayIndex, fmtDur, nextDate, useClockState, useNow } from './ClockApp';

const ORANGE = '#ff9f0a';

function Ring({ pct, size = '100%', stroke = 7, children }) {
  const R = 50 - stroke / 2 - 1;
  const C = 2 * Math.PI * R;
  return (
    <div className="relative aspect-square" style={{ width: size }}>
      <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={R} fill="none" stroke="currentColor" strokeOpacity="0.15" strokeWidth={stroke} />
        <circle cx="50" cy="50" r={R} fill="none" stroke={ORANGE} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${C * Math.max(0, Math.min(1, pct))} ${C}`} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  );
}

const timerLeft = (t, now) => (t.endsAt > 0 ? t.endsAt - now : t.remainingMs || t.durationMs);

function countdownItems(list, now) {
  const today = new Date(now);
  return (list || [])
    .map((c) => {
      const date = nextDate(c, today);
      const [y, m, d] = date.split('-').map(Number);
      return { c, days: dayIndex(y, m, d) - dayIndex(today.getFullYear(), today.getMonth() + 1, today.getDate()) };
    })
    .filter((x) => x.days >= 0)
    .sort((a, b) => a.days - b.days);
}

function Empty({ Icon, text, muted }) {
  return (
    <div className="h-full flex flex-col items-center justify-center gap-[4cqmin] text-center px-[8cqw]">
      <span className="flex items-center justify-center rounded-full" style={{ width: '24cqmin', height: '24cqmin', background: 'rgba(255,159,10,0.18)', color: ORANGE }}>
        <Icon style={{ width: '12cqmin', height: '12cqmin' }} />
      </span>
      <span className={`font-semibold leading-tight ${muted}`} style={{ fontSize: 'clamp(11px, 9cqmin, 15px)' }}>
        {text}
      </span>
    </div>
  );
}

export function ClockToolsWidget({ size, variant = 'timer', glassClass, surfaceStyle, t, isLight, onOpen }) {
  const { state, skew } = useClockState();
  const running = variant === 'stopwatch' && state?.stopwatch?.startedAt > 0;
  const now = useNow(skew, false);
  const muted = isLight ? 'text-slate-500' : 'text-white/60';
  const label = t[`widgetVariant_${variant}`];
  const shell = {
    glassClass,
    surfaceStyle,
    onOpen,
    label,
    className: `@container ${size === 'sm' ? 'aspect-square' : size === 'md' ? 'aspect-[2.15/1]' : ''}`,
    'data-clock-widget': `${variant}-${size}`,
  };
  if (!state) return <WidgetShell {...shell} />;

  if (variant === 'stopwatch') {
    const sw = state.stopwatch || {};
    const total = (sw.elapsedMs || 0) + (sw.startedAt > 0 ? now - sw.startedAt : 0);
    const laps = sw.laps || [];
    const head = (
      <div className={`flex items-center gap-1.5 font-semibold ${muted}`} style={{ fontSize: 'clamp(11px, 7cqmin, 14px)' }}>
        <Timer size={14} style={{ color: ORANGE }} />
        <span className="truncate">{running ? t.clockRunning : total ? t.clockPaused : t.widgetVariant_stopwatch}</span>
      </div>
    );
    if (size === 'xs')
      return (
        <WidgetShell {...shell}>
          <div className="h-full flex flex-col justify-center px-[9cqw] gap-[2cqw]">
            {head}
            <div className="font-light tabular-nums leading-none" style={{ fontSize: '19cqw' }}>
              {fmtDur(total)}
            </div>
          </div>
        </WidgetShell>
      );
    return (
      <WidgetShell {...shell}>
        <div className={`h-full flex ${size === 'md' ? 'items-center gap-[5cqw] px-[7cqw] py-[5cqw]' : 'flex-col justify-center px-[9cqw] gap-[3cqmin]'}`}>
          <div className="flex flex-col gap-[2cqmin] min-w-0">
            {head}
            <div className="font-light tabular-nums leading-none" style={{ fontSize: size === 'md' ? '10.5cqw' : '22cqw' }}>
              {fmtDur(total)}
            </div>
            {size === 'sm' && laps.length > 0 && <div className={`${muted} truncate`} style={{ fontSize: '8cqw' }}>{t.clockLapsN.replace('{n}', laps.length)}</div>}
          </div>
          {size === 'md' && (
            <ul className={`flex-1 min-w-0 space-y-1 tabular-nums ${muted}`} style={{ fontSize: 'clamp(12px, 4cqw, 15px)' }}>
              {laps.length === 0 && <li>{t.clockNoLaps}</li>}
              {laps
                .map((v, i) => ({ i, lap: v - (laps[i - 1] || 0) }))
                .reverse()
                .slice(0, 3)
                .map(({ i, lap }) => (
                  <li key={i} className="flex justify-between gap-2">
                    <span>{t.clockLap} {i + 1}</span>
                    <span>{fmtDur(lap, true)}</span>
                  </li>
                ))}
            </ul>
          )}
        </div>
      </WidgetShell>
    );
  }

  if (variant === 'countdown') {
    const items = countdownItems(state.countdowns, now);
    if (!items.length)
      return (
        <WidgetShell {...shell}>
          <Empty Icon={CalendarClock} text={t.clockNoCountdowns} muted={muted} />
        </WidgetShell>
      );
    const big = (x, fs) => (
      <div className="flex items-baseline gap-[2cqw] leading-none whitespace-nowrap">
        <span className="font-semibold tabular-nums" style={{ fontSize: fs, color: x.c.color || ORANGE }}>
          {x.days === 0 ? t.clockToday : x.days}
        </span>
        {x.days > 0 && <span className={`font-semibold ${muted}`} style={{ fontSize: `calc(${fs} * 0.32)` }}>{t.clockDaysLeft}</span>}
      </div>
    );
    if (size === 'md')
      return (
        <WidgetShell {...shell}>
          <ul className="h-full flex flex-col justify-center gap-[3cqw] px-[7cqw] py-[5cqw]">
            {items.slice(0, 3).map((x) => (
              <li key={x.c.id} className="flex items-center gap-3 min-w-0">
                <span className="w-1 self-stretch rounded-full shrink-0" style={{ background: x.c.color || ORANGE }} aria-hidden />
                <span className="flex-1 min-w-0 truncate font-semibold" style={{ fontSize: 'clamp(13px, 4.6cqw, 17px)' }}>{x.c.title}</span>
                <span className="tabular-nums font-semibold shrink-0" style={{ fontSize: 'clamp(14px, 5.4cqw, 20px)', color: x.c.color || ORANGE }}>
                  {x.days === 0 ? t.clockToday : `${x.days} ${t.clockDaysShort}`}
                </span>
              </li>
            ))}
          </ul>
        </WidgetShell>
      );
    const x = items[0];
    return (
      <WidgetShell {...shell}>
        <div className={`h-full flex flex-col justify-center ${size === 'xs' ? 'px-[9cqw] gap-[3cqw]' : 'px-[10cqw] gap-[4cqw]'}`}>
          <div className="font-semibold truncate" style={{ fontSize: size === 'xs' ? '10cqw' : '11cqw' }}>{x.c.title}</div>
          {big(x, size === 'xs' ? '26cqw' : '30cqw')}
        </div>
      </WidgetShell>
    );
  }

  // Timers: the soonest running one first, then paused ones.
  const list = [...(state.timers || [])].sort((a, b) => (b.endsAt > 0) - (a.endsAt > 0) || timerLeft(a, now) - timerLeft(b, now));
  if (!list.length)
    return (
      <WidgetShell {...shell}>
        <Empty Icon={Hourglass} text={t.clockNoTimers} muted={muted} />
      </WidgetShell>
    );
  const show = (tm) => {
    const ms = timerLeft(tm, now);
    const done = tm.endsAt > 0 && ms <= 0;
    return { ms, done, text: done ? t.clockTimesUp : fmtDur(ms + (tm.endsAt > 0 ? 999 : 0)), pct: done ? 0 : ms / tm.durationMs, name: tm.label || fmtDur(tm.durationMs) };
  };
  if (size === 'md')
    return (
      <WidgetShell {...shell}>
        <ul className="h-full flex flex-col justify-center gap-[3cqw] px-[7cqw] py-[5cqw]">
          {list.slice(0, 3).map((tm) => {
            const x = show(tm);
            return (
              <li key={tm.id} className="flex items-center gap-3 min-w-0">
                <span className="shrink-0" style={{ width: 'clamp(26px, 9cqw, 36px)' }}>
                  <Ring pct={x.pct} stroke={11} />
                </span>
                <span className={`flex-1 min-w-0 truncate ${muted}`} style={{ fontSize: 'clamp(13px, 4.4cqw, 16px)' }}>{x.name}</span>
                <span className="tabular-nums font-light shrink-0" style={{ fontSize: 'clamp(18px, 7cqw, 28px)', color: x.done ? ORANGE : undefined }}>
                  {x.text}
                </span>
              </li>
            );
          })}
        </ul>
      </WidgetShell>
    );
  const x = show(list[0]);
  if (size === 'xs')
    return (
      <WidgetShell {...shell}>
        <div className="h-full flex items-center gap-[5cqw] px-[8cqw]">
          <span className="shrink-0" style={{ width: '30cqw' }}>
            <Ring pct={x.pct} stroke={10} />
          </span>
          <div className="min-w-0">
            <div className={`truncate font-semibold ${muted}`} style={{ fontSize: '8.5cqw' }}>{x.name}</div>
            <div className="font-light tabular-nums leading-none" style={{ fontSize: x.text.length > 5 ? '13cqw' : '17cqw', color: x.done ? ORANGE : undefined }}>{x.text}</div>
          </div>
        </div>
      </WidgetShell>
    );
  return (
    <WidgetShell {...shell}>
      <div className="h-full flex items-center justify-center p-[8cqw]">
        <Ring pct={x.pct} stroke={6}>
          <div className="font-light tabular-nums leading-none" style={{ fontSize: x.text.length > 5 ? '13cqw' : '17cqw', color: x.done ? ORANGE : undefined }}>{x.text}</div>
          <div className={`truncate max-w-[70%] mt-[2cqw] ${muted}`} style={{ fontSize: '7.5cqw' }}>
            {x.name}
            {list.length > 1 ? ` +${list.length - 1}` : ''}
          </div>
        </Ring>
      </div>
    </WidgetShell>
  );
}
