import { Cpu, HardDrive, MemoryStick, Thermometer } from 'lucide-react';

export default function SystemBento({ metrics, runningCount, isLight, surfaceStyle, accent }) {
  const glassClass = isLight ? 'liquid-glass-light border' : 'liquid-glass border';

  const items = [
    {
      label: 'CPU',
      value: `${metrics?.cpuPercent ?? 0}%`,
      pct: metrics?.cpuPercent ?? 0,
      Icon: Cpu,
      color: '#38bdf8',
    },
    {
      label: 'RAM',
      value: `${metrics?.ramPercent ?? 0}%`,
      sub: metrics?.ramTotalGb ? `${metrics.ramUsedGb}/${metrics.ramTotalGb}G` : '',
      pct: metrics?.ramPercent ?? 0,
      Icon: MemoryStick,
      color: '#a855f7',
    },
    {
      label: 'SSD',
      value: `${metrics?.diskPercent ?? 0}%`,
      sub: metrics?.diskTotalGb ? `${metrics.diskUsedGb}/${metrics.diskTotalGb}G` : '',
      pct: metrics?.diskPercent ?? 0,
      Icon: HardDrive,
      color: '#10b981',
    },
    {
      label: metrics?.tempC > 0 ? 'TEMP' : 'APPS',
      value: metrics?.tempC > 0 ? `${metrics.tempC}°C` : `${runningCount}`,
      pct: metrics?.tempC > 0 ? Math.min(100, metrics.tempC) : Math.min(100, runningCount * 10),
      Icon: Thermometer,
      color: accent || '#f59e0b',
    },
  ];

  return (
    <div className={`${glassClass} p-3.5 grid grid-cols-4 gap-2.5`} style={surfaceStyle}>
      {items.map(({ label, value, sub, pct, Icon, color }) => (
        <div key={label} className="flex flex-col justify-between gap-1.5">
          <div className="flex items-center justify-between text-[10px] font-semibold opacity-65">
            <span>{label}</span>
            <Icon size={12} style={{ color }} />
          </div>
          <div className="text-sm font-bold tabular-nums leading-none">{value}</div>
          <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{ width: `${Math.min(100, Math.max(6, pct))}%`, backgroundColor: color }}
            />
          </div>
          {sub && <div className="text-[9px] opacity-50 truncate">{sub}</div>}
        </div>
      ))}
    </div>
  );
}
