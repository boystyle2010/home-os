# Roadmap

Ideas agreed for upcoming Home OS releases. Items move to `CHANGELOG.md` when they ship.

Hand-off notes for the next work session (state, release steps, rules, 0.7 plan): [`docs/DEV_NOTES.md`](docs/DEV_NOTES.md).

## Next (week from 2026-12-07)

- OmniDrive Pro: Tailwind v4, faster folder opening (T1–T10), split `footer.html`; then the Go server (OmniDrive `docs/PLAN.md`).
- Fix bugs in the current versions (Home OS 0.18.2, AppManager 0.35.4, OmniDrive, Ubuntu Update 0.6.0, Backup Manager Pro 1.1.11) if any are found on the iPhone.
- Owner's iPhone check of 0.11.0 + 0.11.1 (update through AppManager from an icon / About, touch drag between pages / into the dock, Notes format bar above the keyboard, real radar tiles, Network / container widgets on the real server).

## Released in 0.18.2

- Cloudflare Access still asks for the PIN, Allow zoom switch for the home-screen app, family copyright in About.

## Released in 0.18.1

- Settings keeps the scroll on Back, clearer user account card, Instant unlock title, no zoom in the PWA.

## Released in 0.18.0

- Account & security redesign, sign-in history and activity log, PIN auto-unlock, new PIN keypad without lag, sign-in screens follow the corner style.

## Released in 0.17.2

- Live projector light, no home flash before sign-in with the splash off, eye blink fix, robot rises on its own layer.

## Released in 0.17.1

- Settings glow seam fixed, smoother lock screen on iPhone.

## Released in 0.17.0

- Robot carries in the server box, tap reactions, promo-style futuristic background and floating glass card.

## Released in 0.16.4

- Status bar back to opaque, smaller back/close buttons in Settings, smooth drop-in of the Hologram robot.

## Released in 0.16.3

- Translucent status bar when launched on the lock screen, smoother jump of the Hologram robot.

## Released in 0.16.2

- Dark status bar colour behind the lock screen, the little robot's hand no longer cut off on iPhone.

## Released in 0.16.1

- Lock screen covers the whole screen, clearer Robot entrance, remember switch; Hologram style gets a little robot sitting on the card that jumps down to play.

## Released in 0.16.0

- Settings in the AppManager / OmniDrive style (cards, buttons, back/close buttons), a fuller About page (`GET /api/system/about`).

## Released in 0.15.1

- Cloudflare Access no longer skips creating the first account; it signs in the account with the same email, Sign out works (cookie `homeos_cf_skip`). Sign out also on the main Settings page.

## Released in 0.15.0

- Accounts: first-run administrator, admin-created accounts, password + 30-day remember, TOTP 2FA with backup codes, OpenID Connect SSO, per-account PIN unlock; Settings pages for your account, user accounts and SSO.
- Lock screen styles Hologram / Robot / Classic (Robot: climbs out of a hole, waves, portrait and landscape layouts); Go 1.27.
- Owner to try on the iPhone: create the admin (old PIN migration), PIN unlock, 2FA, Robot layouts upright and sideways.

## Released in 0.14.7

- Navigation bar no longer jumps up after the splash screen: the splash exit zoom moved from `#root` to `[data-pager]` (a transform on `#root` moved the fixed bars); the 0.14.6 `vp-settling` workaround removed.

## Released in 0.14.6

- Widget groups in Add a widget; no navigation bar jump at launch on iPhone.

## Released in 0.14.5

- OmniDrive / AppManager widgets no longer stick on a cached error ("context canceled"); fixed title in Add a widget.

## Released in 0.14.4

- Edit mode: tap a widget to show its controls (only one at a time), no more overlapping toolbars.

## Released in 0.14.3

- Distinct names for the two server widgets: Resources (CPU / RAM / SSD / running apps) and Server overview (with network and uptime).

## Released in 0.14.2

- Fix: no dark flash before the light theme at start (look of the last session kept on the device).

## Released in 0.14.1

- Settings → Appearance → App start: Splash screen switch + Preview (rows like OmniDrive / Backup Manager).
- Glass preview visible in light mode; app icons level with widgets on pages without widgets.
- Fix: core / label apps (Ubuntu Update, Backup Manager, …) keep their place after a drag.

## Released in 0.14.0

- Backup Manager Pro as a core app (opens seamlessly, signed in with a one-time ticket; Settings → Connected apps → Backup Manager Pro). Released with Backup Manager Pro 1.1.0.

## Released in 0.13.0

- Ubuntu Update as a core app (own icon, opens seamlessly, signed in with a one-time ticket). Settings → Connected apps groups AppManager Pro, OmniDrive Pro, Home Assistant and Ubuntu Update. Released with Ubuntu Update 0.6.0 (progress panel, schedule, notifications, all packages, splash).

## Released in 0.12.0

- Splash screen when Home OS starts (icon drawn piece by piece, circular reveal), switch + Preview in Settings → Behaviour. Released with AppManager 0.33.0 (same splash, compose save with a 2-minute background watch and automatic restore).

## Released in 0.11.1

