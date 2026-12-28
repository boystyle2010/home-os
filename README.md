<div align="center">

<img src="assets/icon.png" alt="Home OS" width="120" />

# Home OS

**An iOS-style home screen for your self-hosted Docker apps — container auto-discovery, apps that open inside one PWA, automatic LAN ↔ Cloudflare Tunnel routing and live server health.**

[![CI](https://github.com/boystyle2010/home-os/actions/workflows/ci.yml/badge.svg)](https://github.com/boystyle2010/home-os/actions/workflows/ci.yml)
[![Release & Publish](https://github.com/boystyle2010/home-os/actions/workflows/release.yml/badge.svg)](https://github.com/boystyle2010/home-os/actions/workflows/release.yml)
[![Latest Release](https://img.shields.io/github/v/release/boystyle2010/home-os?label=release&color=2ea043)](https://github.com/boystyle2010/home-os/releases/latest)
[![Release Date](https://img.shields.io/github/release-date/boystyle2010/home-os?label=released)](https://github.com/boystyle2010/home-os/releases/latest)
[![GHCR](https://img.shields.io/badge/ghcr.io-home--os-2496ED?logo=docker&logoColor=white)](https://github.com/boystyle2010/home-os/pkgs/container/home-os)
[![Platforms](https://img.shields.io/badge/platform-linux%2Famd64%20%7C%20linux%2Farm64-informational?logo=linux&logoColor=white)](#-installation)
[![CasaOS](https://img.shields.io/badge/CasaOS-ready-0A84FF)](#casaos)
[![PWA](https://img.shields.io/badge/PWA-installable-5A0FC8?logo=pwa&logoColor=white)](#add-to-your-iphone-home-screen)

[![Go](https://img.shields.io/badge/Go-1.27-00ADD8?logo=go&logoColor=white)](https://go.dev/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)](https://vite.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![SQLite](https://img.shields.io/badge/SQLite-embedded-003B57?logo=sqlite&logoColor=white)](https://sqlite.org/)
[![Docker](https://img.shields.io/badge/Docker-Compose%20v2-2496ED?logo=docker&logoColor=white)](https://docs.docker.com/compose/)
[![Last Commit](https://img.shields.io/github/last-commit/boystyle2010/home-os)](https://github.com/boystyle2010/home-os/commits/main)
[![Stars](https://img.shields.io/github/stars/boystyle2010/home-os?style=social)](https://github.com/boystyle2010/home-os/stargazers)

[Features](#-features) • [Installation](#-installation) • [Configuration](#%EF%B8%8F-configuration) • [Docker labels](#%EF%B8%8F-docker-labels) • [Usage](#-usage) • [In-app proxy](#-how-the-in-app-proxy-works) • [API](#-api-reference) • [Development](#%EF%B8%8F-development) • [FAQ](#-troubleshooting) • [Tiếng Việt](#-tiếng-việt)

</div>

---

## 📖 Overview

Home OS is the front door of a home server. It looks and behaves like a phone home screen: a big clock, a glance at CPU, RAM, disk and temperature, and a grid of app icons. Tap an icon and the app's web UI opens **inside Home OS**, through a built-in reverse proxy, so Home Assistant, AppManager Pro, Jellyfin, AdGuard and friends feel like apps in one PWA instead of a pile of `http://192.168.x.x:port` bookmarks.

It is a single ~11 MB Go binary with the React UI embedded, stores everything in SQLite, and only needs **read-only** access to the Docker socket.

<div align="center">

| Home (dark) | Home (light) | Settings with live preview |
|:---:|:---:|:---:|
| <img src="docs/screenshots/home-dark.png" width="240" alt="Home OS home screen, dark theme" /> | <img src="docs/screenshots/home-light.png" width="240" alt="Home OS home screen, light theme" /> | <img src="docs/screenshots/settings.png" width="240" alt="Settings with unsaved change bar" /> |

<img src="docs/screenshots/desktop.png" width="820" alt="Home OS on a desktop browser" />

<img src="docs/screenshots/history.png" width="820" alt="24-hour server history charts" />

</div>

## ✨ Features

**Home screen**
- iOS-style icon grid (3–5 columns on phones, 5–8 on desktop) with full app names, wide 2×1 tiles, a red badge for stopped containers, an amber badge for apps that stop responding and a dot for apps open in the background.
- **Real app logos** from the [dashboard-icons](https://github.com/homarr-labs/dashboard-icons) library (picked automatically for known containers, cached on your server), the app's own favicon, or an uploaded image.
- Optional **folders** that collect apps sharing a group, iOS-style.
- **24-hour history** of CPU, RAM, SSD and temperature — tap the health card.
- Big clock (Minimal, Bold, Analog, Flip or Compact), 12/24 h, optional seconds, three date formats and keyless weather from [Open-Meteo](https://open-meteo.com/).
- Live server health: CPU, RAM, disk and CPU temperature, coloured green → amber → red by load. Read straight from `/proc` and `/sys` — no agent needed.
- Instant search; edit mode (long-press any icon) to **drag to reorder**, and tap an icon to edit its name, address, icon, tile size or remove it.

**Widgets, pages & search** *(0.7)*
- **Widgets** you add, move and resize (S / M / L) in edit mode: Clock & weather, **Weather** (Apple-style card coloured by the sky with soft rain / sun / lightning / snow effects — now, next hours or the week ahead, next days), **Calendar** (iOS-style *Date* or *Month* tile with Vietnamese lunar dates, up next), **Notes**, **Updates** (from AppManager Pro), App status, Server, Search and Wake-on-LAN.
- **Several home-screen pages** — swipe sideways. A *Search* pill above the dock turns into page dots while you swipe; tap it and a search sheet slides up (field at the bottom, suggested apps above) for apps, notes and calendar events.
- **Navigation bar**: the classic Home / Recent / Discover / Settings tabs, a floating button, or an **iOS-style dock with your own app icons**.

**Built-in apps** *(0.7)*
- **Weather** — iOS-style weather app: hourly (temperature / rain / wind), 10 days, air quality, wind compass, moon phase, sunrise, UV, feels-like, precipitation, visibility, humidity and pressure; data from Open-Meteo through the Home OS server (cached).
- **Calendar** — month view with lunar dates and the lunar year, events with time, location, colour and repeats (daily … yearly, and *every lunar year* for anniversaries).
- **Notes** — pinned notes, search, saves while you type.
- Both can sit in the app grid as icons (a live calendar icon shows today's date) and are included in the backup.

**AppManager Pro as a core app** *(0.7)*
- Detected automatically and always on the home screen; opens seamlessly full screen with AppManager's own "back to Home OS" button and your theme and accent.
- With an AppManager **API token** (scope *Update*, kept on the Home OS server only): **update badges** on app icons, the Updates widget with one-tap update, and **Start / Stop / Restart / Update / Check** in each app's edit sheet — Home OS itself keeps read-only Docker access.

**Apps**
- **Docker auto-discovery** of containers with a published web port, with smart name, icon and group guesses.
- **Zero-click apps** through `homeos.*` Docker labels.
- **In-app proxy**: open any web UI inside Home OS at `/proxy/{id}/`, keep several apps running in the background and switch between them.
- **Smart routing**: detects whether you are at home (LAN) or outside (Cloudflare Tunnel) and opens each app with the right address; can be pinned manually.

**Server tools**
- **Health checks**: every app's address is probed each minute; latency shows on wide tiles and in the edit sheet.
- **Push notifications through [Bark](https://github.com/Finb/Bark)** when a container stops, an app stops responding, the disk fills up or the CPU runs hot (with a *Send test* button).
- **Wake-on-LAN** devices you can wake from Settings.
- LAN IP, the AppManager Pro address and API token can be set **in Settings** — no container recreate needed.

**Personalisation & security**
- Dark, Light and AMOLED themes, accent colours (presets or any hex), corner styles, icon styles (iOS, Tinted, Solid, Mono), glass blur/opacity, four wallpapers **or your own photo** (with dimming) and 12 Home OS app icons (3 styles × 4 colours).
- Home screen options: icon size, app names on/off, show/hide the clock, health card and search, motion effects, and the **navigation bar** — the classic dock (default) or a collapsed floating button, on the left, centre or right.
- Weather for your device location or a **chosen city**, in °C or °F. The last forecast is kept on the device and retried in the background, and the location is remembered, so the home-screen app doesn't ask for location permission again and again.
- Settings are a **draft with live preview**: every changed section is marked, a save bar lists each change as *before → after* with **Undo** and **Save**, and closing with unsaved changes asks first.
- **Accounts**: the first visitor creates the administrator; after that only administrators add accounts (no open sign-up). Sign in with username + password, **keep me signed in for 30 days**, optional **two-step verification** (TOTP app + one-time backup codes) and **single sign-on** with any OpenID Connect provider (Authentik, Keycloak, Authelia, Google, Microsoft…).
- Optional per-account **PIN** to unlock a browser that is already signed in (5 wrong PINs → password again). Passwords and PINs are stored as salted PBKDF2-SHA512 hashes; TOTP and SSO secrets are encrypted with AES-256-GCM. Sign-in is rate limited per IP and per username. **Cloudflare Access** sessions are recognised.
- Administrators manage accounts in Settings (add, reset a password, role, disable, turn off 2FA, delete) and are the only ones who can change server settings and backups.
- **Backup & restore** of apps, settings, calendar, notes and clock as a JSON file. It holds no key or password, and a file from another Home OS can be imported.
- **Encrypted backup**: one password-protected file that also has the accounts (with 2FA), SSO, tokens and server settings, to set Home OS up again on a new machine. You see what is in a file before anything changes.
- English and Vietnamese UI, installable PWA, fonts bundled locally (works offline on your LAN).

## 📦 Installation

The image is published for `linux/amd64` and `linux/arm64`:

```
ghcr.io/boystyle2010/home-os:latest      # newest release
ghcr.io/boystyle2010/home-os:<version>   # e.g. 0.5.0
```

### Docker Compose

1. Download [`docker-compose.yml`](docker-compose.yml):

   ```bash
   mkdir -p ~/home-os && cd ~/home-os
   curl -fsSLO https://raw.githubusercontent.com/boystyle2010/home-os/main/docker-compose.yml
   ```

2. Edit two values:
   - `HOMEOS_LAN_IP` → your server's LAN IP (for example `192.168.68.101`).
   - `TZ` → your timezone (for example `Asia/Ho_Chi_Minh`).

   Optionally change the host port (`published: "8084"`) or the data path (`/DATA/AppData/home-os/data`, the CasaOS convention — any folder works).

3. Start it:

   ```bash
   docker compose up -d
   ```

4. Open **`http://<server-ip>:8084`**.

### CasaOS

The same [`docker-compose.yml`](docker-compose.yml) carries CasaOS metadata (`x-casaos`: icon, title, descriptions in English and Vietnamese, port and volume hints).

1. Open CasaOS → **App Store** → **+** (top right) → **Install a customized app**.
2. Click **Import** and paste the contents of `docker-compose.yml` (or upload the file).
3. Check `HOMEOS_LAN_IP` and the port, then **Install**.
4. Home OS appears on the CasaOS dashboard with its icon; clicking it opens port `8084`.

### docker run

```bash
docker run -d --name home-os --restart unless-stopped \
  -p 8084:8085 \
  -e TZ=America/Denver \
  -e HOMEOS_LAN_IP=192.168.68.101 \
  -v /DATA/AppData/home-os/data:/data \
  -v /var/run/docker.sock:/var/run/docker.sock:ro \
  --label homeos.hidden=true \
  ghcr.io/boystyle2010/home-os:latest
```

### Updating

```bash
docker compose pull && docker compose up -d
```

In CasaOS use **Update** on the app, or AppManager Pro. Your apps and settings live in the `/data` volume and survive updates. After an update, reload the PWA once so the new version replaces the cached one.

## ⚙️ Configuration

### Environment variables

| Variable | Default | Description |
|---|---|---|
| `HOMEOS_PORT` | `8085` | Port Home OS listens on **inside** the container. Change the published host port instead; if you change this, update the `target` port too. |
| `HOMEOS_LAN_IP` | `127.0.0.1` | LAN IP of the server. Discovered containers get `http://<HOMEOS_LAN_IP>:<published port>` as their URL. **Set this.** |
| `HOMEOS_DATA_DIR` | `/data` | Where the SQLite database (`homeos.db`) is stored. |
| `HOMEOS_DOCKER_SOCKET` | `/var/run/docker.sock` | Docker Engine socket used for discovery and live status. |
| `HOMEOS_ICON_CDN` | jsDelivr mirror of dashboard-icons | Base URL of the icon library (needs `tree.json` and `png/<name>.png`). Change it only to use your own mirror. |
| `HOMEOS_CF_ACCESS_TEAM_DOMAIN` | *(empty)* | Cloudflare Access team domain, e.g. `myteam.cloudflareaccess.com`. When set, a **signed** Access token from that team signs in the Home OS account with the same email. Empty = Access sign-in off. |
| `HOMEOS_CF_ACCESS_AUD` | *(empty)* | Optional Application Audience (AUD) tag. Restricts accepted tokens to the Home OS Access application (recommended). |
| `HOMEOS_HA_PORT` | `8124` | Port of the Home Assistant relay (see below). `off` turns the relay off. |
| `TZ` | `UTC` | Timezone of the container. |

### Ports & volumes

| Container | Host (default) | Purpose |
|---|---|---|
| `8085/tcp` | `8084` | Web UI, API and in-app proxy |
| `8124/tcp` | `8124` | Optional Home Assistant relay (only requests with a one-time ticket from Home OS get through) |
| `/data` | `/DATA/AppData/home-os/data` | Database (pinned apps, settings, accounts with hashed passwords/PINs, sessions) and `auth.key`, the key that encrypts 2FA and SSO secrets. Back up the whole folder. |
| `/var/run/docker.sock` (read-only) | `/var/run/docker.sock` | Container discovery and state. Home OS never starts, stops or changes containers. |

> **Port already in use?** Only change the left side of the mapping (`published: "8084"` or `-p 8084:8085`). The healthcheck inside the image always targets the internal port.

### Home Assistant inside Home OS

Home Assistant refuses to be shown inside another page (`X-Frame-Options`) and needs its own origin, so the normal `/proxy/` path can't host it. Turn it on in *Settings → Home Assistant* and pick **Through Home OS** (recommended):

- Home OS relays Home Assistant on its own port (`8124`) and removes the framing block, so nothing changes in Home Assistant.
- The relay only lets in a browser that came from the Home OS icon: Home OS signs a one-time ticket (60 s), the relay swaps it for a signed cookie. Anything else gets `401`.
- Home Assistant's own sign-in still applies.
- Away from home, give the relay a hostname of its own in your Cloudflare Tunnel (e.g. `hos-ha.example.com` → `http://<server>:8124`) under the **same parent domain** as Home OS, and keep it behind **Cloudflare Access** (on by default in Home OS). The first time, Home OS sends the whole window through the Access sign-in and back, then opens Home Assistant. Three locks: Access, the Home OS ticket and the Home Assistant login. If the frame stays blocked, set the Access app's cookie *SameSite* to `Lax`.

**Directly** keeps the old way: Home OS frames Home Assistant's own address, and you turn off *Send X-Frame-Options* in Home Assistant (Settings → System → Network → HTTP server).

## 🏷️ Docker labels

Add labels to your other containers to control how they appear in Home OS:

| Label | Example | Effect |
|---|---|---|
| `homeos.enable` | `"true"` | Show the container on the home screen automatically (no pinning needed). |
| `homeos.name` | `"Home Assistant"` | Display name (default: prettified container name). |
| `homeos.group` | `"Smart Home"` | Group shown under the name and used by search. |
| `homeos.icon` | `"home"` | Icon: a glyph (`home`, `shield`, `camera`, `hard-drive`, `globe`, `play`, `activity`, `cpu`, `server`, `box`), a [dashboard-icons](https://github.com/homarr-labs/dashboard-icons) logo (`di:jellyfin`), or a Home OS icon (`hos:omnidrive`, `hos:appmanager`, `hos:backup-manager`, `hos:home-assistant`, `hos:zwave-js-ui`). Without the label, OmniDrive Pro, AppManager Pro, Backup Manager Pro, Home Assistant and Z-Wave JS UI get their Home OS icon automatically. |
| `homeos.url.local` | `"http://192.168.68.101:8123"` | LAN URL (default: `HOMEOS_LAN_IP` + first published TCP port). |
| `homeos.url.tunnel` | `"https://ha.example.com"` | Public URL used when you are away (Cloudflare Tunnel). |
| `homeos.open_mode` | `"direct"` | `proxy` (default) opens inside Home OS; `direct` opens a new browser tab. |
| `homeos.hidden` | `"true"` | Never list this container in *Discover*. Home OS hides itself automatically. |
| `homeos.core` | `"apps"` | Mark the container as a Home OS core app: `apps` (AppManager Pro), `files` (OmniDrive Pro), `system` (Ubuntu Update) or `backup` (Backup Manager Pro). Not needed for containers named / built from those apps' images. |

```yaml
services:
  homeassistant:
    image: ghcr.io/home-assistant/home-assistant:stable
    network_mode: host
    labels:
      homeos.enable: "true"
      homeos.name: "Home Assistant"
      homeos.group: "Smart Home"
      homeos.icon: "home"
      homeos.url.local: "http://192.168.68.101:8123"
      homeos.url.tunnel: "https://ha.example.com"
```

## 🚀 Usage

- **Add apps:** tap **Discover** (the badge shows how many new containers were found) and **Pin to Home**, or switch to **Add custom app** for anything that is not a container (router, NAS, printer…).
- **Open apps:** tap an icon. **Home** returns to the home screen while the app keeps running; **Running** lists open apps; the toolbar can reload the app, open its original URL in a new tab, or close it.
- **Edit the layout:** long-press any icon (or tap ✏️). Drag icons to reorder, tap one to edit it (name, address, icon, tile size, page), × to remove, then **Done**. Widgets get a toolbar to move, resize, switch style or change page; *Add widget* opens the gallery (widgets and the Calendar / Notes icons). Swipe to the last page to *Add page*.
- **Search:** tap the *Search* pill above the dock (apps, notes, events).
- **AppManager Pro:** create an API token in AppManager → Settings → API Token (scope *Update*) and paste it in *Settings → Server → AppManager Pro*, then *Test connection*.
- **Server settings** (*Settings → Network & addresses / Notifications / Wake-on-LAN*) are saved as soon as you tap *Save* on that card: the LAN IP (overrides `HOMEOS_LAN_IP`), the AppManager Pro address, Bark notifications and Wake-on-LAN devices.
- **Settings:** changes preview immediately. Tap the save bar to see the list of changes, then **Save** — or **Undo**. Account changes (password, PIN, two-step verification) are the exception: they apply at once.
- **LAN / Cloudflare:** the pill in the top bar shows the detected route. Tap it to cycle *Auto → LAN → Cloudflare*.

### Add to your iPhone home screen

Open Home OS in Safari → **Share** → **Add to Home Screen**. It runs full-screen like a native app, and uses the app icon you picked in *Settings → Appearance*.

### Cloudflare Tunnel & Access

Point a Cloudflare Tunnel hostname at `http://<server-ip>:8084`. Home OS compares the visitor's `CF-Connecting-IP` with the server's public IP to tell "at home through the tunnel" from "away", and uses each app's `homeos.url.tunnel` when you are away. Opening Home OS through the tunnel also gives you **HTTPS**, which avoids iOS Safari's "This Connection Is Not Secure" page for the home-screen app.

**Cloudflare Access (automatic sign-in):** protect the hostname with an Access application, then set

```yaml
- HOMEOS_CF_ACCESS_TEAM_DOMAIN=myteam.cloudflareaccess.com
- HOMEOS_CF_ACCESS_AUD=<Application Audience tag>   # Zero Trust → Access → Applications → your app → Overview
```

Home OS verifies the RS256 signature of the `Cf-Access-Jwt-Assertion` header (or `CF_Authorization` cookie) against `https://<team>/cdn-cgi/access/certs`, plus the issuer, expiry and — when set — the audience. The unsigned `Cf-Access-Authenticated-User-Email` header is **never** trusted, so nobody on your LAN can skip the sign-in by forging it. The server needs outbound HTTPS to `<team>.cloudflareaccess.com` to download the signing keys; if it can't, the normal sign-in is required. Access signs in the account whose email (or username) is the Access email — the administrator created through Access is linked automatically; there is no access without an account, and the first account must be created even behind Access. After **Sign out**, that browser is not signed in again by Access until you sign in with a password.

**Single sign-on (OpenID Connect):** in *Settings → Account & security → Single sign-on* enter the issuer URL, client ID and secret of an application you created at your provider, and register the redirect URI shown there (`https://<home-os>/api/auth/oidc/callback`). Choose whether SSO users are linked to existing accounts by verified email, get a new account automatically, and which groups may sign in. The flow uses PKCE, a state cookie and a nonce.

**Upgrading from a PIN-only version:** the first time you open Home OS, create the administrator account; you are asked for the old PIN once and it becomes that account's PIN.

## 🔀 How the in-app proxy works

Apps open at `/proxy/{id}/` on the Home OS origin, so they can be framed and share one login screen. To make apps that were never designed to live under a sub-path work, the proxy:

- strips `X-Frame-Options` and CSP `frame-ancestors`, rewrites `Location`, cookies (`Domain`, `Secure` over plain HTTP) and absolute URLs in HTML;
- injects a small same-origin script that routes `fetch`, XHR, WebSocket, EventSource, `history`, links and forms back under `/proxy/{id}/`;
- **redirects navigations that escape the prefix** (e.g. `location.href = '/login'`) back into the app, and forwards stray asset requests based on the `Referer`;
- rewrites `Origin`/`Referer` so CSRF and WebSocket origin checks in the app pass;
- never forwards the Home OS session cookie, and blocks embedded apps from registering a service worker over Home OS.

**Limits:** single-page apps that use path-based client routing without a configurable base path (some React Router / Vue Router setups) may show their "not found" view inside the proxy. Use `homeos.open_mode: "direct"` for those, or **Open original URL** from the toolbar.

## 📡 API reference

All endpoints except health and sign-in require a signed-in (and, with a PIN, unlocked) session. Errors are `{"error":"<code>"}`.

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/health` | Version, commit, build date, Docker availability |
| `GET` | `/api/auth/status` | `setup`, `signedIn`, `locked`, `authenticated`, `user`, SSO button, lock screen look |
| `POST` | `/api/auth/setup` | First account (administrator): `{"username","password","confirm","pin"}` (`pin` = old PIN when upgrading) |
| `POST` | `/api/auth/login` | `{"username","password","remember","otp"}` → session cookie, or `{"otpRequired":true}` |
| `POST` | `/api/auth/pin` | `{"pin":"1234"}` unlocks this browser |
| `POST` | `/api/auth/lock` · `/api/auth/logout` | Lock this browser (PIN needed) · sign out |
| `GET` | `/api/auth/oidc/login?remember=1` | Start SSO; the provider returns to `/api/auth/oidc/callback` |
| `GET` | `/api/account` | Your account |
| `PUT` | `/api/account/password` · `/api/account/pin` | `{"current","new","confirm"}` · `{"password","pin"}` (empty `pin` turns it off) |
| `POST` | `/api/account/totp/setup` · `enable` · `disable` · `backup-codes` | Two-step verification |
| `GET` `POST` `PUT` `DELETE` | `/api/users`, `/api/users/{id}` | Accounts (administrators) |
| `GET` `PUT` | `/api/auth/oidc/config` | SSO settings (administrators) |
| `GET` | `/api/network` | Detected route (`lan` / `tunnel`), client IP, server WAN IP |
| `GET` | `/api/system` | CPU, RAM, disk and temperature |
| `GET` | `/api/apps` | Pinned apps + label-enabled containers, with live state |
| `POST` | `/api/apps` | Create or update an app |
| `PUT` | `/api/apps/{id}` | Update an app |
| `PUT` | `/api/apps/reorder` | `{"ids":["a","b",…]}` |
| `DELETE` | `/api/apps/{id}` | Remove an app from Home |
| `GET` / `PUT` | `/api/settings` | UI settings (JSON) |
| `GET` | `/api/docker/discovered` | Unpinned containers with a web port |
| `GET` | `/api/apps/health` | Latest health check per app (status, latency, error) |
| `GET` | `/api/system/history?hours=1..24` | Per-minute CPU / RAM / disk / temperature samples |
| `GET` / `PUT` | `/api/server/config` | Server settings: LAN IP, AppManager URL + token (never returned), Bark, Wake-on-LAN devices |
| `POST` | `/api/notify/test` | Send a test Bark notification |
| `POST` | `/api/wol/{id}` | Wake a saved device |
| `GET` | `/api/icons/search?q=` | Search the icon library |
| `POST` | `/api/icons/favicon` · `/api/icons/upload` · `/api/wallpaper` | Fetch an app's favicon, upload an icon, upload a wallpaper photo |
| `GET` | `/api/weather?lat=&lon=&unit=c\|f` · `/api/weather/air?lat=&lon=` | Forecast / air quality from Open-Meteo, cached on the server (10 min) |
| `GET` / `POST` | `/api/calendar/events` | List / create calendar events |
| `PUT` / `DELETE` | `/api/calendar/events/{id}` | Update / delete an event |
| `GET` / `POST` | `/api/notes` | List / create notes |
| `PUT` / `DELETE` | `/api/notes/{id}` | Update / delete a note |
| `GET` | `/api/appmanager/status?fresh=1` | AppManager Pro apps with update info (through the saved token) |
| `POST` | `/api/appmanager/apps/{name}/{action}` | `start` · `stop` · `restart` · `update` · `check` through AppManager |
| `GET` | `/api/appmanager/jobs/{id}` | Progress of an AppManager update job |
| `GET` | `/api/backup/export` | Download a JSON backup (settings, apps, events, notes) |
| `POST` | `/api/backup/import` | Restore a JSON backup |
| `POST` | `/api/backup/encrypted` | Encrypted backup, body `{password, current, images}` (`current` = your account password) |
| `POST` | `/api/backup/preview` | What a backup file would do (multipart `file`, `password`) |
| `POST` | `/api/backup/restore` | Restore it: also `plan` (from the preview), `current`, `accounts`, `server` |
| `POST` | `/api/omnidrive/backup/password` | Password of the OmniDrive backups, `""` = off |
| `ANY` | `/proxy/{id}/…` | In-app reverse proxy (HTTP + WebSocket) |

## 🛠️ Development

Requirements: Go 1.24+, Node.js 20+.

```bash
# Frontend (outputs to web/dist, which the Go binary embeds)
cd frontend
npm install
npm run build        # or `npm run dev` for Vite on :5173 (proxies /api and /proxy to :8085)

# Backend
cd ..
HOMEOS_DATA_DIR=./data HOMEOS_LAN_IP=192.168.68.101 go run ./cmd/server
go test ./...
```

Project layout:

```
cmd/server/          HTTP server, routes
internal/auth/       accounts, sessions, PIN, TOTP, OpenID Connect, Cloudflare Access
internal/db/         SQLite (apps, settings, backup)
internal/backupfile/ Encrypted backup container (PBKDF2 + AES-256-GCM)
internal/docker/     Docker Engine client over the Unix socket
internal/network/    LAN / tunnel detection
internal/proxy/      In-app reverse proxy + runtime shim
internal/system/     CPU / RAM / disk / temperature
frontend/            React 19 + Vite + Tailwind CSS 4 PWA
web/                 go:embed of the built UI
```

### Roadmap

Planned features are tracked in [`ROADMAP.md`](ROADMAP.md).

### Releases

1. Put the notes under `## [Unreleased]` in [`CHANGELOG.md`](CHANGELOG.md) (`### Added`, `### Changed`, `### Fixed`).
2. Run **Actions → Release & Publish → Run workflow** with the version (`v0.18.3` or `0.18.3`).

The workflow rewrites that section in the same style as the other repos (component matrix, image digest, what's changed), builds the multi-arch image, pushes `ghcr.io/boystyle2010/home-os:<version>` and `:latest`, and creates the GitHub release from those notes.

## ❓ Troubleshooting

<details>
<summary><b>An app opens as a blank or dark screen</b></summary>

Update to 0.5.0 or newer — it fixes apps that navigate with absolute paths (AppManager Pro, many login pages). Then reload the PWA once. If one specific app still fails, it probably uses path-based client routing; set `homeos.open_mode: "direct"` or use **Open original URL**.
</details>

<details>
<summary><b>"Port is already allocated" / I can't reach the UI</b></summary>

Change only the published port in `docker-compose.yml` (`published: "8084"`) and the `port_map` under `x-casaos` if you use CasaOS. Don't change `target: 8085` unless you also set `HOMEOS_PORT`.
</details>

<details>
<summary><b>Discovered apps open the wrong address</b></summary>

`HOMEOS_LAN_IP` is still the default. Set it to the server's LAN IP and recreate the container, then re-pin the app (or set `homeos.url.local`).
</details>

<details>
<summary><b>"App unavailable · 502"</b></summary>

Home OS could not reach the app's URL from inside its container. Check that the app is running, that the URL uses the server's LAN IP (not `localhost`), and that no firewall blocks container → host traffic.
</details>

<details>
<summary><b>No containers are discovered</b></summary>

Make sure `/var/run/docker.sock` is mounted and that the container is running (*Settings → About* shows *Docker: Connected*). Only containers with a published TCP port are listed.
</details>

<details>
<summary><b>Weather shows the wrong place, or no weather</b></summary>

Weather uses your device location. If location access is off, pick a city in *Settings → Clock & Date → Weather*.
</details>

<details>
<summary><b>The icon library says it isn't available</b></summary>

Home OS downloads the icon list and logos from `cdn.jsdelivr.net` once and caches them in `/data/icons`. The server needs Internet access the first time; afterwards icons work offline. Some brands (e.g. Home Assistant, Immich) are not in the library — use *Use app icon* or *Upload image*.
</details>

<details>
<summary><b>Wake-on-LAN doesn't wake the device</b></summary>

Enable Wake-on-LAN in the device's BIOS / network settings. In Docker's default bridge network, set the device's broadcast address to your LAN's (e.g. `192.168.1.255`); if that still doesn't reach it, run Home OS with `network_mode: host`.
</details>

<details>
<summary><b>No Bark notifications</b></summary>

Use *Send test* in *Settings → Notifications*. Check the device key from the Bark app and that the server can reach your Bark server (`api.day.app` or your own).
</details>

## 🇻🇳 Tiếng Việt

**Home OS** là màn hình chính kiểu iOS cho máy chủ tại nhà: đồng hồ lớn, tình trạng CPU/RAM/SSD/nhiệt độ, và lưới icon các app Docker. Bấm icon là app mở ngay trong Home OS (qua reverse proxy), tự chọn địa chỉ LAN khi ở nhà và Cloudflare khi ở ngoài.

**Cài nhanh bằng Docker Compose**

```bash
mkdir -p ~/home-os && cd ~/home-os
curl -fsSLO https://raw.githubusercontent.com/boystyle2010/home-os/main/docker-compose.yml
# Sửa HOMEOS_LAN_IP (IP LAN của máy chủ) và TZ (múi giờ) trong file
docker compose up -d
```

Mở **`http://<ip-máy-chủ>:8084`**.

**Cài trên CasaOS:** App Store → **+** → **Install a customized app** → **Import** → dán nội dung `docker-compose.yml` → kiểm tra `HOMEOS_LAN_IP` và cổng → **Install**. Icon và mô tả tiếng Việt đã có sẵn trong file.

**Lưu ý**
- Bị trùng cổng: chỉ đổi số cổng bên trái (`published: "8084"`), không đổi `target: 8085`.
- Cập nhật: `docker compose pull && docker compose up -d`, sau đó tải lại PWA một lần.
- Thêm vào màn hình chính iPhone: mở bằng Safari → **Chia sẻ** → **Thêm vào MH chính**.
- Cài đặt có xem trước: chọn xong bấm **Lưu** ở thanh dưới cùng; mật khẩu, mã PIN và xác thực 2 bước thì áp dụng ngay.
- **Tài khoản:** lần đầu mở Home OS sẽ tạo tài khoản quản trị (nếu bản cũ có mã PIN thì nhập PIN cũ một lần, PIN đó thành PIN của tài khoản). Sau đó chỉ quản trị viên tạo thêm tài khoản trong *Cài đặt → Tài khoản & bảo mật*. Có ghi nhớ 30 ngày, xác thực 2 bước (TOTP + mã dự phòng), PIN mở khóa nhanh và đăng nhập một lần (OpenID Connect).
- Sao lưu cả thư mục `/data`: ngoài cơ sở dữ liệu còn có `auth.key` (khóa mã hóa bí mật 2FA và SSO).
- IP LAN, địa chỉ AppManager Pro, thông báo Bark và Wake-on-LAN chỉnh trong *Cài đặt → Máy chủ*, không cần tạo lại container.
- Icon thật cho app: bấm ✏️ → chạm vào app → tìm trong thư viện, *Lấy từ app* hoặc *Tải ảnh lên*.
- Dùng nhãn `homeos.*` (bảng [Docker labels](#%EF%B8%8F-docker-labels)) để app tự hiện trên Home mà không cần ghim.

**Mới trong 0.7**
- Nhiều trang màn hình chính (vuốt ngang), viên *Tìm kiếm* phía trên dock đổi thành chấm trang khi vuốt; tìm được app, ghi chú, sự kiện.
- Widget mới: Thời tiết kiểu Apple có hiệu ứng mưa / nắng / sấm chớp, Lịch kiểu iOS có âm lịch, Ghi chú, Bản cập nhật; đổi cỡ S / M / L có tác dụng thật trên điện thoại.
- App Lịch (âm lịch, lặp hằng năm theo âm lịch cho ngày giỗ) và Ghi chú, đặt được thành icon cạnh các app.
- AppManager Pro là app lõi: mở liền mạch, huy hiệu cập nhật trên icon, Bật / Tắt / Khởi động lại / Cập nhật ngay trong bảng Sửa app — cần API Token quyền *Cập nhật* (AppManager → Cài đặt → API Token) dán vào *Cài đặt → Máy chủ*.
- Thanh điều hướng có thể hiện icon app như dock iPhone; bộ icon Home OS vẽ lại (màu đặc, sắc nét).
- Thời tiết không còn lúc hiện lúc không, không hỏi quyền vị trí liên tục.

---

<div align="center">

Made for home servers · [Report an issue](https://github.com/boystyle2010/home-os/issues) · [Changelog](CHANGELOG.md)

</div>
