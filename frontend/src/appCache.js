// Keeping the home-screen app (PWA) up to date.
//
// iOS home-screen apps rarely look for a new service worker on their own: they
// resume from the background without navigating. So Home OS:
//  1. asks the service worker to check for an update on start, every 30 min
//     and whenever the app comes back to the foreground;
//  2. remembers which server build it last ran against and, when the server
//     reports a different one (Home OS was updated), drops every cache and the
//     service worker and reloads once — no stale screens after an update;
//  3. offers clearAppCache() for the "Clear cache" button in Settings → About.
import { registerSW } from 'virtual:pwa-register';

const BUILD_KEY = 'homeos_build';
const PURGED_KEY = 'homeos_purged_for';

async function dropCachesAndWorkers() {
  try {
    const regs = (await navigator.serviceWorker?.getRegistrations?.()) || [];
    await Promise.all(regs.map((r) => r.unregister()));
  } catch {
    // no service worker support
  }
  try {
    const keys = (await window.caches?.keys?.()) || [];
    await Promise.all(keys.map((k) => caches.delete(k)));
  } catch {
    // Cache Storage unavailable
  }
}

function reloadFresh() {
  const url = new URL(window.location.href);
  url.searchParams.set('_r', Date.now().toString(36));
  window.location.replace(url.toString());
}

// Settings → About → Clear cache. Settings, PIN and pinned apps live on the
// server and are not touched; only this device's cached copy of Home OS goes.
export async function clearAppCache() {
  await dropCachesAndWorkers();
  ['homeos_tz_geo', 'homeos_gps_place'].forEach((k) => {
    try {
      localStorage.removeItem(k);
    } catch {
      // storage unavailable
    }
  });
  reloadFresh();
}

async function checkServerBuild() {
  try {
    const res = await fetch('/api/health', { cache: 'no-store' });
    if (!res.ok) return;
    const h = await res.json();
    const build = [h.version, h.commit, h.builtAt].join('|');
    let seen = null;
    try {
      seen = localStorage.getItem(BUILD_KEY);
      localStorage.setItem(BUILD_KEY, build);
    } catch {
      return;
    }
    if (!seen || seen === build) return;
    // Home OS was updated since this device last ran it: start clean, once.
    if (sessionStorage.getItem(PURGED_KEY) === build) return;
    sessionStorage.setItem(PURGED_KEY, build);
    await dropCachesAndWorkers();
    reloadFresh();
  } catch {
    // offline: keep the cached app
  }
}

export function startAppUpdates() {
  // Clean the cache-busting parameter left by reloadFresh().
  if (new URL(window.location.href).searchParams.has('_r')) {
    const url = new URL(window.location.href);
    url.searchParams.delete('_r');
    window.history.replaceState(null, '', url.toString());
  }
  registerSW({
    immediate: true,
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      const check = () => reg.update().catch(() => {});
      setInterval(check, 30 * 60 * 1000);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          check();
          checkServerBuild();
        }
      });
    },
  });
  checkServerBuild();
}
