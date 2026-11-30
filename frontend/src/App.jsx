import { useEffect, useState } from 'react';

export default function App() {
  const [health, setHealth] = useState(null);

  useEffect(() => {
    fetch('/api/health')
      .then((res) => res.json())
      .then(setHealth)
      .catch(() => setHealth({ status: 'offline' }));
  }, []);

  return (
    <main className="min-h-dvh flex items-center justify-center p-6 bg-gradient-to-br from-slate-950 via-indigo-950/60 to-slate-950">
      <div className="w-full max-w-md rounded-3xl border border-white/15 bg-white/5 backdrop-blur-xl p-8 text-center shadow-2xl">
        <img
          src="/icons/homeos-aurora.svg"
          alt="Home OS"
          className="w-20 h-20 mx-auto mb-5 rounded-2xl shadow-lg"
        />
        <h1 className="text-2xl font-bold tracking-tight">Home OS</h1>
        <p className="text-sm text-slate-400 mt-1">
          Phase 1 Core Engine • Liquid Glass PWA
        </p>
        <div className="mt-6 rounded-2xl bg-black/30 border border-white/10 p-4 text-left text-xs font-mono space-y-1.5 text-slate-300">
          <div>Status: <span className="text-emerald-400">{health?.status ?? 'connecting...'}</span></div>
          <div>Version: {health?.version ?? '-'}</div>
          <div>Commit: {health?.commit ?? '-'}</div>
        </div>
      </div>
    </main>
  );
}
