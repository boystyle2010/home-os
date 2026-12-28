# Home OS — notes for the next work session

Hand-off notes so a new session can continue without the old conversation.
What shipped is in `CHANGELOG.md`; what's planned is in `ROADMAP.md`.

## Current state

> New session: read "📅 Plan for next week (from 2026-12-07)" below first.
> **Next steps (status 2026-12-08)** — everything is on `main` and released: Home OS **0.11.1**, AppManager
> **0.32.0**, OmniDrive **1.1.19**; nothing unreleased. Work queue, in order:
> 1. OmniDrive: Tailwind v4 + folder-opening speed T1–T10 + split `footer.html` (OmniDrive `docs/PLAN.md`).
> 2. OmniDrive: Go server on its own branch; switch only once WebDAV litmus tests pass on CI.
> 3. Bugs the owner reports from the iPhone in 0.11.1 / 0.32.0 / 1.1.19 — still untested on real hardware:
>    update dot on icons, About → Update in all 3 apps (real update + rollback through AppManager, Home OS
>    updating itself), blank in-app browser closing after Google, Server widget, Network XS sparkline.
> 2026-12-13: **splash screen** (released in **0.12.0** with AppManager 0.33.0): inline CSS +
> script in `frontend/index.html` (`html.hos-splash-on` when not back_forward, not framed,
> `localStorage.homeos_splash !== '0'` — mirrored from `settings.splash` in App.jsx —, no `sessionStorage.hos_sp`),
> `HOS_SPLASH_EL` / `HOS_SPLASH_PREVIEW` / `HOS_BOOT_DONE` (called in `loadAll` finally, min 2 s). Settings →
> Behaviour card `data-splash-settings`. The exit fade needs its OWN keyframe name (`hsp-gone`): reusing `hsp-out`
> (the 7 s safety net already running) keeps the old start time and blanks the screen at once. Tested with a
> Playwright script (11/11, not committed); not tried on the iPhone yet; other icon styles than grid/aurora are not reflected.
> Rule: every app update goes through AppManager's API; Home OS only starts it and shows progress.
> 2026-12-13 (released in **0.13.0** with Ubuntu Update 0.6.0): **Ubuntu Update as core app `system`** — `coreOf` (label `homeos.core: system` or
> `icons.Builtin` → `hos:ubuntu-update`), `coreName` "Ubuntu Update", `serverconf.UbuntuUpdateSSOCode` (+ `ubuntuUpdateSsoCodeSet`,
> PUT `clearUbuntuUpdateSsoCode`), `GET /api/ubuntuupdate/sso?app&next` → `/proxy/<id>/api/auth/homeos?ticket&next`. App.jsx treats
> it like AppManager (`isManager`: own header / safe area / `homeos:ready` hides our back button). Settings: one row
> **Connected apps** (`page 'apps'`, `PARENT_PAGE` sends back from appmanager / omnidrive / homeassistant / ubuntuupdate to the list);
> new linked apps go into that list, never onto the main Settings page (owner, 2026-12-13). Tested with the UU binary in a
> `ubuntu:24.04` container + Home OS dev server + Playwright (ticket sign-in, embed, back button); not on the iPhone yet.
> 2026-12-13 (released in **0.14.0** with Backup Manager Pro 1.1.0): **Backup Manager Pro as core app `backup`** — same recipe as
> Ubuntu Update: `coreOf` (label `homeos.core: backup` or `icons.Builtin` → `hos:backup-manager`, matches `backup-manager` and the
> old `casaos-backup-manager`), `coreName` "Backup Manager", `serverconf.BackupManagerSSOCode` (+ `backupManagerSsoCodeSet`, PUT
> `clearBackupManagerSsoCode`), `GET /api/backupmanager/sso?app&next` → `/proxy/<id>/api/auth/homeos?ticket&next` (shared
> `coreSSO` helper in main.go with Ubuntu Update), Settings → Connected apps → Backup Manager Pro. Backup Manager side: Settings →
> Account & security → Sign-in from Home OS (`POST/DELETE /api/auth/homeos-link`, `GET /api/auth/homeos`, nonce once, ≤ 120 s).
> Tested: `go test ./...`, a ticket from `appmanager.SignTicket` accepted by Backup Manager (replay refused); not with both
> containers behind the real proxy, not on the iPhone.
> 2026-12-06: **0.11.0 released** — all 7 items of section C done (see "0.11.0 — work done 2026-12-06").
> Same evening **0.11.1** (with AppManager 0.32.0 + OmniDrive 1.1.19): every update goes through AppManager
> (icon dot sheet, bar inside apps, About of Home OS / OmniDrive / AppManager with a progress bar), Server
> widget, gallery / Uptime S / Network XS fixes, blank in-app browser closed — see "After 0.11.0". The owner
> said all of today's goals are done.
> **Week from 2026-12-07 (owner, 2026-12-06):** OmniDrive → Tailwind v4 + folder speed T1–T10 + split
> `footer.html`, then Go (OmniDrive `docs/PLAN.md`); fix bugs in the current versions if the owner reports any.
> 2026-12-05 late: the owner checked everything on the iPhone — **all OK** (HA, Files SSO / picker / backups,
> AppManager in Home OS, 0.8.0 leftovers). Released the same night as **0.10.1**: Web Push, HA scrollbar hidden,
> Spotlight web search + keyboard. **Tomorrow (2026-12-06): 0.11.0** = ALL the remaining ideas in section C
> below (owner: "do all of it tomorrow in 0.11.0"). Released as 0.10.2: scrollbars over apps in Home OS fixed —
> `html.app-open` locks the home screen while an app is open (the indicator was Home OS's own page scroll chained
> from the frame), root scrollbar hidden, `hideFrameScrollbars()` in App.jsx styles same-origin frames. Owner still has to try Web Push on the iPhone (Home Screen, https).
> Plan item 3 (OmniDrive Tailwind v4 / split footer / folder speed T1–T10) moved to the week after.
> HA relay limitations (section B) are accepted by the owner as they are.

