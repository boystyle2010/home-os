# Changelog

## [Unreleased]
- **Security:** A sign-in flood with long, changing usernames no longer fills the memory. The limiter keeps a fixed-size hash of each name and forgets it when the attempt ends.
- **Security:** The JSON backup, including the one saved in OmniDrive, no longer contains auth.key. Nothing in the file needs it. Backup files made by 0.19.0 still hold the key: delete the ones you do not need.
- **Security:** App addresses must be http:// or https://. A `javascript:` link from the API, a container label or a backup file is refused, and one saved by an older version is no longer opened.
- **Fixed:** Two administrators who step down, or remove each other, at the same moment can no longer leave Home OS without an administrator.
- **Fixed:** Importing a backup never touches auth.key, so a file from another Home OS can no longer stop the server from starting. Its calendar, notes and clock go to the first administrator when their account does not exist here.
- **Fixed:** A backup file is checked completely before anything is written. A damaged file is refused and the current data stays as it was.
- **Security:** An account made by SSO without a password must sign in at the provider again (within 10 minutes) before it sets a password or a PIN, or changes two-step verification. An old signed-in browser, or one signed in by Cloudflare Access, is not enough.
- **Security:** "Link existing accounts by email" needs `email_verified: true` from the SSO provider. A missing claim used to count as verified. Microsoft Entra ID usually does not send it: accounts that are linked already keep working, new ones are not linked by email. An unverified address is no longer stored on a new account.
- **Security:** The Home Assistant relay follows the Home OS session. Signing out, a new password, or losing the administrator role closes it, including connections that are open (within 30 seconds). Open Home Assistant from Home OS once after this update.
- **Security:** Web Push devices belong to the account that turned them on. Timers and calendar alerts go only to their owner's devices, nobody sees or removes the devices of another account, and the limit of 20 is per account. The push key and the device list are sealed with auth.key.
- **Security:** Without a usable ha-relay.key, Home Assistant sign-ins are not remembered. They used to be stored as plain text.
- **Security:** Home Assistant, AppManager and OmniDrive addresses saved by an older version are checked when they are loaded. One that is not http:// or https:// is dropped.
- **Fixed:** Deleting an account also deletes its calendar, notes, clock, settings, push devices and remembered Home Assistant sign-in. Timers and calendar alerts of a disabled or deleted account stay silent.
- **Fixed:** Editing an account is all or nothing. A refused request no longer changes the role first and then fails on the password.
- **Security:** Locking Home OS with the PIN also closes the Home Assistant relay, including connections that are open. "Lock Screen Now", the lock when you leave Home OS, signing out and a PIN lockout close it at once. The end of the 12-hour unlock, a password change, and an account that is disabled, deleted or loses its access close open connections within 30 seconds. Enter the PIN and open Home Assistant again. A lock now counts on the server, so an old unlock cookie is worth nothing. Accounts with a PIN enter it once after this update.
- **Added:** Settings → Accounts shows data that older versions left behind when an account was deleted: calendar, notes, clock, settings, notification devices and remembered Home Assistant sign-ins. An administrator reads the list, picks items and confirms. Nothing is deleted on its own, and a deletion cannot be undone.
- **Changed:** Accounts that are not administrators have Settings → Notifications, to turn on Web Push for their own timers and calendar alerts. A device that had it on before the update moves to the account that opens Home OS there; until then it belongs to the first administrator.
- **Added:** Each device chooses what Web Push sends to it: timers, event alerts, or both. You can also rename your devices. Devices that are on already keep getting both, and Bark is unchanged. Settings → Accounts shows administrators how many devices each account has, nothing more.
- **Added:** Encrypted backup. Settings → Backup & Restore makes one file, locked with a password you choose, with apps, calendar, notes, clock, accounts (password, PIN, two-step verification), SSO, tokens, server settings and, if you want, your pictures. It can set Home OS up again on an empty machine. Without the password nobody can open the file. Signed-in sessions, notification devices, remembered Home Assistant sign-ins and running timers are not in it.
- **Changed:** Restoring shows the file first: date, machine, apps, and which accounts are replaced, added or deleted. Nothing changes until you confirm with your account password, and a restore that fails changes nothing. Accounts and server settings are restored only when you switch them on; the switches start on only where nothing was set up yet, not even a setting, a timer, a PIN or two-step verification. Personal settings follow the accounts switch. If a note, app, token or anything else the restore replaces changed after the preview, it stops and shows the preview again. Restoring accounts signs everyone out. Older JSON files still work, with the same preview and a warning that they are not encrypted.
- **Added:** The daily backup into OmniDrive is encrypted when you set a backup password on its card. Without one the card warns that the files can be read by anyone who can open the folder. Pictures are left out there.
- **Security:** The plain JSON export asks for your account password, because it holds the notes and calendar of every account. `GET /api/backup/export` is now `POST`, and `POST /api/backup/import`, which replaced everything without a preview, is gone.

---

## 0.19.0
_Released: 2026-12-24_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.18.9` ➡️ **`v0.19.0`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.27` *(static binary, build image `golang:1.27-alpine`)*
- **Node UI Build:** `node:22-alpine`
- **Alpine Runtime:** `alpine:3.22`
- **Go Modules:** `github.com/coreos/go-oidc/v3 v3.22.0` • `golang.org/x/oauth2 v0.38.0` • `modernc.org/sqlite v1.64.0`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/:v0.19.0` (`sha256:b2182ce8314e43742c0a48fe09aee18a14b5b180a61a812195a7bde0f672696d`)
- **Latest Tag:** `ghcr.io/:latest`

### 🚀 What's Changed
- **Security:** A signed-in account that is not an administrator can no longer read server configuration, including the Home Assistant URL, Wake-on-LAN targets and Bark settings. Container actions, app edits, settings writes, SSO tickets, Wake-on-LAN, favicons and OmniDrive writes are administrator-only.
- **Security:** The Bark device key, the session secret and the Home Assistant relay secret are sealed with auth.key. After that rewrite the database is vacuumed and checkpointed, so the old plaintext is gone from the main file and the WAL even if the process is stopped with SIGTERM.
- **Security:** Outbound connections use the address they just checked, so a name cannot be re-resolved to another host. Public TLS certificates are verified. A private LAN app may still present a certificate the device signed itself.
- **Security:** The proxy strips every homeos cookie and will not rewrite an HTML page larger than 4 MB. Core apps are recognized by name or image, not by a Docker label.
- **Security:** Server-side fetches reject loopback and metadata addresses. The Docker socket is reached through a proxy that denies POST.
- **Security:** Login and PIN attempts are held across the slow hash, so parallel guesses cannot share one failure count.
- **Changed:** Calendar, notes and the clock belong to the account that saved them. A backup includes auth.key so sealed secrets can be restored.

---

## 0.18.9
_Released: 2026-12-22_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.18.8` ➡️ **`v0.18.9`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.27.0` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `github.com/coreos/go-oidc/v3 v3.22.0` • `golang.org/x/oauth2 v0.38.0` • `modernc.org/sqlite v1.64.0`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/:v0.18.9` (`sha256:8c8dd4f19690eba0b9d5c4d527187df5a6480ddf5c0b85e377a3402854f48527`)
- **Latest Tag:** `ghcr.io/:latest`

### 🚀 What's Changed
- **Fixed:** PIN screen: the projector light is a straight cone again. The sides stay inside the card while it bobs, with no curved top.

---

## 0.18.8
_Released: 2026-12-22_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.18.7` ➡️ **`v0.18.8`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.27.0` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `github.com/coreos/go-oidc/v3 v3.22.0` • `golang.org/x/oauth2 v0.38.0` • `modernc.org/sqlite v1.64.0`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/:v0.18.8` (`sha256:1e99f60525cf72c54dbe24f155f2d8d3f322369bf157250d25d2089766419142`)
- **Latest Tag:** `ghcr.io/:latest`

### 🚀 What's Changed
- **Fixed:** PIN screen: the light's top corners now follow the card's rounded corners. The sides no longer stick out past the curve.

---

## 0.18.7
_Released: 2026-12-22_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.18.6` ➡️ **`v0.18.7`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.27.0` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `github.com/coreos/go-oidc/v3 v3.22.0` • `golang.org/x/oauth2 v0.38.0` • `modernc.org/sqlite v1.64.0`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/:v0.18.7` (`sha256:0f037583f2a610e1d3fda9df6bb0bf1f25f8771eed317daf437768a32a5b83f9`)
- **Latest Tag:** `ghcr.io/:latest`

### 🚀 What's Changed
- **Fixed:** PIN screen: the projector light is one cone again. Its top corners follow the card's curve, and the mask that was cutting the beam up is gone.

---

## 0.18.6
_Released: 2026-12-22_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.18.5` ➡️ **`v0.18.6`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.27.0` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `github.com/coreos/go-oidc/v3 v3.22.0` • `golang.org/x/oauth2 v0.38.0` • `modernc.org/sqlite v1.64.0`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/:v0.18.6` (`sha256:5f74c52b0f3842ee3cca8fd7f38e4b83c30fdc627fc150f160ef442e1aaace1f`)
- **Latest Tag:** `ghcr.io/:latest`

### 🚀 What's Changed
- **Fixed:** PIN screen: the projector sits a little lower, and the light's top corners follow the card's rounded corners instead of sticking out as two sharp points.

---

## 0.18.5
_Released: 2026-12-22_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.18.4` ➡️ **`v0.18.5`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.27.0` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `github.com/coreos/go-oidc/v3 v3.22.0` • `golang.org/x/oauth2 v0.38.0` • `modernc.org/sqlite v1.64.0`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/:v0.18.5` (`sha256:b9d29e64972b70807d776c2fac2b3aa998d08a97325e5c02249a4263d229ac03`)
- **Latest Tag:** `ghcr.io/:latest`

### 🚀 What's Changed
- **Fixed:** PIN screen: the projector lens, the light cone and the card's bottom edge share one centre line, the same way they do on the password screen.

---