- Every app update goes through AppManager (backup, health check, automatic rollback): blue dot on an icon → Update, a bar inside opened apps, and Update in About of Home OS, OmniDrive and AppManager with a progress bar. Server widget (CPU / RAM / disk rings, network, uptime). Fixes: widget gallery style buttons, blank in-app browser after a web search, Uptime S, Network XS graph.

## Released in 0.11.0

- Precipitation map in Weather, drag a widget / icon to another page, drag apps into the dock, widgets for CPU / RAM per container, network, uptime and bookmarks, Calendar day / week / list views + search, Notes formatting + folders, search engine choice for Spotlight.

## Released in 0.10.1

- Web Push for Clock timers and Calendar reminders (Settings → Notifications), Spotlight web search + keyboard, Home Assistant scrollbar hidden.

## Released in 0.10.0

- Single sign-on Home OS → Files (OmniDrive), wallpaper / icon picker from Files, Home OS backups into an OmniDrive folder (daily), Files follows the Home OS corner style, redesigned unsaved-changes capsule.

## Released in 0.9.1 – 0.9.2

- Home Assistant: Cloudflare relay whenever Home OS is on https, icon appears at once, sign-in remembered on the Home OS server, no light flash on reload, glass back button on the right.

## Released in 0.9.0

- **Home Assistant as a core app** — released in 0.9.0 (needs the owner's iPhone check): Settings → Home Assistant with an on / off switch and the address of any Home Assistant server (web address or LAN IP + port). When on, a Home Assistant icon appears on the home screen and opens full screen inside Home OS like AppManager Pro (no address bar, back button to Home OS). Opens through a Home OS relay (port 8124, one-time ticket, Cloudflare Access in front away from home) so Home Assistant needs no change. Details in [`docs/DEV_NOTES.md` → 0.9.0](docs/DEV_NOTES.md).
- Leftovers from 0.8.0 (iPhone checks, OmniDrive embed mode / SSO, file picker, backups into OmniDrive, more widgets) — same section.

## Shipped in 0.8.0

- OmniDrive Pro as the core *Files* app + Storage widget, SSO Home OS → AppManager, calendar alerts and timer alarms via Bark, Timer & Stopwatch widget, Notes widget note picker, Weather swipe / reorder / glass look. Full list in `CHANGELOG.md`.

## Shipped in 0.7.0

- Done on the branch (see `CHANGELOG.md` → Unreleased): AppManager Pro as a core app (seamless view, update badges, Updates widget, container actions), Calendar and Notes apps + widgets + grid icons, Apple-style Weather widget with effects, weather / GPS fixes.
- Still open for 0.7: **single sign-on** between Home OS and AppManager (today AppManager asks for its own login once inside the frame), a picker to pin one specific note to a Notes widget, event reminders (Bark).
- **More widgets** — per-container CPU/RAM, network throughput, uptime, bookmarks.

## To discuss: integration with OmniDrive Pro and AppManager Pro

Both apps already run next to Home OS on the same server. Nothing below is
decided yet — these are starting points for a later release.

> Icons are ready: Home OS ships its own icons for OmniDrive Pro, AppManager Pro and CasaOS Backup Manager (`hos:omnidrive`, `hos:appmanager`, `hos:backup-manager`), so the two core apps can appear as built-in Home OS apps.

### OmniDrive Pro (file manager)

What it offers today: web file manager on port 8090, WebDAV / SMB / SFTP / FTP,
storage analytics, share links with expiry, its own login (HMAC session cookie).

- **Storage widget** — disk usage / per-folder breakdown from OmniDrive on the Home OS home screen (fits with the planned widget gallery).
- **Folder shortcuts** — pin favourite folders to Home as icons that open OmniDrive directly in that folder (needs a deep-link URL format in OmniDrive).
- **Home OS backups to OmniDrive** — save the Home OS settings backup (`/api/backup/export`) into an OmniDrive folder on a schedule.
- **Uploads** — pick icons and wallpapers from OmniDrive instead of only from the phone.
- Open question: does the in-app proxy keep OmniDrive's login, uploads and WebDAV working, or should OmniDrive always open directly?

### AppManager Pro (container manager)

What it offers today: update checks by registry digest, compose editor with
rollback, per-app actions, API tokens, its own notifications.

- **Update badges** — show "update available" on Home OS tiles using AppManager's API (with an API token), instead of Home OS checking registries itself.
- **Container actions without giving Home OS write access to Docker** — start / stop / restart / update from the Home OS edit sheet, executed by AppManager through its API (Home OS keeps the read-only socket).
- **Deep link to one app** — open AppManager directly on the selected container (AppManager would need a URL parameter such as `?app=<name>`).
- **One place for notifications** — decide whether Home OS or AppManager sends Bark alerts for a stopped container, so you don't get duplicates.

### Shared topics

- **Single sign-on** across the three apps — Home OS trusts Cloudflare Access, AppManager Pro supports OIDC; OmniDrive Pro has its own login today, so it would need one of these.
- **Common design tokens** — Home OS and AppManager Pro now share the status-bar and glass style; OmniDrive Pro could follow.