- Latest release: **0.18.2** (2026-12-18: `startSession(…, fromCF)` — a Cloudflare Access sign-in sets no unlock cookie for an account with a PIN; PIN lockout sets users.`cf_blocked`, cleared by a password / SSO sign-in, and `cfSignIn` skips blocked accounts; setting `pwaZoom` → localStorage `homeos_zoom` + `window.HOS_ZOOM(allow)` from index.html, `html.no-zoom`; About copyright keys `aboutCopyright/Rights/LegalText/OssText/LoveBy/Credit`). Before: **0.18.1** (2026-12-18: SettingsView `scrollMemo` + `useLayoutEffect` — Back (PARENT_PAGE) restores the parent's scrollTop, retried ~1.2 s; `accountCache` in AccountSettings; UserRow uses `StatusRow` (tap-twice pill) in an inset group; index.html sets `maximum-scale=1, user-scalable=no` and blocks gesturestart only for standalone, `html.pwa { touch-action: manipulation }`). Before: **0.18.0** (2026-12-18: `internal/auth/events.go` — `auth_events` table (newest 5000), `m.logEvent`, `GET /api/account/activity?type=logins|all&scope=me|all`; users `pin_len` / `pin_auto` (status sends `pinLength` only with pinAuto), `PUT /api/account/pin-auto`; LockLook `uiStyle` → `.lock-ui.ui-*` with `--radius-*`; keypad `.lock-pad` keys on pointerdown, `LockBackground` + RobotMascot memo; Settings parts in `SettingsBits.jsx`, Security in `AccountSettings.jsx` (`SecurityPage`, `SecuritySubPage` for `sec-*`)). Before: **0.17.2** (2026-12-17: App.jsx `authKnown` — nothing drawn until /api/auth/status answers, localStorage `homeos_locked` seeds the first state; Robot = `.lock-bot` (sizing) with RobotMascot `parts` back / robot / front, rise = `.lock-bot-rise` inside `.lock-bot-clip.is-rising`; `.hr-robot .hr-eye` etc. need `transform-box: fill-box`; projector `.lp-beam` with `.lp-shafts`, `.lp-pulse`, `.lp-dust`, card `.lock-lit`). Before: **0.17.1** (2026-12-17: `.settings-glow` masked at the top; lock screen perf — `.lock-card` has no backdrop-filter, `.lock-floor > i` grid moves by transform, `.lock-blob` radial gradients without blur, `.m-carry/.m-place [filter] { filter: none }`). Before: **0.17.0** (2026-12-17: RobotMascot `box` ('hand' | 'floor') + `react` props; entrance rise → place (PLACE_MS, box dropped at DROP_AT_MS) → wave → done; tap reactions `r-love/-giggle/-surprise/-wink/-dizzy` change only face/head; background layers in LockScreenHologram (STARS, PANELS, RAYS, lock-orbit/hex/sweep/pulse) and `.lock-float` around `.lock-tilt`). Before: **0.16.4** (2026-12-17: the 0.16.3 translucent status bar was undone — index.html is back to opaque `default` / `black`, no sync status call; Hologram robot's drop-in is `.sit-enter` on `.lock-sitter-wrap` (HTML layer), `.hr-mini .hr-rise` has no animation; back/close `hos-round-btn` 40px). Before: **0.16.3** (2026-12-17: index.html boot script — in the PWA a synchronous GET /api/auth/status picks `black-translucent` when a non-classic lock screen will show (light theme adds `html.sb-shade`), otherwise opaque `default` / `black`; Hologram robot jump: `.lock-sitter` on its own layer, crouch keyframe, `standing` state swaps legs mid-air). Before: **0.16.2** (2026-12-17: App.jsx theme effect uses #060a1a for html/body/theme-color while a non-classic lock screen is shown (`lockDark`); iPhone Safari clips an SVG at its view box, so `.hr-mini.m-*` poses keep the hand inside x ≤ 300). Before: **0.16.1** (2026-12-17: `.lock-root` is `position: fixed; inset: 0` and LockScreenHologram paints html/body/theme-color #060a1a while shown; Hologram sitter = `RobotMascot mini sit` in `.lock-sitter-wrap` inside `.lock-tilt`, tricks via `trick-*` classes + `--dx/--dy/--sc` from `startTrick`; Robot rise timings ROBOT_LEAD_MS / RISE_MS). Before: **0.16.0** (2026-12-17: Settings look — `.settings-ui.is-light/.is-dark` in index.css restyles `.liquid-glass` inside Settings; button skins `hos-btn-primary/-tint/-ghost/-danger` use `--btn` (the accent, set on the Settings root); back/close `hos-round-btn`; About page sections + `/api/system/about` (internal/system/about.go)). Before: **0.15.1** (2026-12-17: Cloudflare Access never opens Home OS on its own — `cfSignIn` in auth.go starts a real session for the account whose email/username is the Access email, only from `GET /api/auth/status`; sign-out sets `homeos_cf_skip` (cleared by any `startSession`); setup behind Access stores the Access email on the admin). Before: **0.15.0** (2026-12-17: accounts in `internal/auth` — users/sessions tables, PBKDF2-SHA512 hashes, `<data>/auth.key` AES-GCM for TOTP + OIDC client secret, session cookie `homeos_session` (token SHA-256 in DB) + PIN unlock cookie `homeos_unlock` (HMAC, 12 h); routes in `handlers.go` / `oidc.go`, server config + backups admin-only; lock screen modes setup / signin / pin in LockScreen.jsx with `AuthForm.jsx`, Settings in `AccountSettings.jsx`; Robot layouts `.robot-pin` / `.robot-form` in index.css, intro paused under the splash via `lock-waiting`; Go 1.27). Before: **0.14.7** (2026-12-15: splash exit — `#root` only fades, the zoom (`hsp-page-in`) is on `[data-pager]`; never put a transform/filter on `#root`, it makes `position: fixed` bars follow it; the 0.14.6 `vp-settling` script/CSS removed). Before: **0.14.6** (2026-12-15: Add a widget grouped — `GALLERY_GROUP_DEF` in Widgets.jsx, new types not listed there fall into the last group, labels `galGrp_*`; iOS PWA launch: index.html adds `html.vp-settling` while `innerHeight >= screen.height` (opaque status bar not applied yet), `nav[data-bottom-bar]` hidden until a resize or 1.2 s). Before: **0.14.5** (2026-12-15: `omnidrive.Status` / `appmanager.Status` run on `context.WithoutCancel` + own timeout, a failed answer is cached only `errMaxAge` (15 s) and the last good answer (`good`, ≤ `staleMaxAge` 1 h) is returned during an outage; Invalidate drops both. Add a widget: fixed header `data-gallery-head`, list `data-gallery-list` scrolls). Before: **0.14.4** (2026-12-15: edit mode shows a widget's toolbar only after tapping it — `selWidget` in App.jsx, set by a tap without drag in `widgetDragEnd`; `WidgetFrame` `selected` prop, toolbar shifted inside the screen with `barShift`). Before: **0.14.3** (2026-12-15: the two widgets both named "Server" renamed — `widget_system` = Resources / Tài nguyên, `widget_overview` = Server overview / Tổng quan máy chủ). Before: **0.14.2** (2026-12-15: no dark flash before the light theme — the look of the last session is kept in localStorage `homeos_look` and used as the first state, `initialSettings()` in App.jsx). Before: **0.14.1** (2026-12-15: App start section (splash switch + Preview) in Appearance, glass preview visible in light mode, icons level with widgets, drag order kept for core / label apps — `PUT /api/apps/reorder` now saves apps that are not in the database yet). Before: **0.14.0** (2026-12-13: Backup Manager Pro as a core app with one-time ticket sign-in; with Backup Manager Pro 1.1.0). Before: **0.13.0** (2026-12-13: Ubuntu Update as a core app with one-time ticket sign-in, Settings → Connected apps; with Ubuntu Update 0.6.0). Before: **0.12.0** (2026-12-13: splash screen on start with a switch + Preview in Settings → Behaviour; with AppManager 0.33.0). Before: **0.11.1** (2026-12-06: updates through AppManager from icons / apps / About with progress, Server widget, fixes; with AppManager 0.32.0 + OmniDrive 1.1.19). Before: **0.11.0** (2026-12-06: precipitation map, widget / icon drag to another page, drag into the dock, container / network / uptime / bookmarks widgets, Calendar views + search, Notes formatting + folders, Spotlight search engine). Before: **0.10.2** (2026-12-06: no scrollbars over apps in Home OS, see the note at the top). Before: **0.10.1** (2026-12-05: Web Push for Clock timers / Calendar reminders (`internal/webpush`, Settings → Notifications), Spotlight web search + keyboard, HA scrollbar hidden). Before: **0.10.0** (2026-12-05: SSO Home OS → Files (OmniDrive 1.1.13+), wallpaper / icon from Files, daily backups into an OmniDrive folder, redesigned unsaved-changes capsule; released together with OmniDrive 1.1.14 and AppManager 0.31.0). Before: **0.9.3** (2026-12-05: remembered Home Assistant sign-ins encrypted with AES-256-GCM, key file `<data>/ha-relay.key`; Settings → Home Assistant lists them with Forget / Forget all). Before: **0.9.2** (2026-12-05: no light flash when the HA frame reloads — Home OS theme → relay cookie `hos_ha_theme`, HA launch screen painted + `selectedTheme` seeded; glass HA back button on the right). Before: **0.9.1** (2026-12-05: Home Assistant sign-in remembered on the Home OS server — relay keeps the refresh token from /auth/token and gives it back via /__homeos/restore.js when the frame storage is empty, switch "Remember the Home Assistant sign-in"; HA icon appears right after saving; Cloudflare relay used whenever Home OS is on https). Before: **0.9.0** (2026-12-04: Home Assistant core app through the Home OS relay on port 8124 — ticket + Cloudflare Access bounce, timer banner above bottom bars, Large widget drag fix, Files back button in OmniDrive's header; see "0.9.0 — work done 2026-12-04"). Before: **0.8.2** (2026-12-03: Weather swipe shows the next place instead of the home screen, page dots only while swiping). Before: **0.8.1** (2026-12-03: core apps survive rename + recreated container, fixed names App Manager / Files, AppManager top gap on iOS, seamless Files viewer). Before: **0.8.0** (2026-12-03) — see "0.9.0 — start here" below. 0.8.0: OmniDrive Pro as the core *Files* app + Storage widget, SSO Home OS → AppManager (needs AppManager 0.29), calendar alerts via Bark (lunar repeats on the server), timer alarm via Bark, Timer & Stopwatch widget, Notes widget note picker, Weather swipe / reorder / locate button / glass look, reorder world clocks, widget drag on iPhone, lower home nav bar, icons redrawn as WebP. Before: 0.7.9 (2026-12-03, the last 0.7.x: Clock app, Weather places, App status XS/S). Before: 0.7.8, 0.7.7, 0.7.6, 0.7.5, 0.7.4, 0.7.3, 0.7.2, 0.7.1, 0.7.0.
- Previous notes: latest was **0.6.3** (widgets you can edit + gallery, Running → Recent,
  PWA cache fixes). Previous: 0.6.2, 0.6.1, 0.6.0, 0.5.x.
- `main` is the release branch. Work happens on a feature branch, is pushed,
  then fast-forwarded to `main` (the owner allowed direct commits to `main`).

## How to release

1. Put the notes under `## [Unreleased]` in `CHANGELOG.md` (`### Added` / `Changed` / `Fixed`).
2. Run the **Release & Publish** workflow (`.github/workflows/release.yml`,
   `workflow_dispatch`, input `version` = `vX.Y.Z` or `X.Y.Z`). It rewrites that
   section into the component-matrix style (same as Backup Manager, Ubuntu Update
   and the other repos), commits `CHANGELOG.md`, pushes the multi-arch image to
   `ghcr.io/boystyle2010/home-os` and creates the GitHub Release. Only release
   when the owner asks for it.

## Rules the owner set

- Talk to the owner in Vietnamese; code, comments, commits, CHANGELOG in English.
- `docker-compose.yml` keeps **sample values** only (`HOMEOS_LAN_IP=192.168.1.10`,
  empty `HOMEOS_CF_ACCESS_TEAM_DOMAIN`). Never put the owner's real LAN IP or
  Cloudflare team domain in the repo.
- No force pushes; no pull requests unless asked.
- Keep `vi` and `en` keys in `frontend/src/i18n.js` in sync.

## Code map (short)

- Backend: Go 1.24, `cmd/server/main.go` (routes, app sync, static files with
  cache headers), `internal/*` (auth incl. Cloudflare Access JWT, docker
  discovery, icons incl. bundled `hos:` icons, monitor/health + Bark, proxy
  `/proxy/{id}/`, serverconf, wol). `go test ./...` must pass.
- Frontend: React 19 + Vite + Tailwind v4 in `frontend/`, build goes to
  `web/dist` (embedded in the Go binary).
  - `App.jsx` — home screen, dock (`QuickNav`), widgets grid, Recent sheet,
    in-app viewer, sheets.
  - `components/Widgets.jsx` + `constants.js` (`WIDGET_TYPES`, `widgetsOf`,
    `WIDGET_SPAN`) — widget system; settings key `widgets`.
  - `components/SettingsView.jsx` — draft + Save bar model; server-side
    settings in `ServerSettings.jsx` save immediately.
  - `appCache.js` — service-worker update checks, purge on new server build,
    `clearAppCache()` (Settings → About).
  - `index.css` — tokens (radius, `--dock-space`), glass classes
    (`liquid-glass[-light]`, `glass-pill[-light]`, `glass-tile[-light]`).
- App icons: `frontend/public/icons/apps/*.svg` from `assets/gen-app-icons.py`, then
  `node assets/render-app-icons.js` → `*.webp` (what the UI shows); bump `HOS_ICON_REV`.

## Local testing that was used

- `cd frontend && npm run build`, then `go build -o /tmp/homeos ./cmd/server`
  and run with `HOMEOS_DATA_DIR=<tmp dir> HOMEOS_LAN_IP=127.0.0.1` (port 8085).
- Playwright (pre-installed Chromium) scripts drove the UI at 390×844, 340×720
  and 1280×800, dark and light; Open-Meteo calls were mocked with
  `page.route`. Check: dock tabs, Settings save/discard, weather, widgets
  edit/add/resize/move, Recent, cache purge, clock alignment.

## 0.9.1 – 0.9.2 — work done 2026-12-04 / 05 (released 2026-12-05)

Owner's iPhone feedback on 0.9.0 (Access works, single sign-on through Access OK):
- **0.9.1** — (a) Home OS open on its https domain at home used `http://<domain>:8124` (blocked as mixed
  content): `haUsesPublicRelay` = tunnel mode **or** page on https with `relayPublic` set; LAN default
  `http://<lanIp>:8124`. (b) HA icon only appeared after reopening Home OS: `HomeAssistantCard` calls
  `onSaved` (= `loadAll`). (c) HA asked for its password after every close although *Keep me logged in*
  was ticked (Safari / home screen app drops the frame's storage): `internal/harelay/login.go` keeps the
  refresh token from `POST /auth/token` (`authorization_code`; HA posts **multipart** FormData) in KV
  `ha_relay_logins` = `{client_id: {refresh_token, saved}}`; HA HTML gets
  `<script src="/__homeos/restore.js">` after `<head>` (only gzip asked from HA for HTML / token answers);
  restore.js (relay session only) sets `window.__tokenCache` + `localStorage.hassTokens` with an expired
  access token so HA refreshes. Forgotten on revoke (HA sign-out), refused refresh (4xx), switch
  *Remember the Home Assistant sign-in* off (`homeAssistant.relayRemember`, default true).
- **0.9.2** — HA flashed light ~1 s when the phone reloaded the frame (back from the iPhone home screen):
  HA's launch screen / background follow `prefers-color-scheme` until its theme arrives. The frame URL is
  `/__homeos/enter?theme=dark|light&t=…`; the relay keeps cookie `hos_ha_theme`, adds a `<style>` painting
  `html` + `#ha-launch-screen` (`var(--primary-background-color, #111|#fafafa) !important`) and restore.js
  seeds `localStorage.selectedTheme = {theme:"default", dark}` only when missing. HA back button →
  `ios-glass-btn` (+ `ios-glass-light`), bottom **right**, 48 px.
- **Tested (sandbox, Chromium, real HA 2026.12):** `go test ./internal/harelay` (remember / restore /
  revoke / refused / switch off / multipart / theme); sign in once → brand-new browser profile (empty
  storage) → HA opens on the dashboard without the login; HA sign-out → KV emptied; phone emulated light +
  Home OS dark + empty storage → frame background sampled every 250 ms stays `rgb(17,17,17)` (launch
  screen → page). Release workflows green.
- **Not tested:** Safari / iPhone (no WebKit in the sandbox), real Cloudflare Tunnel / Access with these
  changes, Home OS in light mode with HA, *Remember* switch off from the UI (unit-tested only).

## 📅 Plan for next week (from 2026-12-07) — START HERE in a new session

Agreed with the owner on 2026-12-05. Order = priority. Talk to the owner in Vietnamese.

**Family state on 2026-12-05:** Home OS **0.9.3**, AppManager Pro **0.30.0**, OmniDrive Pro **1.1.3**
(new UI matching Home OS / AppManager: glass tokens, Settings screen with Appearance / About / copyright,
solid PWA status bar, new icon, "File Manager" title inside Home OS, round corners = pill text boxes,
login page follows Appearance). OmniDrive's own plan: `docs/PLAN.md` in `boystyle2010/omnidrive-pro-docker`.

1. **Ask the owner for iPhone feedback first** (section A below) — especially OmniDrive inside Home OS
   (title "File Manager", ‹ button, accent follows Home OS, no gap under the status bar) and the HA
   remembered sign-in after 0.9.3 (old plain sign-ins are converted on the next change; if the key
   file is lost, HA just asks for the password once).
2. ✅ (done 2026-12-05, see "Files ↔ Home OS" above) **SSO Home OS → OmniDrive** (Files app asks for its own password today). Do it like AppManager 0.29:
   link code in OmniDrive, Home OS signs a short ticket (HMAC, ≤ 120 s, one-time nonce), OmniDrive's
   Python API checks it and sets its session cookie. Needs work in both repos; never trust an
   unsigned header.
3. ⏭️ (moved to the week after, owner 2026-12-05) **OmniDrive Tailwind v4 + split `footer.html`** (OmniDrive `docs/PLAN.md` steps 1–2) — CSS build
   stage in the Dockerfile like AppManager; keep `.github/scripts/vendor_smoke_test.py` green.
4. ✅ (light / dark in OmniDrive 1.1.7, glass 1.1.11, radius 2026-12-05) **OmniDrive follows Home OS light / dark + radius when embedded** (today only the accent):
   read `--radius-*` / theme from the parent (same origin through `/proxy/{id}/`), add a light theme.
5. ✅ (done 2026-12-05) **Files ↔ Home OS features** (section C): file picker for wallpapers / icons from OmniDrive,
   Home OS backups saved into OmniDrive.
6. **OmniDrive in Go** — only on a separate branch, only after an automated WebDAV test (litmus) runs
   in CI. Not before 1–5.

Release rules: notes go under CHANGELOG `## [Unreleased]`; `release.yml` writes the matrix-style section, commits it and publishes the image.
(version without `v`); OmniDrive = every push to `main` releases a patch automatically (use
`[skip ci]` for docs-only pushes); AppManager = manual `release.yml` with `force_release`.

## Files ↔ Home OS — work done 2026-12-05 (after 0.9.3, not released yet)

Plan items 2, 4 and 5 below, done together with OmniDrive Pro (its `docs/PLAN.md` step 3–4; it ships
as OmniDrive **1.1.13** from its `main`). Home OS side is in `CHANGELOG.md` → Unreleased.
- **SSO Home OS → OmniDrive:** server config `omniDriveSsoCode` (`hos_…`, never sent to the browser,
  `omniDriveSsoCodeSet` flag, `clearOmniDriveSsoCode`). The Files viewer always loads
  `/api/omnidrive/sso?app=<id>&next=<path>` (`cmd/server/main.go`): core Files app only, `omnidrive.SafeNext`
  (no `//`, no `/__wpro_api`), with a code → `/proxy/<id>/__wpro_api/homeos_sso?ticket&next`, ticket =
  `appmanager.SignTicket` (same v1 format). OmniDrive reuses a valid session of the same account (no new
  session per open), new sessions are `via: homeos` (no "new device" warning). Wrong / old code → OmniDrive login page.
- **Picker:** `components/FilesPicker.jsx` (mode `image` | `folder`, portal, z-80), thumbnails only ≤ 3 MB.
  Buttons only when `useOmniDrive().ok`. Server: `GET /api/omnidrive/image?path=` (CSP `default-src 'none'`),
  `POST /api/omnidrive/import {path, kind: wallpaper|icon}` → `iconStore.SaveWallpaper` / `SaveUpload`
  (their own size / type checks). OmniDrive `GET /__wpro_api/v1/image` (token, pictures ≤ 15 MB, no SVG).
- **Backups:** config `omniDriveBackup {folder, auto}`; `omniDriveBackup.run` (`cmd/server/omnidrive.go`) exports
  the plain JSON (`db.ExportBackup`), POSTs to OmniDrive `v1/homeos_backup?folder=` with header `X-HomeOS-Ticket`
  (signed with the SSO code — the read-only token is never allowed to write). Last result in KV
  `omnidrive_backup_last` `{at, ok, file, kept, error, lastOk}`. `schedule()` checks every 15 min:
  `dueBackup` = auto + folder + code, last good ≥ 24 h ago, not within 1 h after a failure.
  UI: `OmniDriveBackupCard` (folder + daily switch save at once).
  With `omniDriveBackup.password` (sealed, own request `POST /api/omnidrive/backup/password`) the file is encrypted, without pictures.
- **Encrypted backup:** `internal/backupfile` = JSON `{format, formatVersion: 2, kdf: pbkdf2-sha512, iterations 600k, salt, cipher, nonce, data}`,
  gzip + AES-256-GCM, header = AAD, iterations bounded on open, one key derivation at a time. `cmd/server/restore.go`: `seal` (runs the
  restore checks on its own output, so a file that could not be restored fails at export), `open` (check everything) → `preview` → `apply`.
  `plan` = hash of file + `stateHash` (every row a restore can replace, checked again inside the transaction): the restore refuses when either
  changed. A new kind of data in the backup → add its query to `stateHash`. One transaction for accounts, data, personal settings and
  `server_config` (`serverconf.Store.Replace`). auth.key is never in the file: secrets are opened at export and sealed with the key of the
  machine that restores (`internal/auth/backup.go`). An account of the same name keeps its id, any other gets a never-used id.
  New account column / server secret / kind of data → add it to `BackupAccount` / `secretFields` / `BackupPayload`. Tests: `cmd/server/restore_test.go`.
- **Radius:** OmniDrive reads Home OS `--radius-card` (≥ 24 Rounded, ≤ 8 Crisp, else Soft).
- Fixed on the way: *Your photo* preview was empty after a change (React cleared `background-image`
  when the `background` shorthand went from a value to undefined) → one `background` shorthand.
- **Tested (sandbox):** `go test ./...` (`TestDueBackup`, `TestSafeNext`, `TestOmniDriveSSOCode`); OmniDrive's
  real Python API (`wpro_api.py` from entrypoint.sh) behind a mock nginx + fake Docker socket (`homeos.core: files`)
  with the real Home OS binary: ticket good / replay / wrong code / expired / too long / bad iss / unsafe next;
  full redirect chain through `/proxy/` (cookie set, second open reuses the session); Playwright 390×844: Files
  opens signed in (title File Manager, `data-radius=round`), OmniDrive Security section, Home OS settings card,
  folder picker → backup file written, wallpaper + icon from Files; OmniDrive `vendor_smoke_test.py` passed.
- **Not tested:** real nginx / Docker image of OmniDrive 1.1.13 (CI builds it), iPhone Safari, Cloudflare
  Access in front, non-root OmniDrive (`ROOT_ACCESS=false`: backup files are chowned to PUID:PGID, `test -w`
  as that user), large photo libraries in the picker.

## ⏭️ Next version (0.9.4 / 0.10.0) — open items (written 2026-12-05 after 0.9.2)

### A. Ask the owner to check on the iPhone first
- HA remembered sign-in after swiping Home OS away (0.9.1) — both on LAN (`http://<ip>:8085`) and on the
  https domain. The two are different HA client_ids (origins): each needs **one** sign-in to be remembered.
- No light flash on return (0.9.2); glass back button bottom right not covering HA controls; Home OS in
  light mode → HA light, glass button light.
- HA icon appears / disappears right after the Settings switch (0.9.1).
- Still open from 0.8.0: Bark timer alarm + calendar alerts on a real phone, widget drag by finger,
  Weather swipe, lower nav bar next to the home indicator, icon sharpness, new-event glass sheet,
  SSO inside the AppManager frame (AppManager ≥ 0.29 is out now), a real app update started from Home OS
  and the message shown when an update fails (`jobs` → `result.message` / `error`).

### 0.9.3 — done 2026-12-05 (released 2026-12-05)
- Remembered HA sign-ins sealed with AES-256-GCM (`LoginStore.Key`, key file `<data>/ha-relay.key`,
  `harelay.LoadKeyFile`; legacy plain JSON still read; wrong / lost key = treated as no sign-in).
- Settings → Home Assistant: list + Forget / Forget all (`HaRememberedLogins`, `haLogins()`).
- Tested: `go test ./...` (`TestSealedLogins`, `TestLoadKeyFile`), local server + Playwright 390×844
  (seeded legacy JSON → listed → Forget → stored value is `v1:…`, no token text). Not tested on iPhone.

### B. Known limitations / ideas for the HA relay
- Changing Home OS light / dark while HA is open reloads the HA frame once (theme is in the frame URL).
- HA sign-out on one address (LAN / https) forgets only that address's remembered sign-in.
- restore.js relies on HA frontend internals (`window.__tokenCache`, `hassTokens`, `selectedTheme`,
  `#ha-launch-screen`): re-test after big HA frontend updates (scratch script idea: sign in → fresh
  profile → expect the dashboard; sample the frame background while loading).
- Seeded `selectedTheme` is `default` light/dark only; a custom HA theme still arrives a moment later
  unless HA saved it in the frame's storage.
- *Directly* mode (no relay) never tried on a phone.

### C. Left over from earlier versions (unchanged)
- ~~Files app: SSO Home OS → OmniDrive, file picker for wallpapers / icons, Home OS backups into OmniDrive~~
  (done 2026-12-05, see "Files ↔ Home OS"). Ask the owner to try them on the iPhone.
- In-app bottom bars (Clock / Weather / Calendar) vs the lowered home nav bar — ask the owner.
- Done in 0.10.1 (2026-12-05): Spotlight web search (Google; *Open website* for an address) + keyboard
  (arrows / Enter, `HomeDock.jsx` `items` / `onKey`); **Web Push** — `internal/webpush` (RFC 8291 aes128gcm +
  VAPID RFC 8292 ES256, stdlib only; KV `webpush_vapid` / `webpush_subs`, ≤ 20 devices, 404/410 → removed,
  push hosts allowlist `AllowHost`), `cmd/server/webpush.go` (`/api/webpush*`, `withWebPush` wraps the Bark
  senders of `watchTimers` / `watchReminders`; same Timers / Events switches; since 2026-12-28 also per device: `Subscription.Kinds`, nil = both,
  `POST /api/webpush/device`, admin `GET /api/webpush/counts`), `frontend/public/sw-push.js`
  (imported by the Workbox SW; click → `?show=clock|calendar`, handled in `App.jsx`), card `WebPushCard` in
  `ServerSettings.jsx`. Tested: Go tests (decrypt as the browser, VAPID signature, 410), SW handler with a
  stubbed showNotification, the card in Chromium. NOT tested: a real push service / iPhone (headless
  Chromium cannot subscribe) — ask the owner.
- **0.11.0 (owner: do ALL of it tomorrow, 2026-12-06)**, in this order: (1) precipitation map in Weather,
  (2) drag a widget to another page, (3) drag apps into the dock, (4) more widgets — per-container CPU / RAM,
  network, uptime, bookmarks, (5) Calendar week / day / list view + search, (6) Notes rich text / folders,
  (7) choose the search engine for Spotlight (Settings). Then release 0.11.0. **Done, released 2026-12-06.**

## After 0.11.0 (2026-12-06, released as 0.11.1) — update through AppManager

- Owner's rule: every app (Home OS itself, OmniDrive, AppManager, any container) is updated BY AppManager
  through its API; Home OS only starts the job and shows "Updating… / progress / Update complete / rolled back".
  AppManager keeps its safety steps (backup, pull, recreate, health check, auto-rollback, self-update helper).
- `components/AppManagerUI.jsx`: `startAppUpdate(name)` / `useAppUpdate(name)` (shared state, survives closing
  sheets), `followUpdate` handles Home OS or AppManager restarting mid-job (fetch errors / job 404 → decide from
  `/api/appmanager/status`: new version = done, same version = rolled back; AppManager self-update = job success
  with `result.self_update`, then wait for AppManager to come back). UI: blue dot on icons → `AppUpdateSheet`,
  `AppUpdateBar` in opened apps (Files; AppManager only while running), Settings → About (`/api/system/self`,
  `cmd/server/self.go`), reload after its own update.
- postMessage bridge in App.jsx for framed apps (`iframe[data-app-frame]`, same origin): `homeos:update-info`,
  `homeos:update` → `homeos:update-progress {phase, percent, stage, label, note, error}` (labels already
  translated). OmniDrive `odp-settings.js` (About → Update now) and AppManager `app.js` `hosUpd` / `homeosUpdate()`
  use it. Progress: AppManager 0.32 `jobs.py` `progress`; Home OS `internal/appmanager/progress.go` estimates it
  from the job log for older AppManager.
- Tested: Go tests (progress from log), Home OS About + OmniDrive About (real header/footer under a mocked
  proxy) + AppManager About (real uvicorn without Docker, fake Home OS parent) with mocked AppManager jobs incl.
  the rollback case; AppManager `t_job_progress.py`. NOT tested: a real update through a real AppManager
  (Docker in the sandbox), Home OS recreating itself, iPhone.

## 0.11.0 — work done 2026-12-06 (released 2026-12-06)

- **Precipitation map:** `components/PrecipMap.jsx` — `useRadar()` (RainViewer `weather-maps.json`, cached
  5 min), `TileMap` (Web Mercator tiles: CARTO dark base + one layer per radar frame, max zoom 7),
  `PrecipCard` in `WeatherApp.jsx`; the full-screen map is a portal and stops touch propagation (the Weather
  page swipe must not fire).
- **Drag to another page / into the dock:** App.jsx — `WIDGET_EDGE` (26 px) + 550 ms hold at the edge moves
  the widget (`widgetToPage`) or the app's `appPage`; past the last page a page is created (`MAX_PAGES` 6,
  `st.pages0` / `livePages`; on release `widgets` + `pageCount` are saved). Dock: `dockHover`,
  `dockIndexAt`, `dockWith`, `DOCK_MAX` 5, saves `dockApps` + `navContent:'apps'`; `AppDock` (HomeDock.jsx)
  jiggles in edit mode, `data-dock-id`, − badge, drag out removes. Touch events keep firing on a detached
  element — the drag relies on that.
- **Widgets:** `internal/docker/stats.go` (`StatsCollector`, one-shot stats, CPU % from Home OS's previous
  sample, second sample after 900 ms on the first call, 8 s cache, 6 at a time, memory minus
  `inactive_file`), `internal/system/net.go` (`NetMeter` on `/proc/net/dev` or `$HOST_PROC/1/net/dev`,
  virtual interfaces skipped, `ReadUptime`), `components/MoreWidgets.jsx` (`usePoll`, Containers / Network /
  Uptime / Bookmarks + `BookmarksEditor`). Widget menu label via `configureLabel`.
- **Calendar:** `components/CalendarViews.jsx` (`TimeGrid` 48 px / hour with overlap columns, `AgendaList`
  for List + search — at most 3 upcoming dates per repeating event within 2 years), view in localStorage
  `homeos_cal_view`.
- **Notes:** `components/NoteRich.jsx` (render with React elements only, never HTML; `inline()` makes its
  own RegExp per call — a shared global regex looped forever on nested formatting), format bar
  (`data-fmt`) moved above the iOS keyboard with `visualViewport`, edits applied with `flushSync` then
  `setSelectionRange` (rAF was too late, characters were lost). DB column `notes.folder` (`CleanFolder`,
  ≤ 40 chars); `pim.js` `noteParts` strips the markup for titles / widgets.
- **Spotlight engine:** `constants.js` `SEARCH_ENGINES`, `searchEngineOf(settings)` (`searchEngine`,
  custom `searchUrl` must be http(s) with `%s`, else Google), Settings → Home screen section.
- Tested (real Go server + headless Chromium 390×844, external network mocked): every feature above,
  `go test ./...` (fake Docker socket for stats, `/proc/net/dev` parser, note folders). NOT tested: a real
  Docker socket, real RainViewer / CARTO tiles (blocked in the sandbox), iPhone touch drag and the format
  bar above the real keyboard — ask the owner.

## 0.9.0 — work done 2026-12-04 (released 2026-12-04)

Owner's iPhone report after 0.8.2 (screenshots): (1) the "Time's up" banner covered the Clock app's tab bar,
(2) dragging a Large widget back up left one of the two small widgets behind, (3) the floating Home button in
Files covered OmniDrive's list. Fixed, plus the 0.9.0 feature:
- **Timer banner:** `TimerAlert` (ClockApp.jsx) measures the visible bars marked `data-bottom-bar` (home nav,
  QuickNav, Clock / Weather / Calendar bottom bars; a bar hidden behind an open app is skipped with
  `elementFromPoint`) and sits 10 px above the highest one. New bottom bars must get `data-bottom-bar`.
- **Widget drag:** `widgetDropOrder()` in App.jsx works on the boxes of the page's widgets: rows from the
  boxes; a widget ≥ 75 % of the grid width moves past a whole row (up → before the row, down → after it); an
  empty cell picks the nearest widget of the row. `html.widget-drag` turns off scroll anchoring while a widget
  is lifted (Chromium scrolled the page after the reflow and the finger landed on another row). Tested with
  CDP touch drags; the old code reproduced the owner's bug in the same script.
- **Files back button:** OmniDrive (repo `omnidrive-pro-docker`, same branch name) marks `html.in-homeos` when
  framed with the Home OS proxy shim and shows a round ‹ button instead of its logo (posts `homeos:close`).
  Home OS reads that class on the iframe's `load` (same origin) and then hides its floating button; the
  floating one stays for older OmniDrive and its login page. Tested with OmniDrive's real header / footer
  served by nginx behind the Home OS proxy (the OmniDrive image itself still can't be built in the sandbox).
- **Home Assistant core app:** serverconf `homeAssistant {enabled, url}`; `withHomeAssistant()` in
  `cmd/server/homeassistant.go` keeps the row `hos-homeassistant` (`openMode: core`, `core: ha`, icon
  `hos:home-assistant`) while on and deletes it when off; `GET /api/homeassistant/check?url=`
  (`internal/homeassistant`: `/manifest.json` name + `X-Frame-Options` / CSP `frame-ancestors` of `/`; never
  `/api/` — HA logs that as a failed login and can ban the Home OS IP). Frontend: `HomeAssistantUI.jsx`
  (`HomeAssistantViewer`, `HaSteps`, `checkHomeAssistant`), `HomeAssistantCard` in ServerSettings, Settings
  can open on a page (`initialPage`, `openSettingsPage`).
  - Why a direct frame and not `/proxy/{id}/`: HA's frontend routes by `location.pathname` and loads chunks
    from `/frontend_latest/…`, so it can't live under a path prefix → the relay on its own port (below).
  - **Tested with a real Home Assistant 2026.12.0 container** (`mirror.gcr.io/homeassistant/home-assistant`):
    default `X-Frame-Options: SAMEORIGIN` → Home OS shows the steps; since 2026.12 the HTTP settings live in
    the UI (`.storage/http`, YAML imported only once — adding `use_x_frame_options` to YAML later did
    nothing); Settings → System → Network → HTTP server → More options → *Send X-Frame-Options* off → Save and
    restart → **Confirm** dialog (auto-revert after 5 min). Then HA opened in the Home OS frame, signed in
    inside the frame (localhost ↔ 127.0.0.1, cross-site) and stayed signed in after a reload.
  - **Not tested:** the owner's iPhone (cross-site iframe storage on iOS: HA may ask to sign in again after
    ITP clears storage; a HA on a subdomain of the Home OS domain is same-site), HA through Cloudflare (its
    own headers), `http://` HA inside an `https://` Home OS is blocked by browsers (the app explains it).
- **HA relay (default mode "Through Home OS", owner's choice 2026-12-04):** the LAN has no https and the
  Cloudflare hostname of HA is behind Access, so Home OS relays HA itself. Owner wants **three locks** —
  Cloudflare Access (trusted more than the home network), the Home OS ticket and the HA login.
  - `internal/harelay`: own listener `HOMEOS_HA_PORT` (default `8124`, `off` = none) → `httputil.ReverseProxy`
    to `homeAssistant.url`. Removes `X-Frame-Options` and CSP `frame-ancestors`; WebSocket passes through;
    never adds `X-Forwarded-For` (HA answers 400 to proxies it doesn't trust) and drops inbound
    `X-Forwarded-*`; strips the `hos_ha` / `CF_Authorization` cookies and `Cf-Access-Jwt-Assertion` before
    HA; rewrites `Origin` to HA's.
  - Gate: `GET /api/homeassistant/ticket[?back=1]` (Home OS session) signs `t1.<b64 JSON{exp,n,b}>.<HMAC>`
    (60 s, nonce single-use in memory, key = KV `ha_relay_secret`); `/__homeos/enter?t=` swaps it for cookie
    `hos_ha` = `c1.<exp>.<mac>` (30 days, HttpOnly, SameSite=Lax, Secure on https / `X-Forwarded-Proto`).
    Everything else without the cookie → 401. `/__homeos/ping` (CORS with credentials) →
    `{relay, enabled, session}`.
  - serverconf `homeAssistant {enabled, mode: relay|direct, url, relayLan, relayPublic, relayAccess}`;
    `relayAccess` defaults to true. Frontend `useHaFrame` (HomeAssistantUI.jsx): LAN mode → `relayLan` or
    `http://<host>:8124`; tunnel mode → `relayPublic`; ping fails while behind Access → the **whole window**
    goes to `relayPublic/__homeos/enter?t=<back ticket>` (Access sign-in is top-level, it can't run inside a
    frame on another site), the relay sets its cookie and redirects to `Home OS/?open=hos-homeassistant`
    (App.jsx opens the app once apps + network mode are loaded). A second failure within 120 s
    (`sessionStorage homeos_ha_bounce`) shows "Cloudflare Access doesn't let the frame through" (SameSite
    Lax + same parent domain) instead of looping.
  - **Tested:** `go test ./internal/harelay` (no ticket, reuse, tamper, expiry, WebSocket echo, header and
    cookie stripping); real HA 2026.12 with `X-Frame-Options: SAMEORIGIN` back on → Home OS (LAN,
    localhost:8085) → relay localhost:8124 → HA login inside the frame → dashboard (WebSocket) → reopen
    without signing in again. **Fake Cloudflare Access** (Go, scratch only: TLS edge for
    `home.example.test` → Home OS and `hos-ha.example.test` → relay, both behind "Access"; sign-in page on
    another site `login.cfaccess.test`; `CF_Authorization` host-only, Secure, HttpOnly, SameSite=Lax;
    Chromium `--host-resolver-rules`): sign in to Access for Home OS → tap HA → window bounces through
    Access (auto, team session; and with the Access page shown when the team session was cleared) → back
    to Home OS → frame opens HA, both `CF_Authorization` and `hos_ha` sent with every frame request
    (same-site) → HA login → dashboard → reload + reopen without any bounce. Loop case → the error page.
    curl: no cookie → 401, forged ticket → 403.
  - **Not tested:** real Cloudflare Access / Tunnel, Safari / iPhone (WebKit isn't in the sandbox; same-site
    cookies should be first-party for ITP), Access cookie SameSite=None/Strict settings of the owner.

## 0.9.0 — start here (written 2026-12-03, after releasing 0.8.0)

**Owner's rule for the session that released 0.8.0:** after the release that session only *fixes
bugs in 0.8.0* — no new features. Everything new goes to 0.9.0.

### 0.9.0 feature: Home Assistant as a core app (owner's plan, 2026-12-03)
- New section **Settings → Home Assistant** (server-side setting, like Settings → AppManager Pro /
  OmniDrive Pro in `ServerSettings.jsx`):
  - an **on / off switch** for the Home Assistant integration;
  - the **address** of the Home Assistant server to open: a web address (`https://ha.example.com`)
    or a LAN IP / host + port (`http://192.168.1.20:8123`) — any Home Assistant server the owner
    wants, not only a container Home OS found on this host (keep sample values only in the repo,
    never the owner's real IP / domain).
- When it's on:
  - a **Home Assistant icon appears on the home screen** (`hos:home-assistant` already exists),
    and it behaves like a core app (can't be removed while the switch is on; turning the switch
    off removes it again);
  - it opens **like AppManager**: full screen inside Home OS, **no address bar / browser chrome**,
    the round back button to Home OS (same viewer as the AppManager core app in `App.jsx`).
- Things to work out when building it:
  - Home Assistant sends `X-Frame-Options: SAMEORIGIN` / CSP and uses WebSockets (`/api/websocket`)
    and absolute paths (`/frontend_latest/…`, `/auth/…`): check whether `/proxy/{id}/` can carry it
    (HTML/JS path rewriting is hard — HA's frontend has no base-path option) or whether a
    **separate port / host-based proxy** (e.g. a dedicated listener that proxies everything to HA)
    is needed. Opening HA's own URL directly in the iframe only works when HA allows framing
    (`http: use_x_frame_options: false` in HA's `configuration.yaml`) — the settings page should
    explain that.
  - Owner's info (2026-12-03): **Home Assistant already works fine as its own PWA on the owner's
    iPhone** (HA added to the home screen, top-level page). So HA itself, its login and WebSocket are
    fine on that phone; what's new in 0.9.0 is only showing it *inside* the Home OS window. Inside an
    iframe the differences are: framing must be allowed (XFO / CSP), and iOS partitions storage of a
    cross-site iframe, so HA will ask to log in once inside Home OS (its own PWA login isn't shared)
    unless HA is served same-origin through Home OS. Don't navigate the Home OS PWA itself to HA's URL
    as a fallback: iOS then shows the out-of-scope Safari bar (the owner wants no address bar).
  - **Agreed with the owner (2026-12-03), do this first in 0.9.0:** the owner's HA "PWA" is HA added
    from Safari to the home screen — a standalone top-level window, not an iframe, so it proves
    nothing about framing. Plan: run a **real Home Assistant container in the sandbox** and try
    (1) Home OS proxying HA itself (same origin: no framing block, maybe no second login — check
    absolute paths `/frontend_latest/`, `/auth/`, `/api/websocket`; a dedicated port / host may be
    needed) and (2) iframe to HA's own URL with `http: use_x_frame_options: false` in HA's
    `configuration.yaml` (one extra login inside Home OS). Pick what works, explain the HA-side step
    on the settings page if one is needed, and send the owner screenshots before releasing.
  - Login: HA has its own login (long-lived tokens / trusted networks). Iframe login on iPhone
    PWA must work (cookies → HA uses localStorage tokens, so same-origin matters).
  - Address check: test button (`GET /api/` with no token answers 401 = reachable HA).
  - i18n vi + en, vector icons only, Playwright screenshots, Go tests.

### Bug fixes after the 0.8.0 release (owner's iPhone, 2026-12-03) — released as 0.8.1
- Owner's iPhone (iOS, Home OS PWA): Settings → About shows `bar black · safe-area 62px` — iOS draws
  the page under the status bar even with `apple-mobile-web-app-status-bar-style=black`, and a frame
  gets the same `env(safe-area-inset-top)`. So the core AppManager viewer no longer pads the top
  (AppManager pads itself: 62 + 8). Never pad the status bar in both the host and the frame.
- Core apps: `findMovedContainer` (cmd/server/appmanager.go) re-links a pinned app whose container
  was recreated and that no longer matches by name (same host:port, else core kind from icon / name);
  `coreName` gives fixed names (**App Manager**, **Files**); a hand-pinned link to a core container
  becomes the core app. Reproduced the owner's bug on 0.8.0 (renamed + recreated → not core + a
  duplicate "Appmanager Pro" icon) and checked the fix in the sandbox.
- Files (OmniDrive) viewer is seamless now (`data-core-viewer="files"`, status area `#0b162c`,
  round back button `data-core-back`). OmniDrive's own embed mode (back button in its header, theme)
  is still for 0.9.0.

- 0.8.2: Weather pager mounts the neighbour pages (index ± 1, keyed by place store) only while a
  swipe runs (`peek`), slides to the neighbour and makes it current in place; dots fade (`dotsOn`).
  `sheet-open` is ref-counted (several WeatherAppInner can be mounted).

### Next session (owner ended the 0.8.x day on 2026-12-03)
- Start by asking the owner how 0.8.2 behaves on the iPhone: AppManager top (no gap), core names
  App Manager / Files, Files full screen + round back button, Weather swipe + dots.
- Then 0.9.0: Home Assistant as a core app (plan above; try it with a real HA container first).

### Left over from 0.8.0 (do / check in 0.9.0)
- **Not tested on the owner's iPhone yet** (ask first): Bark timer alarm and calendar alerts on a
  real phone; widget drag by finger; Weather swipe between places; the lower nav bar (22 pt from
  the bottom) next to the home indicator; icon sharpness (WebP); new-event glass sheet; SSO inside
  the AppManager frame.
- **AppManager Pro 0.29 is not released** (repo `appmanager-pro`, notes in `RELEASE_NOTES_NEXT.md`):
  the Home OS → AppManager SSO only works once it is. Until then AppManager asks for its password.
  AppManager image with the SSO code was not built in the sandbox (ran the code in python:3.13-slim).
- **OmniDrive Pro branch not merged** (`omnidrive-pro-docker`, branch
  `claude/roadmap-dev-notes-review-zdf8o0`: read-only tokens `odp_…`, `/__wpro_api/v1/…`, proxy
  prefix hidden in titles). The Storage widget needs it. OmniDrive image itself never built /
  tested in the sandbox (Alpine apk mirror blocked).
- Files app: OmniDrive embed mode (back to Home OS, theme), SSO Home OS → OmniDrive, file picker
  for wallpapers / icons, Home OS backups into OmniDrive.
- AppManager: error message of a failed update job (`result.message`) not checked against a real
  failure.
- In-app bottom bars (Clock / Weather / Calendar) were not lowered with the home nav bar — ask the
  owner whether they should match.
- Ideas still open: Web Push when a timer ends (Bark covers it today), precipitation map in
  Weather, dragging a widget to another page, dragging apps into the dock, more widgets
  (per-container CPU / RAM, network, uptime, bookmarks), Calendar week / day / list view and
  search, Notes rich text / folders, Spotlight web search + keyboard navigation, Search pill
  IntersectionObserver rewrite.

## 0.8.0 — what was done (released 2026-12-03 as 0.8.0)

Owner's iPhone report after 0.7.9: timer doesn't ring / vibrate, the "Time's up" banner covers the top bar,
world clocks can't be reordered, widget drag is hard; Weather can't swipe between places or reorder them
(GPS place must stay first). All fixed on the branch (see CHANGELOG → Unreleased):
- Timer alarm through **Bark** from the server (`watchTimers` in `cmd/server/clock.go`, `monitor.Alarm`:
  sound `alarm`, `call=1`, `level=timeSensitive`; setting `notify.timers`, default on). iOS Safari has no
  vibration API and suspends JS in the background, so Bark is the only way to ring a closed PWA. In-page
  chime: `unlockAudio` on every gesture + `navigator.audioSession.type = 'playback'`, repeats every 3 s.
- `TimerAlert` banner now at the bottom (`--dock-space`).
- `components/DragSort.jsx` (`useDragSort` + `DragHandle`): pointer-event list reorder used by world
  clocks (`PUT /api/clock/cities/order`) and Weather places (`settings.weatherPlaces`).
- Widget drag: touch events bound on the widget element (iOS lost pointer events after React moved it).
- Weather pager in `WeatherApp` (touch swipe, rubber band, page dots; ignores the hourly strip).
- **OmniDrive Pro = core Files app** (owner chose it first): OmniDrive branch adds read-only tokens
  (`odp_…`, `/__wpro_api/v1/info|storage|list`, nginx location without auth_request, Python checks the
  token; management in Security modal, admins with a web session only). Home OS: `internal/omnidrive`,
  `cmd/server/omnidrive.go`, `coreOf` → "files", serverconf `omniDriveUrl/omniDriveToken`, Settings →
  OmniDrive Pro, `StorageWidget` (`components/OmniDriveUI.jsx`), `openFiles(path)` opens
  `/proxy/{id}/<folder>/`.
- Tested in the sandbox: Go tests, real Bark payload against a fake Bark server, Playwright touch drags
  (CDP touch events) for widgets / world clocks / places / weather swipe, OmniDrive's real `wpro_api.py`
  in a python:3.13-alpine container (tokens, path escape, token refused on non-v1 routes), Home OS ↔
  that API. **Not tested:** the OmniDrive image itself (sandbox can't reach Alpine's apk mirror, so nginx
  + fancyindex UI, the token UI and OmniDrive inside the Home OS proxy were not run), anything on the iPhone.
- Next: owner tests on iPhone + merges OmniDrive branch (its bot bumps the version on `main`); then
  OmniDrive embed mode (back button, theme), SSO Home OS ↔ AppManager / OmniDrive, remaining B/B2 items.

- Corner style inside the built-in apps was tried and **reverted** (owner 2026-12-03: the square look inside Clock / Weather / Calendar / Notes was ugly). The apps keep their own fixed iOS radii whatever Settings → Appearance says; don't bring it back without asking.
- Weather glass: `.wx-app-card`, `.wx-glass`, `.wx-glass-inset`, `.wx-place-card`, `.wx-search` in `index.css`. Bottom bar = back · locate (`data-weather-locate`, centred) · list; page dots float above it.
- OmniDrive (repo omnidrive-pro-docker): footer.html strips the Home OS proxy prefix `/proxy/<id>` (from `window.__homeosShim`) from the title / breadcrumbs, same as the Home Assistant ingress prefix.

- **SSO Home OS → AppManager (done on the branch):** serverconf `appManagerSsoCode` (`hos_…`, never in `Public()`, only `appManagerSsoCodeSet`; `clearAppManagerSsoCode` removes it), `appmanager.SignTicket` (format shared with AppManager `app/core/homeos_link.py`: `v1.<b64url JSON {iss:homeos,user,iat,exp,nonce}>.<b64url HMAC-SHA256(code, "v1."+mid)>`, 60 s), `GET /api/appmanager/sso?app=&next=` → 302 to `/proxy/<id>/api/auth/homeos?ticket=&next=` (no code → `/proxy/<id><next>`). App.jsx opens the AppManager iframe through it. Needs AppManager 0.29 (not released yet). Tested with a real AppManager container (from the branch) behind the Home OS proxy: fresh browser lands signed in, wrong / reused ticket → login page.
- Owner's iPhone screenshots (2026-12-03): Clock widget M looked overflowing → `aspect-[2.15/1]` + cqw padding; new-event sheet was flat black → glass (`bg-[#16161c]/75` + blur); app icons looked jagged / badly composed on the iPhone → redrawn inside the safe area and served as 512 px **WebP** (`assets/render-app-icons.js` after `gen-app-icons.py`; bump `HOS_ICON_REV`). Bottom nav lowered: `--nav-bottom: max(safe-bottom - 12px, 12px)` (index.css) used by QuickNav / AppDock / `.quicknav-pos` / `--dock-space` (owner: "like the Claude app's bar"). In-app bottom bars (Clock / Weather / Calendar) were left as they are.

## 0.8.0 — start here (written 2026-12-03, after 0.7.9; history)

v0.7 ended at **0.7.9** (owner's decision). Everything still open from 0.7.x is listed in the
"0.8.0 backlog" section below (A = test on the iPhone, B / B2 / B3 / B4 = known gaps per release,
C = feature plan). Suggested order for the 0.8.0 session:

1. **Ask the owner what they saw on the iPhone** after 0.7.9 and fix that first. Most likely spots:
   - Clock app: timer chime / vibration (iOS needs one tap first), wheel picker feel, the timer banner
     covering the top bar, world-clock times after a DST change.
   - Weather: real Open-Meteo answers through `/api/weather`, `/air`, `/search` (never reachable from
     the sandbox), saved places, "Use for widgets".
   - Widget shapes (XS short / S square), Calendar XS, Clock XS/S with and without weather, plain
     clock with seconds / AM-PM on 320-px phones and landscape.
2. **Small leftovers from 0.7** (quick wins): swipe between saved weather places (iOS page dots);
   reorder world clocks by drag (API `PUT /api/clock/{kind}/order` exists); Timer / Stopwatch /
   Countdown widgets for the home screen; Web Push for a finished timer when Home OS is closed;
   precipitation map in Weather; dragging a widget to another page; apps into the dock.
3. **0.8.0 feature:** OmniDrive Pro as a core *Files* app (plan in section C) — needs push access to
   `boystyle2010/omnidrive-pro-docker`; then single sign-on Home OS ↔ AppManager / OmniDrive (signed
   header or OIDC — never trust an unsigned header).

Rules that still apply: talk to the owner in Vietnamese; code / commits / CHANGELOG in English; vector
icons only (no emoji); the Weather widget always keeps its sky colours; keep vi / en i18n keys in sync;
release only when the owner asks (`release.yml` dispatch, see "How to release").

## ⏭️ 0.8.0 backlog — everything left over from 0.7.x (written 2026-12-02)

State: **Home OS 0.7.9** and **AppManager Pro 0.28.1** are released; `main` = released code.
The owner decided: every remaining bug / gap below moves to **0.8.0**. Start the 0.8
session by asking the owner which of these they saw on the iPhone, then fix those first,
then the 0.8 feature (OmniDrive Pro as a core app, see further down).

### A. Not tested on a real device yet (ask the owner first)
- Search sheet (slides up, field above the iOS keyboard via `visualViewport` in `HomeDock.jsx`)
  and the keyboard opening on tap.
- Calendar / Notes apps now draw the Home OS wallpaper (`AppScreen` gets `wallpaper` from App,
  dim layer, `.ios-top-blur` progressive blur) — check on iPhone that no black/navy strip remains.
- GPS permission prompt only once (`weather.js` rules), weather effects smoothness on older
  iPhones, Search pill / page-dots glass, update badges and AppManager actions on real apps
  (a real *Update* through Home OS was only tested against a fake AppManager).

### B. Known limitations / bugs to fix
- Fixed iPhone-like pages (0.7.4) were **removed** after owner feedback (rearranging got hard);
  pages scroll vertically again. Don't bring it back without asking. Leftover limits: no dragging
  an icon to the screen edge to change page (use the Edit sheet's *Home screen page*).
- Search pill hides itself with `elementFromPoint` checks (scroll + every 1.2 s) — fine but a
  candidate for an IntersectionObserver rewrite.
- Notes: first line isn't bold in the editor (plain textarea), no folders, no rich text,
  the Notes widget can't be pinned to one specific note (only via 0.6 migration / `noteId`).
- Calendar: no reminders (planned: Bark), no week/day/list view, no search inside the app,
  multi-day events show a chip on every day; lunar dates use UTC+7 (Vietnamese calendar) and
  *every lunar year* repeats skip leap months.
- AppManager link: no single sign-on (AppManager asks for its own login once inside the frame);
  failed update job messages (`result.message`) not verified against a real failure; status is
  cached 60 s.
- Dock with app icons: max 5 apps, chosen in Settings only (no drag into the dock).
- Spotlight: apps / notes / events only (no web search, no keyboard navigation).
- Icons: when `assets/gen-app-icons.py` is re-run, bump `HOS_ICON_REV` in `AppIcon.jsx`
  (Safari kept old SVGs before 0.7.1).
- Clock widget: sizes XS / S / M (old L maps to M via `legacy`); the forecast card lives in the
  separate Weather widget.

### B2. Added after 0.7.4 — check / finish in 0.8.0
- **Weather app** (`WeatherApp.jsx`) and the server weather API (`internal/weather`, routes in
  `cmd/server/main.go`): never tested against the real Open-Meteo (the sandbox blocks it) — check on
  the owner's server that `/api/weather` and `/api/weather/air` answer, that the X-Weather-Stale
  fallback works, and units in °F (wind mph, rain inches). No precipitation radar map yet (owner's
  iOS screenshots show one: needs a map/tile source). Refresh button re-mounts the app.
- Weather widget always keeps its sky colours (owner: "đặc trưng") — never apply the solid
  background to it.
- XS widget size (status, calendar, notes, weather, updates), widget drag in edit mode
  (`startWidgetDrag` in `App.jsx`, only within one page), clock variant `plain` (centred), Search
  sheet at the bottom (closes on empty tap, keyboard offset via `visualViewport`), Calendar/Notes on
  the wallpaper (`AppScreen` dim gradient + `.ios-top-blur` starting at `--base`). All only tested in
  Playwright — ask the owner how they behave on the iPhone (finger drag, keyboard, status bar).
- Ideas the owner liked but not done: precipitation map, moonrise time, weather "averages" tile,
  dragging a widget to another page, dragging apps into the dock.

### B3. Added in 0.7.7–0.7.8 — check in 0.8.0
- Widget shapes (`Widgets.jsx` → `WidgetFrame`): XS = `aspect-ratio 6/5`, S = `1/1`, M / L follow
  content; types with `freeHeight` in `constants.js` (Notes, Updates) always follow content (text
  would overflow a fixed shape). The grid is `items-start` — widgets no longer stretch to the
  neighbour's height. Saved Clock / Server widgets that were `sm` now show the new square S (the old
  short tile is XS). Ask the owner whether this migration was fine on the iPhone.
- Small tiles size their text in `cqw` (the tile is the `@container`): Clock XS/S (`SmallClock`),
  Server XS/S (`SystemBento`), Calendar XS. Note: `cqw` resolves against the nearest *ancestor*
  container, so put `@container` on the tile and the `cqw` styles on a child.
- Plain clock M is bigger (124 px, 88 px with seconds / AM-PM). Check on the owner's iPhone that
  seconds + AM/PM still fit in landscape and on 320-px phones (only checked in Playwright).
- Owner's design choices (2026-12-03): Calendar XS text left-aligned beside the day (not pushed
  to the right edge); Clock with weather stays left-aligned (not centred) — only the 2-line plain
  clock is centred.

### B4. Added in 0.7.9 — check in 0.8.0
- **Clock app** (`ClockApp.jsx`, icon `ClockIcon.jsx`, backend `internal/db/clock.go` + `cmd/server/clock.go`,
  table `clock_items` kind city / timer / countdown / stopwatch, data as JSON). Owner asked to replace
  Alarms because a web app can't ring while closed → *Countdowns* tab. Times are integer Unix ms (the
  server rejects floats — round anything derived from `skew`). Writes are queued in the app and the
  15 s re-read is skipped while writes are pending (else a stale read dropped laps). Timer alerts:
  `useTimerAlerts` in `App.jsx` polls every 60 s + the `homeos:clock` event; sound via Web Audio is
  unlocked on the first tap (iOS rule). Not tested on the iPhone: sound / vibration, wheel picker feel.
  Ideas: timer + stopwatch widgets, analog world-clock view, reorder cities by drag (API exists:
  `PUT /api/clock/{kind}/order`), Web Push when a timer ends with Home OS closed.
- **Weather places** (`WeatherPlaces.jsx`): `settings.weatherPlaces` [{name, region, lat, lon}] (max 20);
  each saved place keeps its own device cache (`placeStore`). Place search goes through
  `/api/weather/search` (Open-Meteo geocoding, cached) — untested against the real service. No swipe
  between places yet (iOS has page dots).
- App status widget XS / S now share one layout (title on top, ring centred).

### C. 0.8.0 feature plan (unchanged)
- OmniDrive Pro as a core *Files* app (token API, deep links, storage widget, file picker,
  Home OS backups into OmniDrive) — needs push access to `boystyle2010/omnidrive-pro-docker`.
- Then: SSO between Home OS and AppManager / OmniDrive (signed header or OIDC — never trust an
  unsigned header), calendar reminders, more widgets (per-container CPU/RAM, network, uptime,
  bookmarks).

## Start here (state after 0.7.0, written 2026-12-02)

- Released: **Home OS 0.7.1** (0.7.0 + fixes) (GitHub Release + ghcr image) and **AppManager Pro 0.28.0**
  (embed mode for Home OS). Work branch was `claude/cool-hypatia-9chofb`, merged into `main`.
- **Next session = 0.8.0** (owner will open a new session). Planned for 0.8 (from ROADMAP):
  OmniDrive Pro as a core app ("Files": token API, deep links, storage widget, file picker,
  backups into OmniDrive) — needs push access to `boystyle2010/omnidrive-pro-docker`.
- Leftovers from 0.7 worth doing first if the owner reports problems:
  SSO between Home OS and AppManager (AppManager still asks for its own login once inside the
  frame), picking one specific note for a Notes widget, calendar reminders (Bark), dragging an
  icon to the screen edge to change page, dragging apps into the app-icon dock.
- Not tested on real hardware yet: iPhone PWA (GPS prompt once, page swipe, weather effects,
  status bar), owner's CasaOS server, AppManager update through Home OS on a real app.
- Owner workflow reminder: talk Vietnamese, send Playwright screenshots (390×844, scale 2),
  say clearly what was really tested. Release = move `[Unreleased]` → `[x.y.z] - date`,
  push `main`, dispatch `release.yml` with `version` (gh api works:
  `gh api -X POST repos/boystyle2010/home-os/actions/workflows/release.yml/dispatches -f ref=main -f 'inputs[version]=x.y.z'`).

### 0.7 UI map (where things live)
- Pages: `App.jsx` — settings `pageCount` (≤6), `appPage {appId: index}`, widget `page`;
  pager = `.home-pager` / `.home-page` (CSS scroll-snap, `index.css`); `addPage/removePage/
  moveAppToPage/goPage`. Search pill + dots + Spotlight + app-icon dock + header NavMenu:
  `components/HomeDock.jsx` (pill hides itself when an icon/widget is under it — `data-away`).
  Settings: `navContent: 'tabs'|'apps'`, `dockApps` (≤5) in SettingsView → Navigation bar.
- Icons: `assets/gen-app-icons.py` → `frontend/public/icons/apps/*.svg` (opaque, full-bleed,
  no frame — owner asked "không lồng khung"); glyph icons style `ios` in `AppIcon.jsx` are
  opaque gradients too (`.hos-solid`).
- Weather: `weather.js` (cache/retry/GPS rules), `WeatherWidget.jsx` (`WeatherCard` S/M/L,
  M variants `hourly`/`week`, animated `WxIcon`, `WxFx` background effects), CSS `wxfx-*` /
  `wxi-*` at the end of `index.css`; all animations stop with `.no-motion` / reduced motion.
- Widget variants: `WIDGET_TYPES[type].variants` + `variantSize` in `constants.js`.

## 0.7 — what exists now (2026-12-02)

- Backend: `internal/db/pim.go` (tables `cal_events`, `notes`; validation; backup includes them),
  `cmd/server/pim.go` (`/api/calendar/events`, `/api/notes` CRUD), `internal/appmanager`
  (Bearer-token client, 60 s status cache, actions start/stop/restart/update/check, jobs),
  `cmd/server/appmanager.go` (`coreOf()` = label `homeos.core: apps` or AppManager name/image;
  `/api/appmanager/status|apps/{name}/{action}|jobs/{id}`). The token is in `serverconf`
  (`appManagerToken`), removed from every browser answer by `Config.Public()`; an empty token in
  PUT keeps the saved one, `clearAppManagerToken: true` removes it. `/api/apps` now returns
  `container` (live container name) and `core`; the core app is added even when not pinned and is
  hidden from Discover.
- Frontend: `weather.js` (cache, retries, GPS rules, shared `weatherFix` setting), `lunar.js`
  (Hồ Ngọc Đức algorithm, UTC+7), `pim.js` (shared store + repeat expansion incl. lunar-yearly),
  `PimWidgets.jsx` (Calendar / Notes widgets, `BuiltinAppIcon`), `BuiltinApps.jsx` (Calendar and
  Notes apps), `WeatherWidget.jsx` (`WeatherCard`, animated `WxIcon`, `WxFx` effects; CSS at the end
  of `index.css`), `AppManagerUI.jsx` (status hook, Updates widget, edit-sheet actions).
  Built-in apps are rows in `apps` with ids `hos-calendar` / `hos-notes` and `openMode: builtin`.
  Widget variants: `WIDGET_TYPES[type].variants` + `variantSize` (calendar S: date/month,
  weather M: hourly/week).
- AppManager side (repo `appmanager-pro`, `RELEASE_NOTES_NEXT.md`): `?embed=homeos&theme&accent&lang`
  (`templates/_embed.html`, kept through the login page), `?app=<container>` deep link,
  postMessage `homeos:ready|close|changed`, optional `EMBED_ORIGINS`.
- Tested in the sandbox: Go tests, a real AppManager (uvicorn) behind an nginx container named
  `appmanager-pro` with real dockerd (core detection, token status, restart through Home OS,
  embed + back button + deep link), Playwright screenshots 390×844. Not tested: iPhone PWA GPS
  prompt behaviour, the owner's CasaOS server.
- Open: SSO between Home OS and AppManager, note picker for the Notes widget, event reminders.

## Original plan: 0.7 — AppManager Pro as a core app (agreed plan: "level 2")

Both companion apps keep their own containers; Home OS treats them as built-in.
Repositories: `boystyle2010/appmanager-pro` (Python/FastAPI) and
`boystyle2010/omnidrive-pro-docker` (nginx + Python API generated by
`entrypoint.sh`). Changing them needs push access added to the session.

AppManager Pro (do first — it already has what's needed):
- API tokens exist (`Authorization: Bearer amp_…`, read/update/full, IP
  allow-list, OpenAPI at `/openapi.json`), and OIDC SSO.
- Home OS side: fixed "Apps" entry (dock/home, not removable) detected by a
  label such as `homeos.core: apps`; seamless full-screen view; update badges
  on tiles; "updates" widget; start/stop/restart/update in the edit sheet via
  the token (Home OS keeps the read-only Docker socket).
- AppManager side: allow being embedded by Home OS (it sends clickjacking
  protection and checks Origin on writes — use `ALLOWED_ORIGINS` or an
  "embedded in Home OS" mode); accept theme/accent parameters; deep link to one
  app (e.g. `?app=<name>`).
- Single sign-on: signed header from Home OS or OIDC. Any trusted header must
  be signed and only accepted from Home OS (a forged header once bypassed the
  PIN — see `internal/auth`).

OmniDrive Pro (later, 0.8):
- First in OmniDrive: scoped API tokens (never allow `/__wpro_api/exec`),
  documented API, deep links to a folder, theme parameters, Home OS sign-in.
  Consider moving the Python API out of `entrypoint.sh` into its own file.
- Then in Home OS: fixed "Files" entry, storage / recent-files widgets, a small
  native file picker (wallpaper, icons), Home OS backups into OmniDrive.
  WebDAV/SMB stay direct to OmniDrive (not through the Home OS proxy).

More widgets (any release): per-container CPU/RAM, network throughput, uptime,
bookmarks.
