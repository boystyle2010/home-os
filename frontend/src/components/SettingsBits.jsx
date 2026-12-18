import { ChevronRight } from 'lucide-react';

// Building blocks shared by the Settings pages.

export function Section({ title, children, changed, t, accent }) {
  return (
    <div className="space-y-2.5">
      {title && (
        <div className="flex items-center gap-2 px-5">
          <span className="text-[12.5px] font-semibold uppercase tracking-[0.16em] opacity-55">{title}</span>
          {changed && <ChangedTag t={t} accent={accent} />}
        </div>
      )}
      {children}
    </div>
  );
}

export function ChangedTag({ t, accent }) {
  return (
    <span
      className="text-[11px] font-semibold px-1.5 py-0.5 rounded-md"
      style={{ color: accent, backgroundColor: `${accent}1f` }}
    >
      {t?.changed}
    </span>
  );
}

// A row like AppManager / OmniDrive Settings: tinted outline icon, title and a
// muted summary, an optional value on the right, a chevron.
export function SettingsRow({ icon, iconColor, title, subtitle, value, onClick, changed, accent }) {
  return (
    <button onClick={onClick} className="settings-row w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left">
      <div className="flex items-center gap-3.5 min-w-0">
        <SolidIcon color={iconColor}>{icon}</SolidIcon>
        <div className="min-w-0">
          <div className="text-[16.5px] font-semibold tracking-[-0.005em] truncate">{title}</div>
          {subtitle && <div className="mt-0.5 text-[14px] opacity-60 truncate">{subtitle}</div>}
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {value && <span className="text-[15px] opacity-55 tabular-nums">{value}</span>}
        {changed && <span className="w-2 h-2 rounded-full" style={{ backgroundColor: accent }} aria-label="changed" />}
        <ChevronRight size={19} className="opacity-40" />
      </div>
    </button>
  );
}

// The original Settings icon: a solid coloured rounded square with a white glyph.
export function SolidIcon({ color, children }) {
  return (
    <span className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-white" style={{ backgroundColor: color }}>
      {children}
    </span>
  );
}
