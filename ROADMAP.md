# Roadmap

Ideas agreed for upcoming Home OS releases. Items move to `CHANGELOG.md` when they ship.

## Next release (after 0.6.0)

- **Widget editing** — rearrange, resize and remove the home-screen widgets (clock & weather, server health, search) directly on the home screen, the same way apps are edited.
- **More widgets** — add new widgets from a widget gallery (ideas: per-container CPU/RAM, network throughput, uptime, calendar, notes, bookmarks, Wake-on-LAN shortcuts).
- **Running → Recent** — turn the Running tab into "Recent": apps running in the background on top, then recently opened apps (kept across reloads and iOS closing the PWA), so the tab is never empty.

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
