import { X } from 'lucide-react';
import AppIcon from './AppIcon';

// iOS-style folder tile: up to 9 mini icons on a glass squircle.
export function FolderTile({ name, apps, settings, isLight, size, showLabel, alert, onOpen, t }) {
  const box = size === 'home-s' ? 'w-[50px] h-[50px] sm:w-[54px] sm:h-[54px]' : size === 'home-l' ? 'w-[70px] h-[70px] sm:w-[76px] sm:h-[76px]' : 'w-[60px] h-[60px] sm:w-16 sm:h-16';
  return (
    <button
      onClick={onOpen}
      aria-label={`${t.folder} ${name}, ${apps.length} app`}
      className="flex flex-col items-center gap-1.5 select-none active:scale-[0.92] transition-transform"
    >
      <span
        className={`${box} relative ios-squircle grid grid-cols-3 gap-[7%] p-[13%] backdrop-blur-xl`}
        style={{
          background: isLight ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.14)',
          boxShadow: isLight ? 'inset 0 0 0 1px rgba(15,23,42,0.08)' : 'inset 0 0 0 1px rgba(255,255,255,0.12)',
        }}
      >
        {apps.slice(0, 9).map((a) => (
          <span key={a.id} className="aspect-square">
            <AppIcon name={a.icon} style={settings.iconStyle} accent={settings.accent} isLight={isLight} size="fill" />
          </span>
        ))}
        {alert && (
          <span
            className="absolute -top-1 -right-1 w-4 h-4 rounded-full border-2"
            style={{ backgroundColor: 'var(--warn)', borderColor: 'var(--base)' }}
            aria-hidden
          />
        )}
      </span>
      {showLabel && (
        <span
          className="text-[12.5px] leading-[1.2] font-medium text-center -mx-1.5 w-[calc(100%+12px)] line-clamp-2 break-words"
          style={!isLight ? { textShadow: '0 1px 6px rgba(0,0,0,0.45)' } : undefined}
        >
          {name}
        </span>
      )}
    </button>
  );
}

// Opened folder: a glass panel with the folder's apps.
export function FolderSheet({ name, apps, settings, isLight, onLaunch, onClose, renderBadge, t }) {
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-6 bg-black/40 backdrop-blur-md"
      onClick={onClose}
      role="dialog"
      aria-label={`${t.folder} ${name}`}
    >
      <div className="animate-sheet w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3 px-2">
          <h3 className="text-[26px] font-bold tracking-tight text-white drop-shadow">{name}</h3>
          <button
            onClick={onClose}
            aria-label={t.closeApp}
            className="w-9 h-9 rounded-full bg-white/15 text-white flex items-center justify-center"
          >
            <X size={18} />
          </button>
        </div>
        <div
          className="rounded-[36px] p-5 grid grid-cols-3 sm:grid-cols-4 gap-x-3 gap-y-5 backdrop-blur-2xl"
          style={{
            background: isLight ? 'rgba(255,255,255,0.7)' : 'rgba(30,34,50,0.72)',
            boxShadow: '0 30px 60px -20px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.12)',
          }}
        >
          {apps.map((a) => (
            <button
              key={a.id}
              onClick={() => onLaunch(a)}
              className={`flex flex-col items-center gap-1.5 active:scale-[0.92] transition-transform ${isLight ? 'text-slate-900' : 'text-slate-50'}`}
              aria-label={a.name}
            >
              <span className="relative">
                <AppIcon name={a.icon} style={settings.iconStyle} accent={settings.accent} isLight={isLight} size="xl" />
                {renderBadge(a)}
              </span>
              <span className="text-[12.5px] leading-[1.2] font-medium text-center line-clamp-2 break-words w-full">{a.name}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