## 0.18.4
_Released: 2026-12-22_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.18.3` ➡️ **`v0.18.4`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.27.0` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `github.com/coreos/go-oidc/v3 v3.22.0` • `golang.org/x/oauth2 v0.38.0` • `modernc.org/sqlite v1.64.0`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/:v0.18.4` (`sha256:189868c12c4b6fb34883698b74740a1baa6e8a565c2e97f3c5098d51f6dc33d6`)
- **Latest Tag:** `ghcr.io/:latest`

### 🚀 What's Changed
- **Fixed:** PIN screen: the projector beam stays behind the keypad and lights the bottom edge, the same way it does on the password screen.

---

## 0.18.3
_Released: 2026-12-22_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.18.2` ➡️ **`v0.18.3`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.27.0` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `github.com/coreos/go-oidc/v3 v3.22.0` • `golang.org/x/oauth2 v0.38.0` • `modernc.org/sqlite v1.64.0`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:v0.18.3` (`sha256:e4eeaf2b7d40eb36caeca12e0af547c435023a99d0aa513ce1ae7230097dd50b`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Fixed:** Leaving Home OS, or opening it again after it was closed, asks for the PIN when one is on. Cloudflare Access still skips only the password.
- **Fixed:** Weather, inches: no rain is shown as "0 in" instead of a bare quote mark.
- **Fixed:** Weather: the pressure unit stays on the same line as the number.
- **Fixed:** The rain map no longer asks for a CARTO API key. It uses Esri's dark map, which needs no key.

---

## 0.18.2
_Released: 2026-12-18_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.18.1` ➡️ **`v0.18.2`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.27.0` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `github.com/coreos/go-oidc/v3 v3.22.0` • `golang.org/x/oauth2 v0.38.0` • `modernc.org/sqlite v1.64.0`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:v0.18.2` (`sha256:73b5553636b993d14ab5ecf0ef28381a5f8627340324a7724f68bb9e0f3afb15`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Added:** Settings → Appearance → Home-screen app → **Allow zoom** (off by default): pinch / double-tap zoom in the home-screen app when you want it.
- **Added:** About ends with the copyright block of the Home OS family (© boystyle2010 (Minh Hua), all rights reserved, open-source parts and data sources) and a "Made with ♥" line.
- **Fixed:** Opening Home OS through Cloudflare Access no longer skips the PIN: Access stands in for the password only, an account with a PIN still has to enter it.
- **Fixed:** After 5 wrong PINs, Cloudflare Access no longer signs the account straight back in; a password or SSO sign-in is needed first.

---

## 0.18.1
_Released: 2026-12-18_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.18.0` ➡️ **`v0.18.1`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.27.0` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `github.com/coreos/go-oidc/v3 v3.22.0` • `golang.org/x/oauth2 v0.38.0` • `modernc.org/sqlite v1.64.0`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:v0.18.1` (`sha256:d1827c29f6fd0ae2d12595663ee5cbe6c2d73f610791c45fe81bab586c046c3a`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Changed:** User accounts: each account opens as clear rows — role as a segmented control, Set a new password, Two-step verification and PIN with their status and a tap-twice Turn off / Remove, a Can sign in switch and Delete account; your own card only shows status.
- **Changed:** "Instant unlock" (was "Unlock when the PIN is complete") fits on one line.
- **Fixed:** Settings: going Back returns to where the page was scrolled instead of the top.
- **Fixed:** Home-screen app (PWA) no longer zooms on pinch, double tap or when a field is focused.

---

## 0.18.0
_Released: 2026-12-18_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.17.2` ➡️ **`v0.18.0`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.27.0` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `github.com/coreos/go-oidc/v3 v3.22.0` • `golang.org/x/oauth2 v0.38.0` • `modernc.org/sqlite v1.64.0`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:v0.18.0` (`sha256:df156987daae226bb328f613246f4419553504c90d0247e5f988ea3386957148`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Added:** Settings → Account & security redesigned as grouped rows (Sign-in & security, Lock screen, Devices & activity) with sub-pages for password, PIN and 2-step.
- **Added:** Sign-in history: successful and failed sign-ins, PIN unlocks, lockouts and sign-outs with device, browser and IP, grouped by day, "This device" marked; admins can see all accounts.
- **Added:** Activity log: password / PIN / 2-step changes, backup codes, sign out others and admin user changes.
- **Added:** "Unlock as soon as the PIN is complete" option (Settings → Account & security or the PIN page): the right PIN opens Home OS without pressing OK.
- **Changed:** PIN keypad redesigned: round glass keys with letters, instant accent feedback, OK in the accent colour.
- **Changed:** Sign-in and lock screens follow Settings → corner style (rounded / soft / crisp) and the accent; new segmented Sign in / Create account tabs and a matching Sign in button.
- **Fixed:** PIN typing no longer lags: keys react on touch-down and the background and robot are not redrawn on each key.

---

## 0.17.2
_Released: 2026-12-17_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.17.1` ➡️ **`v0.17.2`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.27.0` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `github.com/coreos/go-oidc/v3 v3.22.0` • `golang.org/x/oauth2 v0.38.0` • `modernc.org/sqlite v1.64.0`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:v0.17.2` (`sha256:42ac5f07c76b93f1599589c5e6f08d0d744e81a39e64bd94c083171c209c90f3`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Added:** Lock screen: the projector light under the card is live — pulses of light travel up the beam, light shafts and dust drift through it, the lens glows, and the card's lower edge lights up as each pulse lands.
- **Fixed:** With the splash screen off, the home screen no longer shows for a moment before the sign-in screen (Home OS waits for the sign-in state before drawing).
- **Fixed:** Robot's eyes blink in place instead of dropping to its chest (the hole, beam, flash and sparks also scale around their own centre).
- **Fixed:** Robot lock screen: the robot climbs out on its own layer (hole behind, robot, rim in front), so iPhone moves it instead of redrawing it every frame.

---

## 0.17.1
_Released: 2026-12-17_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.17.0` ➡️ **`v0.17.1`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.27.0` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `github.com/coreos/go-oidc/v3 v3.22.0` • `golang.org/x/oauth2 v0.38.0` • `modernc.org/sqlite v1.64.0`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:v0.17.1` (`sha256:62c01294dd4fb04098bc2933d520f1b7747c9a21f9bf91294aebeab1e3199b53`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Fixed:** Settings: the colour glow no longer tints the top edge of the page, so it meets the status bar without a seam.
- **Fixed:** Lock screen runs smoother on iPhone: no live blur behind the floating card, the floor grid moves as a layer instead of being redrawn, the background clouds use gradients instead of a blur filter, and the robot's glow is off while it climbs out and sets the box down.

---

## 0.17.0
_Released: 2026-12-17_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.16.4` ➡️ **`v0.17.0`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.27.0` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `github.com/coreos/go-oidc/v3 v3.22.0` • `golang.org/x/oauth2 v0.38.0` • `modernc.org/sqlite v1.64.0`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:v0.17.0` (`sha256:d40b90e8352fd3dfd57b736cf5ed8eb9111b0840f141aed87587df6eb2441bb4`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Added:** Robot lock screen: the robot climbs out of its hole carrying the Home OS server box, sets it down by its foot (blinking LEDs), then waves and touches the card.
- **Added:** Robot lock screen: tap the robot for a reaction — heart eyes, giggle, surprise, wink or dizzy, a different one each tap.
- **Changed:** Hologram / Robot lock screen look, after the promo video: glass light panels, stars, more light streaks, see-through glowing grid floor, slow HUD rings, honeycomb sky, scan sweep and light rays; lighter than before.
- **Changed:** The sign-in / PIN card is the promo's smoked glass card with a sheen, and floats gently.

---

## 0.16.4
_Released: 2026-12-17_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.16.3` ➡️ **`v0.16.4`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.27.0` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `github.com/coreos/go-oidc/v3 v3.22.0` • `golang.org/x/oauth2 v0.38.0` • `modernc.org/sqlite v1.64.0`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:v0.16.4` (`sha256:7cee677ae62813e4a53c6bdf4301c65224677471982932c32e75c88e0290043f`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Changed:** Status bar back to how it was before 0.16.3 (opaque, in the theme's colour); no server call before the app starts.
- **Changed:** Settings: back and close buttons are smaller (the size of the iPhone's own back button).
- **Fixed:** Hologram style: the little robot's drop onto the card no longer stutters on iPhone (the drop moves its HTML layer instead of redrawing the SVG every frame).

---

## 0.16.3
_Released: 2026-12-17_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.16.2` ➡️ **`v0.16.3`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.27.0` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `github.com/coreos/go-oidc/v3 v3.22.0` • `golang.org/x/oauth2 v0.38.0` • `modernc.org/sqlite v1.64.0`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:v0.16.3` (`sha256:10fa4757ac9fe7563c1e8196b318168e88422f1850fa24fe5489c9a3fe76ffb1`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Changed:** iPhone Home Screen app: when the Hologram / Robot lock screen is about to show at launch, the status bar is translucent so the dark lock screen fills the top of the screen (iOS only reads the status-bar style at launch, so Home OS asks the server first). In the light theme a soft shade keeps the white clock / battery readable after unlocking, until the next launch. Other launches keep the opaque status bar.
- **Fixed:** Hologram style: no hitch when the little robot jumps down — it stays on its own GPU layer, crouches first and changes its legs in the air instead of on the first frame.

---

## 0.16.2
_Released: 2026-12-17_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.16.1` ➡️ **`v0.16.2`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.27.0` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `github.com/coreos/go-oidc/v3 v3.22.0` • `golang.org/x/oauth2 v0.38.0` • `modernc.org/sqlite v1.64.0`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:v0.16.2` (`sha256:57a0803bf479db73279237d730fa463478b1429a532acd6b994fbb1406043f76`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Fixed:** Lock screen: the light strip at the top on iPhone — the app no longer puts the light theme's colour back behind the Hologram / Robot lock screen (page background and status-bar colour stay dark while it is shown).
- **Fixed:** Hologram style: the little robot's hand was cut off on iPhone (Safari clips an SVG at its box); its arm poses now stay inside.

---

## 0.16.1
_Released: 2026-12-17_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.16.0` ➡️ **`v0.16.1`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.27.0` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `github.com/coreos/go-oidc/v3 v3.22.0` • `golang.org/x/oauth2 v0.38.0` • `modernc.org/sqlite v1.64.0`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:v0.16.1` (`sha256:d557d4869139ab2b7a144231f7794ff477b53488cd1e4ba60f1da38fccdec5a2`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Fixed:** The sign-in / lock screen now covers the whole screen: no light strip at the top (status bar) or at the bottom on iPhone.
- **Changed:** Robot style: the robot climbs out of its hole more slowly and clearly — a flash when the hole opens, a taller light beam, sparks rising out, a small hop as it lands.
- **Changed:** "Keep me signed in for 30 days" is a switch on the right instead of a checkbox.
- **Added:** Hologram style: a small robot drops onto the card, sits on its top edge with its legs swinging over the front, waves, and reacts like the Robot style one (looks at what you type, sad on a wrong PIN, happy on success).
- **Added:** The little robot jumps down below the card to play (a spin, a dance or a flip) and climbs back to its seat — when you tap it, and now and then by itself (every 25–40 s while nobody is typing).

---

## 0.16.0
_Released: 2026-12-17_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.15.1` ➡️ **`v0.16.0`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.27.0` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `github.com/coreos/go-oidc/v3 v3.22.0` • `golang.org/x/oauth2 v0.38.0` • `modernc.org/sqlite v1.64.0`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:v0.16.0` (`sha256:258092e28d11828dcdde036b5f20e33141e45778e73e44cf805bdabac0712de5`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Changed:** Settings redesigned in the style of AppManager and OmniDrive: cards with a white rim, white at the top fading to pale blue-grey at the bottom and a soft blue shadow, uppercase section titles, a Home OS card at the top that opens About, a soft colour glow behind the title. Icons are unchanged.
- **Changed:** New buttons in Settings: lit accent buttons with a soft glow, light outlined secondary buttons, red-tinted danger buttons. Back and close buttons are tinted discs in a white ring.
- **Changed:** Backup & restore and User accounts pages tidied: buttons inside a card, the explanation under the list.
- **Added:** About page with more detail: update status, what's new in the running version (from its release notes), Software (version, build, build date, image, Go runtime), Server (host name, platform, kernel, CPU, Docker, LAN IP, uptimes), This device (account, address, PWA or browser, screen, language), Copy info button. New endpoint `GET /api/system/about`.

---

## 0.15.1
_Released: 2026-12-17_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.15.0` ➡️ **`v0.15.1`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.27.0` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `github.com/coreos/go-oidc/v3 v3.22.0` • `golang.org/x/oauth2 v0.38.0` • `modernc.org/sqlite v1.64.0`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:v0.15.1` (`sha256:88a534c344759ca04cc77e1e58f6d278e4aadcf76aa9ef0d2a26248fcc834a1b`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Fixed:** Opening Home OS through Cloudflare Access skipped creating the administrator account and left no way to sign out. The first account must now be created behind Access too. Access then signs in the account with the same email (the administrator created through Access is linked automatically) as a normal session, so **Sign out** works and that browser stays signed out until you sign in with a password. An Access identity without an account no longer opens Home OS.
- **Sign out** is also on the main Settings page, under Account & security.

---

## 0.15.0
_Released: 2026-12-17_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.14.7` ➡️ **`v0.15.0`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.27.0` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `github.com/coreos/go-oidc/v3 v3.22.0` • `golang.org/x/oauth2 v0.38.0` • `modernc.org/sqlite v1.64.0`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:v0.15.0` (`sha256:80901e2f3f2a314a2b3d053dbd5e84ea6327b5c3023498fce7bf312e05ea8af2`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

> **Upgrading:** the first time you open Home OS after updating, create the administrator account (username + password). If you had a PIN, you are asked for it once and it becomes that account's PIN. Back up the whole `/data` folder: it now also holds `auth.key`.

### 🚀 What's Changed
- **Accounts.** The first visitor creates the administrator; afterwards administrators add accounts in Settings (no open sign-up). Sign in with username and password, with **keep me signed in for 30 days**.
- **Two-step verification** with an authenticator app (QR code) and ten one-time backup codes.
- **Single sign-on** with OpenID Connect providers (Authentik, Keycloak, Authelia, Google, Microsoft…): PKCE, state and nonce checks, link by verified email or create accounts, allowed groups.
- **Added:** Per-account **PIN** that unlocks a browser that is already signed in; five wrong PINs ask for the password again.
- **Added:** Settings → Account & security: change your password (administrators included), PIN, two-step verification, sign out other devices. Administrators: user accounts (add, reset password, role, disable, turn off 2FA, delete) and SSO.
- **Added:** The Hologram, Robot and Classic lock screens show the sign-in and create-account form, in Vietnamese or English.
- **Added:** Robot lock screen layouts: on a phone held upright the robot stands at the left edge beside the PIN pad, waves, then rests a hand on the card, with the projector by its right foot; on the sign-in form it leans in from the card's left edge. On tablets, PCs and phones turned sideways the whole robot stands beside the card as in the promo video, and the card fits a short landscape screen.
- **Added:** Robot lock screen entrance: a glowing hole opens at the robot's feet, the robot climbs out, waves once and takes its place. The lock screen intro now waits until the splash screen opens, so it is no longer played behind it.
- **Changed:** Passwords and PINs are stored as salted PBKDF2-SHA512 hashes; 2FA and SSO secrets are encrypted with AES-256-GCM using the new `/data/auth.key`. Sign-in is rate limited per IP and per username.
- **Changed:** Upgrading from the PIN-only lock: create the administrator once, entering the old PIN; it becomes that account's PIN.
- **Changed:** Server settings and backups are for administrators only.
- **Changed:** Built with Go 1.27 and current dependencies.

---

## 0.14.7
_Released: 2026-12-15_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.14.6` ➡️ **`v0.14.7`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.14.7` (`sha256:272f0ae2ed5de31b25379e357b6bc139e737966cb4ba6ca8ad6c5c534682be39`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Fixed:** Opening Home OS: the navigation bar no longer starts lower and then moves up. The zoom-in after the splash screen was applied to the whole page, and a zoomed page also moves its fixed bottom bars; now only the home pages zoom in, the bars stay in place. The 0.14.6 workaround (hiding the bars while iOS sizes the page) is removed.

---

## 0.14.6
_Released: 2026-12-15_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.14.5` ➡️ **`v0.14.6`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.14.6` (`sha256:47f642bddba0f0792c76d1a382e61615f98a7a1575a74c6c840dadfaac695be3`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Changed:** Add a widget lists the widgets in groups: Time & weather, Server, Apps, Tools.
- **Fixed:** Opening Home OS from the iPhone home screen: the navigation bar no longer shows too low and then jumps up. While iOS is still sizing the page (it starts as tall as the whole screen, then shrinks under the status bar) the bottom bars stay hidden and fade in at their place.

---

## 0.14.5
_Released: 2026-12-15_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.14.4` ➡️ **`v0.14.5`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.14.5` (`sha256:1cfb8c97ade349e54529735a2d2742343df85de4bab08e83d9dc0081dcd544a5`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Fixed:** The Storage widget (OmniDrive) and the Updates widget (AppManager) could stay on an error such as "cannot reach OmniDrive: context canceled" for up to 10 minutes, until the API token was entered again. When the page was closed or reloaded mid-request (iPhone locking, switching apps) the error was cached. The server now finishes the request on its own, retries a failed answer after 15 seconds and keeps showing the last good answer during a short outage.
- **Changed:** Add a widget: the title and close button stay at the top; only the list scrolls.

---

## 0.14.4
_Released: 2026-12-15_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.14.3` ➡️ **`v0.14.4`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.14.4` (`sha256:51cd9cb22d63633c1a2835a4bc98d3beebc4738818a37a810e868d62f65c014a`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Changed:** Editing the home screen is calmer: widgets only show the remove button; tap a widget to show its controls (move, size, style, page) under it, tap it again or another widget to switch. The selected widget gets a solid accent outline, its controls no longer cover the widget or its neighbours and stay inside the screen, and "Page 1" stays on one line.

---

## 0.14.3
_Released: 2026-12-15_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.14.2` ➡️ **`v0.14.3`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.14.3` (`sha256:a68612ed8b2937e91f76f4ee2c0d6680698f312c8a0ced45c57e027c1678ad51`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Changed:** Two widgets were both called "Server". The one with CPU, RAM, SSD and running apps is now **Resources** ("Tài nguyên"); the one with CPU, RAM, disk, network and uptime in one card is now **Server overview** ("Tổng quan máy chủ"). Saved widgets are unchanged, only the names.

---

## 0.14.2
_Released: 2026-12-15_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.14.1` ➡️ **`v0.14.2`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.14.2` (`sha256:6624d2fc99fd84beca1fecea632cb70ede66d8777915d0b7de780ee151bf0b5d`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Fixed:** A light Home OS no longer flashes dark at start: until the server's settings arrive, the look of the last session (saved on this device, `homeos_look`) is used instead of the dark defaults, which also overwrote the light splash screen.

---

## 0.14.1
_Released: 2026-12-15_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.14.0` ➡️ **`v0.14.1`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.14.1` (`sha256:b830d7693859457d2318579fe3182c606e3c9a8dd329dec56fc0154d4cd51424`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Changed:** Settings → Appearance: new **App start** section with *Splash screen* (switch) and *Preview*, as rows with icons like OmniDrive / Backup Manager (moved from Behaviour).
- **Changed:** Settings → Appearance: the preview's glass sample now has coloured shapes behind it (and the home screen's own glass tint), so blur and opacity are visible in light mode too.
- **Changed:** Home screen: on a page without widgets the app icons start at the top, level with the widgets of the other pages (no empty gap above them).
- **Fixed:** Moving an app that Home OS shows by itself (core apps such as Ubuntu Update / Backup Manager, or `homeos.enable` label apps) no longer jumps back to its old place after reopening Home OS: the new order is now saved for these apps too.

---

## 0.14.0
_Released: 2026-12-13_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.13.0` ➡️ **`v0.14.0`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.14.0` (`sha256:1e086add88b29eb44b04a2ff63782ea3ff7e08b5b3bea1efef9cf9534303f9d0`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Added:** Backup Manager Pro as a core Home OS app (found by name / image — `backup-manager` or the old `casaos-backup-manager` — or the label `homeos.core: backup`): opens seamlessly full screen in its embedded mode, signed in with a one-time ticket when its sign-in code is set (`GET /api/backupmanager/sso`, Settings → Connected apps → Backup Manager Pro; needs the Backup Manager version with "Sign-in from Home OS").

---

## 0.13.0
_Released: 2026-12-13_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.12.0` ➡️ **`v0.13.0`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.13.0` (`sha256:62a57d4881fe3d188358999d670d25a409d5bb3d8fa2695bb79e41a19eec9c58`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Added:** Ubuntu Update as a core Home OS app (found by name / image or the label `homeos.core: system`, own icon): opens seamlessly full screen in its embedded mode, signed in with a one-time ticket when its sign-in code is set (`GET /api/ubuntuupdate/sso`, needs Ubuntu Update 0.6.0).
- **Changed:** Settings: AppManager Pro, OmniDrive Pro, Home Assistant and Ubuntu Update moved into one "Connected apps" row; tap it to see each app's settings (back returns to the list).

---

## 0.12.0
_Released: 2026-12-13_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.11.1` ➡️ **`v0.12.0`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.12.0` (`sha256:d6097bad2b064e2ab1a60ee2167991920b271ac82454f07d1f16ec179f6667cd`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Splash screen when Home OS starts:** the Home OS icon is drawn piece by piece (roof, then the four tiles), stays at least 2 seconds and closes when the first data has loaded, with the icon zooming out and the screen opening in a circle onto the home screen. Once per app start (not on reload in the same session, not on back / forward). Settings → Behaviour → *Splash screen* turns it off and *Preview* plays it. Follows light / dark and "reduce motion". AppManager Pro gets the same (Settings → Appearance → App start); it is not shown inside Home OS.

---

## 0.11.1
_Released: 2026-12-06_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.11.0` ➡️ **`v0.11.1`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.11.1` (`sha256:97e5caa7db62557e0c8568c556179ab2539c7ac28808301464ff834471055665`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Update from About (Home OS, Files / OmniDrive, App Manager):** when a new version is out, *Update* in Settings → About of Home OS, and *Update now* in the About page of OmniDrive Pro (1.1.19+) and AppManager Pro (0.32.0+) opened inside Home OS. Home OS only asks AppManager to update the container and shows *Updating…* with a progress bar and then *Update complete*; AppManager does every step (backup of the image, compose file and config, pull, recreate, health check, automatic rollback with the data kept). If the new version fails, it says AppManager went back to the previous version. Home OS reloads itself after its own update. Needs the AppManager API token (Settings → Server). New: `GET /api/system/self` (Home OS's own container; `HOMEOS_CONTAINER` to set it), update jobs carry `progress` (stage + percent; from AppManager 0.32+, worked out from the job log for older AppManager).
- **Update an app without opening AppManager:** tap the blue update dot on an app icon (home screen or dock) for a sheet with the versions and *Update*; an app opened inside Home OS shows a floating *Update available · Update* bar (Files too). Progress and errors are shown in place, the dot spins while it runs, and the app reloads when it is done. Uses the AppManager API token Home OS already has (AppManager Pro 0.28+). Tapping *Update* also updates apps held back by an auto-update rule, like in AppManager.
- **Network widget, size XS:** a small download / upload graph under the speeds.
- **Server widget:** CPU, RAM and disk as three rings with the values beside them, download / upload speed and server uptime in one card (S / M / L; L adds the network graph, Home OS uptime and load). Tap it for the history.
- **Fixed:** Widget gallery: the style buttons (Timer / Stopwatch / Countdown, By CPU / By RAM, Hourly / Weekly, Date / Month) sit in one row under the description instead of a narrow column squeezing the text.
- **Fixed:** Search on the web from the iPhone Home Screen app: the in-app browser that stayed behind as a blank white page after iOS handed Google over to the Google / Safari app now closes when you come back to Home OS (bookmarks too).
- **Fixed:** Uptime widget, size S: the time no longer wraps and pushes the other lines out (big numbers with small units, shorter Home OS line).

---

## 0.11.0
_Released: 2026-12-06_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.10.2` ➡️ **`v0.11.0`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.11.0` (`sha256:0d6c734581715a464572890d9d0862d0c321c6c6f15e7a07e478f625a13e86e4`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Precipitation map in Weather:** a radar card under the forecast (RainViewer, last 2 hours in 10-minute steps, CARTO base map). Tap it for a full-screen map: drag to move, zoom, back to your place, play / pause and a time slider, colour legend.
- **Drag a widget to another page:** in edit mode, hold a widget (or an app icon) at the left / right edge of the screen to move it to the previous / next page; past the last page a new page is made (up to 6).
- **Drag apps into the dock:** with *Apps* in the bottom bar, drag an app from the home screen onto the dock (up to 5, the others move aside to show where it lands); in edit mode the dock icons jiggle, drag to reorder, drag out or tap − to remove.
- **New widgets:** *CPU per container* / *RAM per container* (top running containers, tap to open the matching app), *Network* (download / upload speed with a 40-point graph, total since boot), *Uptime* (server, Home OS, load), *Bookmarks* (up to 12 links, edited from the widget menu). API: `GET /api/containers/stats`, `/api/system/network`, `/api/system/uptime`. The Network widget shows the host's traffic when the host's `/proc` is mounted (`- /proc:/host/proc:ro`, optional, see `docker-compose.yml`) or with `network_mode: host`; otherwise the Home OS container's own traffic.
- **Calendar views and search:** Day, Week, Month and List views (remembered on the device). Day / Week use a time grid with all-day events on top, side-by-side overlapping events and a now line; double-click an empty slot to add an event. Search finds events by title, place or note, with the next dates of repeating events.
- **Notes formatting and folders:** headings, bold / italic / strikethrough, bullet / numbered lists, checklists you tick in the note, quotes, links; a format bar above the keyboard, Enter continues a list. Folders as chips at the top (new / rename / delete — notes in a deleted folder move out of it), move a note to a folder from the editor. Notes are still stored as plain text (light Markdown), so widgets, search and backups keep working.
- **Search engine for Spotlight:** Settings → Home screen → *Search engine*: Google, DuckDuckGo, Bing, Brave Search, Ecosia, Startpage or your own address with `%s` (e.g. a SearXNG at home).
- **Changed:** Notifications and links can open Weather and Notes directly (`?show=weather|notes`).

---

## 0.10.2
_Released: 2026-12-06_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.10.1` ➡️ **`v0.10.2`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.10.2` (`sha256:2f5ed048f60f59531bec57fa53c9acdc4489302eb4bab63be0f24c0fbd1a51ff`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Fixed:** Apps opened inside Home OS (App Manager, Files, Home Assistant, any app through the proxy) showed scrollbars on iPhone, even on a short page: a swipe the app could not use scrolled the Home OS home screen behind it, and iOS drew that scroll indicator over the app. The home screen is now locked while an app is open, Home OS hides its own page scrollbar, and the framed page gets a no-scrollbar style (same-origin apps).

---

## 0.10.1
_Released: 2026-12-05_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.10.0` ➡️ **`v0.10.1`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.10.1` (`sha256:0852b8c24b8deda1057cac7a5c77fbcef4f70cac289a4683ae68cdfa13a5f3f8`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Web Push (notifications on this device):** Settings → Notifications → *Notifications on this device* → *Turn on notifications*. When a Clock timer ends or a Calendar reminder is due, the Home OS server sends a Web Push to every device that turned it on, even when Home OS is closed (no Bark needed; the *Timers* / *Event reminders* switches still decide what is sent). Tapping the notification opens the Clock / Calendar. *Send test*, *Turn off*. Encryption RFC 8291 (aes128gcm) and VAPID RFC 8292 (ES256) with the Go standard library only; at most 20 devices, a device the push service reports gone (404 / 410) is removed. Needs https (or localhost); on iPhone, Home OS must be added to the Home Screen (iOS 16.4+). API: `GET /api/webpush`, `POST /api/webpush/subscribe|unsubscribe|test`.
- **Search (Spotlight) on the web:** after the apps, notes and events, *Search Google for “…”*, and *Open website* when the text is an address (`example.com`, `http://192.168.1.5:8080/…`); both open in a new tab.
- **Search with the keyboard:** the arrow keys pick a result (the app grid moves by row and column), Enter opens the picked one; the first result is picked as you type (Return / *Search* on the iPhone keyboard opens it).
- **Fixed:** Home Assistant inside Home OS: the page's scrollbar is hidden (iOS drew it fixed at the right edge), like Home OS's own screens; AppManager Pro and OmniDrive Pro hide theirs the same way.

---

## 0.10.0
_Released: 2026-12-05_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.9.3` ➡️ **`v0.10.0`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.10.0` (`sha256:5734f19c5a29d53a975172c69098813d6cb7abf5bfccfb110de1871ae43dba1e`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Single sign-on Home OS → Files (OmniDrive Pro):** Settings → OmniDrive Pro → *Sign-in code* (`hos_…`, made in OmniDrive → Security → Sign-in from Home OS; needs OmniDrive Pro 1.1.13+). With a code, the Files app opens already signed in: Home OS signs a one-time ticket (HMAC-SHA256, valid 60 s) and opens `/api/omnidrive/sso` → OmniDrive's `/__wpro_api/homeos_sso`, the same way as AppManager. The code never reaches the browser; without it Files opens as before.
- **Pick a wallpaper or app icon from Files:** *From Files* next to *Choose a photo…* (Wallpaper) and *Upload image* (app icon) browses OmniDrive folders with thumbnails and copies the picture into Home OS like an upload (`/api/omnidrive/image`, `POST /api/omnidrive/import`, read-only token, JPEG / PNG / WebP / GIF / AVIF, never SVG).
- **Back up to Files:** Settings → OmniDrive Pro → *Back up to Files*: choose an OmniDrive folder, *Back up now* and an optional daily backup (`home-os-backup-YYYYMMDD-HHMMSS.json`, OmniDrive keeps the newest 10; retried an hour after a failure). Writing uses a ticket signed with the sign-in code, so the API token stays read-only. API: `GET` / `POST /api/omnidrive/backup`.
- **Changed:** Files follows the Home OS corner style (Rounded / Soft / Crisp) as well as the accent, light / dark and glass (OmniDrive Pro 1.1.13+).
- **Changed:** App Manager follows the Home OS glass (Glass Blur / Surface Opacity) when opened inside Home OS (AppManager Pro 0.31.0+).
- **Changed:** Settings: redesigned unsaved-changes bar — a floating liquid-glass capsule with a change count, round Undo and an accent Save button; the change list shows old → new values (colour names with swatches) and can undo a single change.
- **Fixed:** Settings → Wallpaper: the preview of *Your photo* stayed empty after choosing a new photo.

---

## 0.9.3
_Released: 2026-12-05_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.9.2` ➡️ **`v0.9.3`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.9.3` (`sha256:104b3a99953daad2bfd9f559a12b0ea45f1852c56f46881aa098ae2085169b22`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Settings → Home Assistant → Remembered sign-ins:** lists each address Home Assistant is remembered for (LAN / https) with the time it was saved, and a *Forget* / *Forget all* button. API: `GET /api/homeassistant/logins`, `POST /api/homeassistant/logins/forget` (no tokens are ever returned).
- **Remembered Home Assistant sign-ins are encrypted:** the refresh tokens kept by the relay are sealed with AES-256-GCM using a key in `ha-relay.key` next to the database (created on first start, mode 0600), so a copy of the database alone no longer reveals them. Sign-ins saved by 0.9.1 / 0.9.2 are still read and get encrypted on the next change.

---

## 0.9.2
_Released: 2026-12-05_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.9.1` ➡️ **`v0.9.2`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.9.2` (`sha256:8a0ec1524640ffea78613c8cba07b041bfaa4f0176bd9e5d36babddd6226a288`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Home Assistant no longer flashes light for a second when Home OS comes back:** after the phone reloads the frame (back from the iPhone home screen), Home Assistant painted its launch screen and first page like the phone's light / dark setting and only switched to its own theme once connected. Home OS now hands its light / dark to the relay with the ticket; the relay paints Home Assistant's launch screen and background in it and gives Home Assistant a light / dark theme when the frame has none saved.
- **Home Assistant back button:** glass button on the bottom right (was dark, on the left).

---

## 0.9.1
_Released: 2026-12-05_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.9.0` ➡️ **`v0.9.1`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.9.1` (`sha256:2598574ef91e5a96174f836e5d03de96b47b751a9e3dea48c6951d68dd6a7daa`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Home Assistant remembers its sign-in inside Home OS:** Safari and home screen apps may clear the storage of the Home Assistant frame when Home OS is closed, so Home Assistant asked for the password every time (even with *Keep me logged in*). The relay now keeps the refresh token Home Assistant gives at sign-in on the Home OS server and hands it back to the page before Home Assistant starts when the frame's storage is empty; only a browser with a relay session (Home OS ticket) gets it. Signing out in Home Assistant, a token Home Assistant refuses, or turning off the new *Remember the Home Assistant sign-in* switch (on by default, *Settings → Home Assistant*) makes Home OS forget it.
- **Home Assistant icon appears right away:** turning Home Assistant on (or off) in Settings now updates the home screen at once; before, the icon only showed after closing and reopening Home OS.
- **Home Assistant relay when Home OS is open on its https domain at home:** Home OS used an `http://<domain>:8124` relay address there, which the browser blocks inside an https page. Home OS now uses the Cloudflare relay address whenever Home OS itself is open on https (also at home, with the Access sign-in when needed); the home-network relay defaults to the server's LAN IP instead of the domain name.

---

## 0.9.0
_Released: 2026-12-04_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.8.2` ➡️ **`v0.9.0`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.9.0` (`sha256:8be5e184132e6627e0265e17571ccef46e3a01a5585289bedfb0ec6cd1cd6072`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Home Assistant as a core app:** new *Settings → Home Assistant* with an on / off switch and the address of any Home Assistant server (a web address or a LAN IP + port). While it's on, a Home Assistant icon sits on the home screen (it can't be removed until the switch is off) and opens full screen inside Home OS, with no address bar and a round button back to Home OS. *Test connection* checks that the address is Home Assistant and whether it allows being shown inside Home OS (without using a failed-login request). When Home Assistant blocks framing (its default), the app shows the steps instead of a blank page: Home Assistant 2026.12+ → Settings → System → Network → HTTP server → More options → turn off *Send X-Frame-Options*, then press *Confirm* after the restart; older versions: `http: use_x_frame_options: false` in `configuration.yaml`. An `http://` Home Assistant inside an `https://` Home OS is explained too (browsers block it).
- **Home Assistant relay ("Through Home OS", the new default):** Home OS relays Home Assistant on a port of its own (`8124`, env `HOMEOS_HA_PORT`, `off` to disable) and removes the framing block, so nothing has to change in Home Assistant. Only a browser that came from the Home OS icon gets in (a one-time signed ticket, swapped for a signed cookie); Home Assistant's own sign-in still applies. Away from home the relay uses a Cloudflare Tunnel hostname of its own, kept behind Cloudflare Access by default: the first time, Home OS sends the window through the Access sign-in and back, then opens Home Assistant. Settings show the steps; *Directly* keeps the previous mode.
- **"Time's up" banner covered the Clock app's tab bar** (and the Weather / Calendar bottom bars): the banner now measures the bars that are on screen and always sits just above the highest one, on the home screen and inside the built-in apps.
- **Dragging a Large widget back up left one small widget behind:** dragging a full-width widget into a row of two small widgets now moves both small widgets together (up: the large widget goes before the row, down: after it), also when the finger is over the empty half of a row. The page no longer scrolls by itself while a widget is lifted (browser scroll anchoring), which made the finger land on the wrong row.
- **Files (OmniDrive): back button in OmniDrive's own header.** Newer OmniDrive Pro versions replace their logo with a round ‹ button when opened inside Home OS (like App Manager), so the floating Home button no longer covers the file list. With older OmniDrive versions and on OmniDrive's login page Home OS still shows its floating button.

---

## 0.8.2
_Released: 2026-12-03_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.8.1` ➡️ **`v0.8.2`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.8.2` (`sha256:7975b6f4165ee1b415705cdba74113af7d82eeeba6e45f0a61acb10601ba4219`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Weather: swiping to another place no longer shows the home screen in between.** The places left and right of the current one now sit next to it while you swipe (like iOS), so the next place slides in under your finger; when the swipe ends it simply becomes the current page.
- **Weather page dots show only while swiping** and fade out about a second after the page settles.

---

## 0.8.1
_Released: 2026-12-03_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.8.0` ➡️ **`v0.8.1`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.8.1` (`sha256:3eb6cfc55b21aa006636f17e5aefdce70e71b7f98adb071c9df6b876833d04f9`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **AppManager opened too low inside Home OS** (big empty band under the status bar): on iPhones where iOS lets the page draw under the status bar even with the opaque style (Settings → About shows *safe-area 62px*), Home OS and AppManager both left room for it. Home OS now leaves it to AppManager, whose own header covers the status bar area like when it runs on its own.
- **Core apps stayed core only while their name matched the container:** after renaming AppManager (e.g. "App Manager") and an update that recreates its container, Home OS lost the link — AppManager opened as a normal web page and a second "Appmanager Pro" icon appeared. Home OS now finds the recreated container by its address and by what the app is, and links a hand-pinned AppManager / OmniDrive address to its container too.
- **Fixed names for core apps:** AppManager is always **App Manager** and OmniDrive is always **Files** (the name field is read-only in Edit). Any spelling of an OmniDrive container (`omnidrive`, `OmniDrive Pro`, `Omnidrive pro`, `omnidrive-pro-docker` …) is the core Files app.
- **Files (OmniDrive) opens like a core app:** full screen without the Home OS address bar, the status bar area in OmniDrive's colour and a round button back to Home OS.

---

## 0.8.0
_Released: 2026-12-03_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.7.9` ➡️ **`v0.8.0`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.8.0` (`sha256:54ac857b904b9bb09e7c492f8c9807bb820b68c1d9507176755511d8f81e519b`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Timers ring the phone through Bark:** when a Clock timer ends, the Home OS server sends a Bark alarm (alarm sound repeated for 30 s, time-sensitive), so the iPhone rings and vibrates even when Home OS is closed. On by default when Bark is set up; toggle in Settings → Notifications → *A Clock timer ends*.
- **Weather app: swipe between places** (My Location first, then the saved cities) with iOS-style page dots in the bottom bar; the hourly strip keeps its own sideways scroll.
- **OmniDrive Pro as the core *Files* app:** an OmniDrive container (by name / image, or label `homeos.core: files`) is always on the home screen and can't be removed. Settings → OmniDrive Pro takes the address (empty = the detected container) and a **read-only API token** (`odp_…`, created in OmniDrive → Security → API Tokens; kept on the Home OS server, never sent to the browser).
- **Storage widget** (XS / S / M / L): disk use ring of the OmniDrive server, free space, and the biggest folders with bars (M / L). Tap a folder to open the Files app right in that folder. Backend: `GET /api/omnidrive/status` (cached 10 min; folder sizes are measured by OmniDrive), `GET /api/omnidrive/list?path=`.
- **Reorder by drag:** world clocks (Clock → World Clock → Edit, drag the handle) and saved weather places (Weather → list → Edit). *My Location* (GPS) always stays first and can't be moved.
- **Timer & Stopwatch widget** (XS / S / M, three styles): running timers with a progress ring (M lists up to three), the stopwatch with its last laps, or the next countdowns in days. Tap to open Clock on that tab. Updates right away when the Clock app changes something.
- **Notes widget can show one chosen note:** in edit mode tap the note button in the widget's toolbar and pick a note, or *Latest* for the notes you edited last (as before).
- **Calendar alerts:** an event can have an *Alert* (at the time / 5 min … 1 week before; all-day events: on the day or 1 / 2 / 7 days before, at 09:00). The Home OS server sends it through Bark (time-sensitive), so it reaches the phone with Home OS closed. Repeating events are included (lunar-yearly too: the lunar calendar now also exists on the server, same results as the app). Each event keeps the time zone of the device that saved it, so a server running in UTC still rings at the right local time. Toggle in Settings → Notifications → *Calendar event alerts*.
- **Weather: locate button in the middle of the bottom bar** (arrow icon, filled while you're on My Location): jumps back to My Location, or asks the GPS for a fix when the weather follows the device. Replaces the reload button.
- **Sign in to AppManager Pro from Home OS (SSO):** paste the *link code* (`hos_…`, created in AppManager → Settings → Sign-in from Home OS, AppManager 0.29+) into Settings → AppManager Pro. Opening AppManager then goes through `GET /api/appmanager/sso`, which signs a one-time ticket (HMAC-SHA256, valid 60 s) so AppManager signs you in as the account chosen there instead of asking for a password. The code stays on the Home OS server (never sent to the browser); without a code AppManager asks for its password as before.
- **Home navigation bar sits lower:** like iOS tab bars it now stays just above the home indicator (about 22 pt from the bottom on Face ID iPhones instead of 46 pt); the search pill and sheets follow it.
- **Home OS app icons redrawn** (AppManager Pro, OmniDrive Pro, CasaOS Backup Manager, Home Assistant, Z-Wave JS UI): every drawing stays inside the safe area of the rounded square (nothing cut by the corner, no odd overlaps), and the home screen shows them as 512 px WebP images (`node assets/render-app-icons.js`), since iOS Safari sometimes drew the SVG version at low resolution (jagged on Retina screens).
- **New-event sheet** is frosted glass over the calendar instead of a flat black panel.
- **Weather app has a glass look:** cards, the place list, the search field and the buttons are frosted glass with a light rim.
- **Timer sound on iPhone:** the in-page chime now unlocks audio on every tap until it works (iOS needs touchend / click, and re-locks after the app was in the background), plays with the silent switch on (audio session `playback`, Safari 17+) and repeats every 3 s for up to a minute until *Stop*. (iOS Safari has no vibration API — the Bark alarm covers vibration.)
- **The "Time's up" banner no longer covers the top bar:** it now sits at the bottom, above the dock / tab bar.
- **Timer & Stopwatch widget M** no longer looks too big for its tile: same height as the other M widgets, with even padding.
- **Dragging widgets on the iPhone:** finger drags now use touch events on the widget itself, so the drag no longer stops after the first swap (iOS lost the pointer when the widget moved in the grid), the page doesn't scroll while a widget is lifted, and the long-press callout / text selection is off in edit mode.

---

## 0.7.9
_Released: 2026-12-03_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.7.8` ➡️ **`v0.7.9`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.7.9` (`sha256:adc540bd395a44b1c714165cefa517e46ee96500cfe1f29263bf63ac3e50e657`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Clock app** (iOS Clock style) with a live analog icon (the orange second hand sweeps): *World Clock* (add cities by search, day and hour difference), *Countdowns* in place of Alarms (a web page can't ring while it's closed — count the days to Lunar New Year, a birthday, a trip; yearly repeat, colours, a Lunar New Year suggestion), *Stopwatch* with laps (best / worst highlighted) and *Timers* (wheel picker, label, quick starts, pause / resume). Add the icon from the widget gallery → App icons.
- **Clock backend:** `GET /api/clock`, `POST/PUT/DELETE /api/clock/{cities|timers|countdowns}[/{id}]`, `PUT /api/clock/{kind}/order`, `PUT /api/clock/stopwatch`. Timers and the stopwatch run on server time, so every device shows the same ones; world clocks and countdowns are included in backups.
- **Timer alerts:** when a timer ends while Home OS is open (any screen), a banner with a chime and vibration appears; *Stop* clears it everywhere.
- **Weather app: places.** The list button opens the places list: *My Location* (what the widgets use) plus saved cities with their current weather; search to add a city, tap to view it, *Edit* to remove a city or pick the one the widgets follow (*Use GPS location* goes back to automatic).
- **Added:** `GET /api/weather/search?q=&lang=`: place search through the Home OS server (cached), used by the Weather app, Settings and the Clock app.
- **Clock app icon redrawn like the iOS one:** a square dial with long hour ticks and short minute ticks following the rounded edge, big 12 / 3 / 6 / 9, white hands with a thin stem and the orange sweeping second hand.
- **App status widget XS / S:** same layout in both sizes — the title on top, the ring and count centred below (S: a bigger ring with the count inside) — instead of content at the bottom in XS and at the top in S.

---

## 0.7.8
_Released: 2026-12-03_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.7.7` ➡️ **`v0.7.8`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.7.8` (`sha256:9bee9bffc96d45a963b257f8b2b33638f199645a2aaef8dc3ad59a8457415f69`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Calendar widget XS:** the big day with the weekday, month and lunar date stacked right next to it (left-aligned), the whole group centred in the tile; sizes follow the tile width so two-digit days fit on narrow phones (Vietnamese month shown as "Thg 12").
- **Clock widget XS / S with weather:** bigger time (about +15 %), still left-aligned with the date above and the weather below.

---

## 0.7.7
_Released: 2026-12-03_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.7.6` ➡️ **`v0.7.7`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.7.7` (`sha256:e41e5a127b55d74a24535560615db8784eb53c7cbc0b889c90adc6a1e8985a5c`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Each widget keeps its own size:** a widget no longer stretches to the height of the one next to it. XS is a short tile and S a square (like iOS); M / L, Notes and Updates follow their content.
- **Clock and Server have XS and S again:** XS is the old short tile; S is new and square (Server: four ring gauges; Clock: a bigger time). Clocks saved as S now show the square tile.
- **Bigger clock without weather** (M: ~124 px instead of 104 px); with seconds or AM / PM it is a bit smaller so everything still fits on a phone.
- **Changed:** Small Server tiles scale with the tile width, so they fit on narrow phones too.
- **Fixed:** The clock's *With weather / Clock only* button in edit mode showed an off-centre icon.
- **Fixed:** Notes widget: the *Notes* title wrapped onto two lines on small tiles, and the S tile could cut the note text; the title now stays on one line and the tile grows to fit.

---

## 0.7.6
_Released: 2026-12-03_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.7.5` ➡️ **`v0.7.6`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.7.6` (`sha256:891bf9994194591be06c458155d3aafe88da886bcf4d10126e11a05ed25ee4f3`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Weather app** (iOS Weather style): tap the Weather widget or the new *Weather* app icon (widget gallery → App icons). A sky that follows the weather with its effects, a big header that collapses while scrolling, hourly conditions with *Temperature / Rain / Wind* tabs (24 h), the 10-day forecast with temperature bars and rain chances, air quality (US AQI, PM2.5, PM10), a wind compass with gusts and direction, the moon phase (illumination, next full moon) and tiles for sunrise / sunset, UV, feels-like, precipitation, visibility, humidity / dew point and pressure.
- **Weather through the Home OS server:** `GET /api/weather` and `/api/weather/air` fetch Open-Meteo on the server, cache each ~1 km cell for 10 minutes and serve the last answer (up to 12 h) when Open-Meteo can't be reached, so the LAN and Cloudflare addresses share one source; the browser falls back to Open-Meteo directly if the server can't help.
- **XS widget size:** half width and short (like the small Server / Clock tiles) for App status, Calendar, Notes, Weather and Updates.
- **Drag widgets to rearrange** in edit mode, in any direction (left / right / up / down) — the order is saved when you let go. The toolbar arrows now move a widget one place earlier / later (‹ ›).
- **Clock widget: With weather / Clock only** button in its edit toolbar; without weather the date and time are centred (M) or centred and larger (S).
- **Solid (iOS) widget background now applies to every widget** (the Server and Clock tiles stayed glass before). The Weather widget always keeps its sky colours — they are its signature look.
- **The Search pill flickered in edit mode:** in edit mode only the page dots show (when there are two or more pages).
- **Calendar / Notes top matches the status bar:** the dimming starts below the top bar and the progressive blur begins with the exact Home OS colour, so no darker band.
- **Search:** tapping empty space closes it (not only the ✕ button).

---

## 0.7.5
_Released: 2026-12-03_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.7.4` ➡️ **`v0.7.5`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.7.5` (`sha256:477634c269fc52cb6fda8960958341431909fefcac8960eebb996e6660e66213`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Search slides up from the bottom, like iOS:** tapping the *Search* pill opens a sheet whose search field sits at the bottom (kept just above the iPhone keyboard) with a round close button, and suggested apps (recent first) stacked above it; results build up from the bottom. The pull-down gesture is gone.
- **Calendar and Notes sit on the Home OS wallpaper** (dimmed) instead of plain black, with an iOS-style progressive blur under the floating top buttons and translucent cards — the status-bar area and the app now share one background on iPhone.
- **Removed:** The *Fixed like iPhone* page style from 0.7.4: locking vertical scrolling made rearranging the home screen hard, so pages always scroll vertically again (and swipe sideways).

---

## 0.7.4
_Released: 2026-12-02_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.7.3` ➡️ **`v0.7.4`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.7.4` (`sha256:f0f532c7a3766b733f8db242668c86c9bbc4d72a83541029648327cfb21f839b`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Page style: Fixed like iPhone** (Settings → Home screen → Page style, phones only): every home-screen page fits exactly one screen and only swipes sideways; apps that don't fit move on to the next page automatically (extra pages appear as needed, shown in the page dots), and pulling down on the home screen opens Search. *Scroll* stays the default; wide screens always scroll.
- **Calendar app redesigned like iOS Calendar:** round glass buttons float over the page (‹ year back home, Lunar, +), a large month title, one tall row per week with the month label above the 1st, the lunar day inside each date (today in a red circle), event chips right in the grid (+N when more), and floating *Today* and month arrows at the bottom.
- **Notes app redesigned like iOS Notes:** large title with the note count, notes grouped into rounded cards (Pinned, Today, Yesterday, Previous 7 Days, then by month); the search field stays at the top as a round glass capsule with a round *New note* button beside it; the note editor uses the same glass buttons.
- **Calendar and Notes looked cut off at the top on iPhone:** the status bar kept the Home OS colour above the black app; it now takes the app's background while the app is open.

---

## 0.7.3
_Released: 2026-12-02_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.7.2` ➡️ **`v0.7.3`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.7.3` (`sha256:8b16f83f38fa0538397d806801769990913b57b9edb92e03512788ee63a0894b`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Settings are split into smaller pages:** *Home screen* keeps the grid (columns, icon size, app names, folders, behaviour); *Widgets* (edit widgets, widget background), *Navigation bar* (style, tabs or app icons, dock apps, position), *Wallpaper & Home OS icon* and *AppManager Pro* (address, API token, connection test) are now pages of their own, so no page mixes unrelated options.

---

## 0.7.2
_Released: 2026-12-02_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.7.1` ➡️ **`v0.7.2`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.7.2` (`sha256:d8924bce906822ec8cd7d0ae71a5822edc1e74ae39315ea0c25efca5f200e9d1`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Widget background: Glass or Solid** (Settings → Home screen): *Solid* gives every widget an opaque black card (white in light mode) like iPhone widgets, with a glass rim of light. The Weather widget keeps its sky colours.
- **Small Month calendar widget redesigned like iOS:** lighter numbers, more space between rows, the grid fills the tile, and "DEC | 24/10" sits on one baseline at the same size with a hairline divider.

---

## 0.7.1
_Released: 2026-12-02_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.7.0` ➡️ **`v0.7.1`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.7.1` (`sha256:afcdd6e7bd87b41016572b9f7c944e03d6b202eb1589912e8122d9b48c8584c7`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Clock & weather is back to the classic layout** (clock with the weather beside it); the forecast card is no longer attached under the clock (it could overlap the next widget) — add the separate *Weather* widget for it. New switch in Settings → Clock & Date: *Weather next to the clock*. Clock sizes are now S and M (an L clock becomes M).
- **Small Calendar widgets look like iOS:** weekday / month, the big day number and the lunar date (or the month grid) scale with the tile instead of sitting small in the middle.
- **New Home OS icons didn't show** after updating, even after clearing the cache: the icon files are now versioned (`?v=`) and always revalidated.

---

## 0.7.0
_Released: 2026-12-02_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.6.5` ➡️ **`v0.7.0`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.7.0` (`sha256:d7a6d4835426daf621f5d69be439e54c24156e8d9ec811c39db75533dea0551e`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Home-screen pages:** swipe sideways between pages (up to 6). In edit mode the last page is *Add page*, an empty page can be removed, an app moves to another page from its Edit sheet (*Home screen page*) and a widget with the page button in its toolbar; new widgets go to the page you're on.
- **Search pill above the dock, like iOS:** it shows *Search* and turns into page dots while you swipe (and in edit mode), then back to *Search*. Tapping it opens a full-screen search for apps, notes and calendar events, with recently opened apps as suggestions (accents ignored, e.g. "ghi chu" finds "Ghi chú").
- **Navigation bar → Show: Default / App icons:** *App icons* turns the bar into an iOS-style dock with up to 5 apps you pick in Settings (with update / problem badges); Recent, Discover and Settings move to a grid button in the header.
- **AppManager Pro is a core Home OS app:** detected automatically (by name / image, or the label `homeos.core: apps`), always on the home screen (can't be removed) and opened seamlessly full screen through the Home OS proxy with AppManager's embed mode (its own "‹ Home OS" back button, Home OS theme, accent and language). Add an AppManager **API token** (scope *Update*) in Settings → Server: it stays on the Home OS server, is never sent to the browser, and the AppManager address can be left empty (the detected container is used).
- **Update badges** on app icons, an **Updates widget** (one-tap update, follows AppManager's background job) and **Start / Stop / Restart / Update / Check** in the Edit app sheet — done by AppManager through its API, Home OS keeps the read-only Docker socket. *Open in AppManager* jumps straight to that app (`?app=`).
- **Calendar app** (Apple-style month view, swipe between months, Vietnamese lunar dates and the lunar year name, events with all-day / time range / location / colour / notes and repeats: daily, weekly, monthly, yearly and *every lunar year* for anniversaries) and **Notes app** (pinned and other notes, search, first line is the title, saves while typing, an emptied note disappears). Stored in the Home OS database (`/api/calendar/events`, `/api/notes`) and included in the settings backup.
- **Calendar and Notes icons in the app grid** (widget gallery → *App icons*): a live calendar icon with today's weekday and date, and a Notes icon; they move, resize and remove like any app.
- **Weather widget** (new, add several): an Apple-style card coloured by the sky (day / night, clear / cloudy / rain / snow) with soft animated effects — sun glow and turning rays, drifting clouds, rain, lightning, snow, stars at night. *S* = now with high / low, *M* = next hours or (*Weekly*) a rain summary like "Rain stopping around 14:00" plus the coming days, *L* = hours and the next five days with temperature bars.
- **New Home OS app icons** (AppManager Pro, OmniDrive Pro, Backup Manager, Home Assistant, Z-Wave JS UI) and the built-in *iOS* style icons: opaque, vivid gradients that fill the whole icon with bold white artwork, like iOS app icons — no more see-through glass or inner frame, so they stay crisp on any wallpaper.
- **The Search pill sits in its own space** between the last row of icons and the dock (more room below the grid), with an iOS liquid-glass finish also on the page dots; it steps aside while an icon or widget scrolls underneath it.
- **Calendar widget redesigned like iOS:** *S* shows either the date (red weekday, big day, lunar date) or the month grid (switch with the style button in edit mode, or add either from the gallery), *M* shows today, what's up next and the month, *L* the month with lunar days and up next. Days with events are marked.
- **Notes widget** shows notes from the Notes app (the latest one at *S*, a list at *M* / *L*); tapping opens the note. Notes written in 0.6 widgets are moved into the Notes app automatically.
- **Weather icons are animated everywhere** (clock, widgets, hourly and daily rows): rays turn, rain and snow fall, lightning flickers. They stop when motion is turned off or the device asks for reduced motion.
- **Clock & weather at L** now shows the clock with the Apple-style forecast card below.
- **Widget sizes had no effect on phones** for Clock, Server and Search (M and L were both full width): Clock *S* is a small tile, *L* adds the forecast; Server *S* is a compact 2×2 tile, *L* one row per metric with bars; Search is *S* (half width) or *L* (full width).
- **Weather sometimes didn't show** (LAN and Cloudflare): the last weather is kept on the device and shown immediately, failed loads retry (1, 2, 4 … 10 min) and the weather refreshes when the app comes back to the foreground or goes online.
- **The home-screen app kept asking for location permission:** the position is remembered (on the device and in the settings, so the http LAN address uses the same place); Home OS only asks when it has no position at all (at most once a week) or silently while permission is still granted. Settings → Clock & Date has *Update location* to ask on purpose.

---

## 0.6.5
_Released: 2026-12-02_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.6.4` ➡️ **`v0.6.5`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.6.5` (`sha256:f2ea6149b7e0e2a40d1e7dbb702e710405cbe5e0a4fea0f692cacf43c5f3bf71`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **The 10 built-in icons are glass too** (home, shield, camera, hard drive, globe, play, activity, CPU, server, box — *iOS* icon style): a see-through gradient in each icon's colours with the same rim light and sheen.
- **Home OS app icons are glass:** each icon's background is now tinted, see-through glass in the app's colour (the wallpaper blurs through it) with the same rim light and sheen as the other glass tiles, and the artwork is drawn larger so it reads clearly at home-screen size, in dark and light mode.

---

## 0.6.4
_Released: 2026-12-02_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.6.3` ➡️ **`v0.6.4`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.6.4` (`sha256:5dce8cffd78194cc85914384ede25086f9a882932cc9526ad4743de80881aaeb`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Fixed:** Home OS app icons were too dark and soft: brighter background, stronger colour glow, crisper shadow.
- **Fixed:** Sheets (edit app, Discover, Recent, Settings…) no longer show a side scrollbar, and swiping inside a sheet no longer scrolls the home screen behind it.

---

## 0.6.3
_Released: 2026-12-02_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.6.2` ➡️ **`v0.6.3`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.6.3` (`sha256:c4614fae67bd47108a72612fc2fc53f834c4314caf44271bb04818c534cb092f`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Widgets you can edit:** tap ✏️ and every widget gets a remove button and a toolbar to move it earlier / later and switch its size (S / M / L — half, full or wide). Changes save immediately. Settings → Home screen → *Edit widgets* jumps straight there.
- **Widget gallery** (*Add widget* in edit mode) with four new widgets: **App status** (healthy apps vs. ones that need a look, tap to open), **Calendar** (today, or the month at M), **Wake-on-LAN** (one-tap wake for your saved devices) and **Notes** (saves itself; add as many as you like). Clock & weather, Server and Search are widgets too.
- **Clear cache** button in Settings → About: reloads the newest Home OS on that device, keeping settings, pinned apps and PIN.
- **Running → Recent:** the tab shows apps running in the background first, then recently opened apps (kept across reloads and iOS closing the home-screen app), with *Clear*; it is never empty any more.
- **Changed:** Widgets sit in a 2-column grid on phones and a 4-column grid on wide screens; on desktop Clock and Server share a row as before.
- **The home-screen app no longer gets stuck on an old version:** it checks for a new service worker on start, every 30 minutes and whenever it comes back to the foreground, and when the server reports a new Home OS build it drops its caches and reloads once. The page, service worker and manifest are always revalidated (`Cache-Control: no-cache`); hashed assets are cached for a year.

---

## 0.6.2
_Released: 2026-12-02_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.6.1` ➡️ **`v0.6.2`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.6.2` (`sha256:12f63e95ac97fbbca48fbdbafd54e26797e9f1cd79abd44e59e9d753bd1ea827`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Weather shows where it is:** the city name (picked city, GPS city or the time-zone city; prefixes like *Thành phố* dropped) plus high/low, feels-like and humidity.
- **Home OS app icons** designed for OmniDrive Pro, AppManager Pro, CasaOS Backup Manager, Home Assistant and Z-Wave JS UI. Containers with those names or images get them automatically (an auto-picked library logo is upgraded too); they're also in a new *Home OS* row at the top of the icon picker and usable as `homeos.icon: hos:<name>`.
- **PRO pill** next to the Home OS name in the header and on the About page — a glass pill with the letters optically centred.
- **The dock stays on top of Running, Discover and Settings,** with the open tab lit as glass. Tapping another tab switches straight to it; leaving Settings with unsaved changes still asks first.
- **Glass selection everywhere:** the selected option of segmented controls (theme, open mode, history range, Discover tabs) is a lit glass pill instead of a solid colour fill; glass surfaces and the dock are a little clearer and brighter.
- **More glass:** the system widget, search field, folders and app-logo tiles are frosted glass with a sheen, rim light and edge shading.
- **Blurrier glass, like iOS Control Center:** the default glass blur goes from 22 to 40 px (the slider now goes to 64; a blur you chose yourself is kept), pills and tiles blur 32 px, and glass edges catch light along the top-left and bottom-right rims.
- **Light mode glass** no longer looks flat white: surfaces are more see-through with a defined edge and depth, and selected pills are tinted with the accent colour.
- **Phone weather layout:** the date sits on its own line; beside the clock a right-aligned column shows the temperature, city, condition with high/low, and humidity with feels-like.
- **Discover sheet:** a title row plus a compact *Containers / Manual* switch with a count badge. Labels no longer wrap, and the sheet keeps the same height so nothing jumps when switching tabs.

---

## 0.6.1
_Released: 2026-12-01_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.6.0` ➡️ **`v0.6.1`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.6.1` (`sha256:ceba50fc0c217f99d9159685be6f9d1d309285b38113ebc3dc12b5da3baf56fd`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **New app icons — 3 styles × 4 colours:** *Grid* (a roof over four app tiles), *Glow* (a glowing house) and *Server* (a roof over server racks), each in Aurora, Obsidian, Sunset and Frost. Settings → Appearance shows one compact picker (preview, colour swatches, style switch) instead of a grid of tiles; the iPhone home-screen icon follows the choice.
- **Rounded really is round:** segmented controls, inputs, chips, buttons, sheets and tiles follow the corner style through new radius tokens; in *Rounded* controls are pill-shaped like the search field and dock, cards use 32 px.
- **Clock block on phones:** date ↔ high/low on the first row and time ↔ temperature on the second, aligned for every date format; seconds and AM/PM stacked next to the minutes; Analog shows date and weather on separate lines; Compact is one centred row on wide screens.
- **Fixed:** Settings sub-pages (e.g. *About*) opened scrolled to the bottom.
- **Fixed:** The big clock digits and the date line are now optically aligned (the digits' side bearing is measured and compensated).
- **Fixed:** `docker-compose.yml`: sample values keep their hints in YAML comments, so the text is no longer read as part of `HOMEOS_LAN_IP` / `HOMEOS_CF_ACCESS_TEAM_DOMAIN`.
- **Fixed:** No weather on the home-screen app opened over plain HTTP: browsers only allow GPS over HTTPS, so Home OS now falls back to the city of the device's time zone (then cached). A city chosen in Settings still wins.

---

## 0.6.0
_Released: 2026-12-01_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.5.2` ➡️ **`v0.6.0`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.6.0` (`sha256:7d20b7cce74dccbf0115120827b6cce7d88943feeb8d97d7edd1514d83229a98`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **PIN bypass with a forged header (fixed):** Home OS trusted the `Cf-Access-Authenticated-User-Email` header, so anyone who could reach it directly (e.g. on the LAN) could skip the PIN by sending that header. Cloudflare Access sign-in now requires a valid **signed** Access JWT (`Cf-Access-Jwt-Assertion` header or `CF_Authorization` cookie): RS256 signature checked against the team's published keys, issuer, expiry and optional audience. Configure it with `HOMEOS_CF_ACCESS_TEAM_DOMAIN` (and optionally `HOMEOS_CF_ACCESS_AUD`); without it, Access sign-in is off and the PIN always applies.
- **Real app icons:** logos from the dashboard-icons library (picked automatically for known containers, downloaded once and cached in `/data/icons`), the app's own favicon, or an uploaded image (PNG/JPEG/WebP/GIF/ICO, no SVG). New icon picker in the Edit app sheet.
- **App health checks:** every app's address is probed each minute (two failures in a row before an app counts as down). Amber badge for apps that stop responding, latency on wide tiles and in the edit sheet.
- **Bark notifications** when a pinned container stops or starts again, an app stops responding or recovers, the disk passes a threshold or the CPU gets hot (re-armed once it is 5 below). Settings → Notifications, with *Send test*.
- **24-hour history** of CPU, RAM, SSD and temperature (one sample per minute, kept in memory): small multiples with crosshair, 1 h / 6 h / 24 h. Tap the server health card.
- **Wake-on-LAN** devices in Settings.
- **Server settings in the UI:** LAN IP (overrides `HOMEOS_LAN_IP`, applied without recreating the container) and AppManager Pro address (*AppManager* link in the edit sheet).
- **Weather settings:** choose a city (Open-Meteo geocoding), °C/°F, show/hide. Without a city or location permission no weather is shown (no more fallback to a fixed city).
- **Home screen options:** icon size, app names, show/hide clock / health / search, motion effects, default open mode for new apps, and **folders** for apps that share a group.
- **Photo wallpaper** upload with dimming; its top edge still blends into the status bar.
- **Navigation bar settings:** the classic dock (*Always shown*, default) or a *Collapsed* floating button that fans out upwards; left, centre or right. Follows the UI corner style; clears the Dynamic Island and home indicator, and moves into the side gutter on wide screens.
- **Added:** `ROADMAP.md` (next: widget editing and more widgets).
- **Status bar blends into the page (like AppManager Pro):** every wallpaper now has a flat base colour. The top of the wallpaper is exactly that colour (glows start lower), and the iOS status bar (`theme-color`), Settings, the app viewer and the PWA splash use it too, so the opaque status bar no longer shows a seam. Wallpaper glows were reshaped to match.
- **Landscape layout:** safe areas for the Dynamic Island on the left/right, weather placed right next to the clock with a divider, compact health card, smaller clock and dock on short screens.
- **Fixed:** Saving an app from the edit sheet no longer resets its position after it was dragged.
- **Fixed:** Keyboard focus outline no longer draws inside text fields.

---

## 0.5.2
_Released: 2026-12-01_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.5.1` ➡️ **`v0.5.2`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.5.2` (`sha256:6e2cff0336c6e3877f1bdd9cb1890faa7553604bd66137f435a5f27534308855`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Blurred top bar in the iPhone PWA:** Home OS used a translucent status bar, so iOS blurred titles under the Dynamic Island. It now uses an opaque status bar like AppManager Pro (`black`, or `default` for the light theme). Remove and re-add the home-screen app once for iOS to pick it up.
- **Apps opened an old IP address:** pinned apps kept the URL from the moment they were pinned. Container-linked apps now follow the current `HOMEOS_LAN_IP` (same port, IP-based URLs only; custom hostnames, ports and paths are kept), and are re-linked when their container is recreated with a new ID.
- **Viewer stuck on "Opening…":** the proxy now gives up on unreachable addresses after a few seconds and shows the error page.
- **Edit mode redesigned:** drag icons to reorder (no more arrow rows under each icon), tap an icon to edit it, × badge on the icon to remove it.
- **Edit app sheet:** change an app's name, LAN / Cloudflare address, group, open mode, tile size and icon, or remove it from Home.
- **Settings:** large left-aligned title with subtitle; sub-pages use round back / close buttons.
- **About page** (like AppManager Pro): version and available update, image name, PWA / status-bar / safe-area diagnostics and build, the LAN IP the server uses with a warning when it differs from the address you opened, and links to source, releases, GHCR and issues.
- **Clock & weather motion:** the clock colon pulses with the seconds; the weather icon moves subtly by condition (sun turns, clouds drift, rain and snow bob, lightning flashes). Both stop when *Reduce Motion* is on.
- **Changed:** `/api/health` reports `lanIp` and whether `HOMEOS_LAN_IP` is set.

---

## 0.5.1
_Released: 2026-12-01_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.5.0` ➡️ **`v0.5.1`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.5.1` (`sha256:3ce3491fe61d7a730ced85b39c6f00b04fbac911e6b1cac7547400347bd05890`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Weather next to the clock:** the weather moved from the date line to a larger block on the right of the clock, with the condition and today's high/low. It shrinks automatically when seconds or AM/PM are shown and on narrow screens (Analog and Compact clocks keep the inline weather).
- **Full-screen wallpaper & Dynamic Island:** the wallpaper is now a fixed full-screen layer that also fills the status bar, Dynamic Island and Safari toolbar areas. Top bars sit just below the status bar / Dynamic Island with the same spacing as AppManager Pro, and the home top bar turns into glass only once you scroll. The light theme uses a dark status bar on the next launch from the home screen.
- **Full Docker Compose with CasaOS support:** `docker-compose.yml` now carries `x-casaos` metadata (icon, screenshots, English/Vietnamese title, tagline, description, env/port/volume hints) and installs as a custom app in CasaOS. The web UI is published on host port **8084** (container port 8085) and data lives in `/DATA/AppData/home-os/data`.
- **PNG app icons:** 192/512 px PWA icons, an iOS `apple-touch-icon` (iOS ignores SVG icons) that follows the Home OS icon chosen in Settings, and `assets/icon.png` for CasaOS.
- **`homeos.hidden` label** to keep a container out of *Discover*; Home OS now hides its own container automatically.
- **Added:** Detailed README with badges, screenshots, CasaOS guide, labels, API reference and troubleshooting (plus a Vietnamese quick start).
- **Liquid glass blur missing outside Safari:** the CSS build dropped the standard `backdrop-filter`, so glass surfaces were not blurred in Chrome, Edge and Android.
- **Fixed:** `docker-compose.yml` set `HOMEOS_PORT=8088` while publishing `8085:8085`, so the UI was unreachable; the image healthcheck now follows `HOMEOS_PORT`.

---

## 0.5.0
_Released: 2026-12-01_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.4.2` ➡️ **`v0.5.0`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.3.1` • `Vite 6.4.6` • `Tailwind CSS 4.3.5` • `lucide-react 1.84.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.5.0` (`sha256:c9a676f5b0f751c9a9e830787529d219745dbfac55bd1a9002248e1e7caedcb8`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Save button with live preview:** Settings changes are now a draft. The screen previews them immediately (language, theme, accent, clock, grid), marks changed sections, and shows a save bar with the number of changes, a before → after list, **Undo** and **Save**. Closing with unsaved changes asks to save, discard or keep editing; failed saves are reported instead of silently ignored.
- **Language:** Replaced the instant toggle row with a proper language page (radio list) whose change is previewed and saved like any other setting.
- **Update:** Theme is now a Dark / Light / AMOLED segmented control; routing, about and backup texts are localized.
- **Embedded apps opened as a blank screen (e.g. AppManager Pro):** When an app navigated with an absolute path (`location.href = '/login'`), the iframe left `/proxy/{id}/` and its assets were answered by Home OS. Such navigations are now redirected back under the app's prefix, and the Home OS service worker no longer answers iframe navigations with its own cached shell.
- **Proxy hardening:** Runtime shim is served as a same-origin script (works with strict CSPs) and also covers `Request` objects, `EventSource`, `sendBeacon`, `window.open`, `history`, links and forms; embedded apps can no longer register a service worker over Home OS. `Origin`/`Referer`, absolute upstream URLs, `Location` and `Set-Cookie` are rewritten, and the Home OS session cookie is no longer forwarded to apps.
- **Fixed:** Apps enabled via `homeos.enable=true` labels can now be opened through the proxy.
- **Redesigned home screen:** Large clock directly on the wallpaper, compact server-health gauges coloured by state, iOS-style icon grid with full app names, stopped/open indicators, long-press to edit, and a lighter dock without duplicated buttons.
- **App viewer:** Slimmer toolbar with host name, loading state, and smooth open animation. Running-apps sheet gains "Close all".
- **Changed:** Self-hosted Be Vietnam Pro + Bricolage Grotesque fonts; sentence-case settings labels; 16px inputs so iOS no longer zooms in.
- **Changed:** Existing layouts are migrated to the icon grid (4 columns on phone, 6 on desktop).

---

## 0.4.2
_Released: 2026-11-30_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.4.1` ➡️ **`v0.4.2`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.0.0` • `Vite 6.0.0` • `Tailwind CSS 4.0.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.4.2` (`sha256:72eeab03a15c6129002bc116c5883f84bccface4363504cd35b4eeddcfffae9f`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **In-App SPA Proxy Reliability:** Injected a lightweight runtime shim for `fetch`, `XHR`, and `WebSocket` inside proxied HTML to route root-relative API calls through `/proxy/{id}/` without colliding with Home OS routes, stripped `Referrer-Policy`, and added a readable dark-mode error page when an upstream container is unreachable.
- **System Bento Alignment:** Standardized all 4 telemetry columns (`CPU`, `RAM`, `SSD`, `TEMP/APPS`) to a uniform 4-row layout so progress bars and metrics align cleanly.
- **Clock & Weather Bento Layout:** Redesigned the Clock widget with a clean top bar (Date + Weather pill) over the main clock display.
- **Distinct Rounded / Soft / Crisp Geometry:** Fixed identical preview pills in Settings and wired dedicated `--radius-nav` and `--radius-pill` variables so the Bottom Navigation Bar renders as a true pill in `Rounded` mode, moderately curved in `Soft`, and sharp in `Crisp`.

---

## 0.4.1
_Released: 2026-11-30_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.4.0` ➡️ **`v0.4.1`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.0.0` • `Vite 6.0.0` • `Tailwind CSS 4.0.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.4.1` (`sha256:3aa7d70d5d49455e89d4ba1bf2d08dcb76be4cccf436bd8a25e19347096a1f6e`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **Live Server Telemetry (`/api/system` & `SystemBento`):** Added a zero-dependency Linux metrics collector reading real-time CPU, RAM, Disk, and thermal sensor stats, rendered in a live Bento widget on the dashboard.
- **Live Weather in Clock Widget:** Integrated keyless Open-Meteo weather readings directly into the Clock Bento card alongside time and date.
- **Blank Screen on Embedded SPA Apps:** Upgraded the Go reverse proxy with HTML root-path rewriting and Referer-aware asset/API forwarding so single-page apps (such as AppManager Pro) load scripts, styles, and backend API calls cleanly inside `/proxy/{id}/`.
- **Liquid Glass & Mobile Ergonomics:** Restored multi-layer Liquid Glass rendering (`saturate(180%)` + specular top highlights), fixed the unstyled Clock card border, enlarged top-bar controls to `40x40px`, and upgraded the bottom Navigation Bar to a full-width mobile-friendly dock with visible labels.

---

## 0.4.0
_Released: 2026-11-30_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.3.0` ➡️ **`v0.4.0`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.0.0` • `Vite 6.0.0` • `Tailwind CSS 4.0.0`

### 🔐 Package Integrity (GHCR Multi-Arch)
- **Image Tag:** `ghcr.io/boystyle2010/home-os:0.4.0` (`sha256:024aa5f1afc432dc3d6c59c53445a2aac1d8fb29b44316c53a2f4702e889de6e`)
- **Latest Tag:** `ghcr.io/boystyle2010/home-os:latest`

### 🚀 What's Changed
- **PIN Lock & Session Authentication:** Implemented zero-dependency PIN authentication using salted SHA-256 hashing and persistent HMAC-signed `HttpOnly` session cookies, protecting all management APIs and `/proxy/` routes, paired with a Liquid Glass iOS-style numeric Lock Screen.
- **Cloudflare Access SSO Detection:** Added automatic recognition of `Cf-Access-Authenticated-User-Email` headers to seamlessly authenticate trusted Cloudflare Access sessions while displaying SSO status in Settings.
- **Configuration Backup & Restore:** Added `GET /api/backup/export` and `POST /api/backup/import` endpoints with transactional SQLite restore and one-tap JSON Export/Import controls inside Settings.
- **PWA Service Worker Optimization:** Configured Workbox `navigateFallbackDenylist` for `/api/` and `/proxy/` paths to prevent PWA caching from intercepting live backend calls or embedded container UIs, and precached all 4 Home OS icon variants.

---

## 0.3.0
_Released: 2026-11-30_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.2.0` ➡️ **`v0.3.0`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.0.0` • `Vite 6.0.0` • `Tailwind CSS 4.0.0`

### 🚀 What's Changed
- **Liquid Glass UI & Customization Engine:** Built the complete responsive Mobile PWA and Desktop dashboard powered by live CSS variables, supporting Dark, Light, and AMOLED themes, customizable accent colors (presets + hex picker), adjustable blur/opacity sliders, 4 wallpapers, and 3 UI corner styles (`Rounded`, `Soft`, `Crisp`).
- **4 Icon Styles Including Native iOS:** Added `iOS Native` (Apple-style squircle with gradient depth and specular highlight), `Tinted`, `Solid`, and `Mono` icon styles, plus 4 independent Home OS app icon variants (`Aurora`, `Obsidian`, `Sunset`, `Frost`).
- **Clock & Date Engine:** Implemented 5 switchable clock widgets (`Minimal iOS`, `Bold Glass`, `Analog Glass`, `Flip Clock`, `Compact Header`) with `12h/24h` toggle, seconds display, and customizable date formats.
- **Layout & Edit Mode:** Added interactive layout editing to reorder apps, switch tile sizes (`1x1` / `2x1`), remove apps, and independently configure Mobile and Desktop grid columns, persisted via `PUT /api/apps/reorder`.
- **iOS-Style Grouped Settings & Live Preview:** Created a multi-page Settings interface featuring live preview cards for Appearance and Clock customization, synced directly to SQLite via `GET/PUT /api/settings`.
- **In-App Proxy Multitasking:** Enabled opening containerized web apps inside Home OS with background state preservation, a running apps switcher, quick reload, and smart LAN/Cloudflare external pop-out.
- **Bilingual Support:** Added full real-time English and Vietnamese (`EN` / `VI`) localization across the dashboard, settings, and discovery workflows.
- **Changed:** Updated default service port from `8088` to `8085` across Go config, Vite dev proxy, Dockerfile healthcheck, and `docker-compose.yml`.

---

## 0.2.0
_Released: 2026-11-30_

### 📦 Component & Version Matrix
- **Docker Image Release:** Bumped from `v0.1.0` ➡️ **`v0.2.0`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.0.0` • `Vite 6.0.0` • `Tailwind CSS 4.0.0`

### 🚀 What's Changed
- **Zero-Dependency Docker Engine Client:** Implemented a native Unix socket client (`/var/run/docker.sock`) using Go's standard library for container auto-discovery, live status tracking, smart icon/group guessing, and automatic `homeos.*` Docker label parsing.
- **Smart Network Routing Engine (`/api/network`):** Added automatic LAN vs. Cloudflare Tunnel detection by comparing `CF-Connecting-IP` against a cached server public WAN IP alongside private IP / `.local` hostname checks.
- **In-App Ingress Reverse Proxy (`/proxy/{id}/`):** Built a WebSocket-capable reverse proxy that strips `X-Frame-Options` and `CSP frame-ancestors` headers to embed container UIs seamlessly inside Home OS without mixed-content or framing errors.
- **App Management REST API:** Added SQLite-backed CRUD endpoints (`GET/POST /api/apps`, `PUT/DELETE /api/apps/{id}`) and `/api/docker/discovered` for pinning and organizing discovered containers.
- **Configuration Updates:** Added `HOMEOS_DOCKER_SOCKET` and `HOMEOS_LAN_IP` environment variables for automatic local URL generation.

---

## 0.1.0
_Released: 2026-11-30_

### 📦 Component & Version Matrix
- **Docker Image Release:** Initial release **`v0.1.0`**
- **Supported Architectures:** `linux/amd64` & `linux/arm64` *(Multi-Arch GHCR Manifest)*
- **Go Toolchain:** `go 1.24` *(static binary, build image `golang:alpine`)*
- **Node UI Build:** `node:alpine`
- **Alpine Runtime:** `alpine:latest`
- **Go Modules:** `modernc.org/sqlite v1.34.5`
- **Frontend:** `React 19.0.0` • `Vite 6.0.0` • `Tailwind CSS 4.0.0`

### 🚀 What's Changed
- **Independent Brand Identity:** Created a dedicated custom SVG icon (`homeos-aurora.svg`) featuring a Spatial Home Portal Squircle design.
- **Go Backend Core:** Built the foundational HTTP server in Go with embedded static SPA serving (`embed.FS`), environment-based configuration, and a `/api/health` endpoint.
- **Pure Go SQLite Storage:** Integrated `modernc.org/sqlite` (zero-CGO) with WAL mode enabled and initial `settings` and `apps` schemas for seamless `linux/amd64` and `linux/arm64` cross-compilation.
- **Frontend PWA Foundation:** Initialized the UI stack using React 19, Vite 6, Tailwind CSS v4 (`@theme`), and `vite-plugin-pwa` with iOS/Android safe-area (`viewport-fit=cover`) support.
- **Evergreen Multi-Stage Docker Setup:** Added a multi-stage `Dockerfile` tracking the latest `node:alpine`, `golang:alpine`, and `alpine:latest` base images alongside a production-ready `docker-compose.yml`.
- **GitHub Actions & API Automation:**
  - `ci.yml`: Automated frontend build, Go tests, and Docker build verification on push and pull requests.
  - `release.yml`: Multi-arch (`amd64`/`arm64`) image publishing to GHCR and automated GitHub Release creation triggered manually (`workflow_dispatch`) or via the GitHub REST API (`repository_dispatch`).
  - `update-base.yml`: Scheduled daily upstream base image digest checks with automated rebuilds when security patches or base updates are detected.
