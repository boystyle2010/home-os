# Changelog

All notable changes to **Home OS** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.0] - 2026-11-30

### Added
- **Zero-Dependency Docker Engine Client:** Implemented a native Unix socket client (`/var/run/docker.sock`) using Go's standard library for container auto-discovery, live status tracking, smart icon/group guessing, and automatic `homeos.*` Docker label parsing.
- **Smart Network Routing Engine (`/api/network`):** Added automatic LAN vs. Cloudflare Tunnel detection by comparing `CF-Connecting-IP` against a cached server public WAN IP alongside private IP / `.local` hostname checks.
- **In-App Ingress Reverse Proxy (`/proxy/{id}/`):** Built a WebSocket-capable reverse proxy that strips `X-Frame-Options` and `CSP frame-ancestors` headers to embed container UIs seamlessly inside Home OS without mixed-content or framing errors.
- **App Management REST API:** Added SQLite-backed CRUD endpoints (`GET/POST /api/apps`, `PUT/DELETE /api/apps/{id}`) and `/api/docker/discovered` for pinning and organizing discovered containers.
- **Configuration Updates:** Added `HOMEOS_DOCKER_SOCKET` and `HOMEOS_LAN_IP` environment variables for automatic local URL generation.

## [0.1.0] - 2026-11-30

### Added
- **Independent Brand Identity:** Created a dedicated custom SVG icon (`homeos-aurora.svg`) featuring a Spatial Home Portal Squircle design.
- **Go Backend Core:** Built the foundational HTTP server in Go with embedded static SPA serving (`embed.FS`), environment-based configuration, and a `/api/health` endpoint.
- **Pure Go SQLite Storage:** Integrated `modernc.org/sqlite` (zero-CGO) with WAL mode enabled and initial `settings` and `apps` schemas for seamless `linux/amd64` and `linux/arm64` cross-compilation.
- **Frontend PWA Foundation:** Initialized the UI stack using React 19, Vite 6, Tailwind CSS v4 (`@theme`), and `vite-plugin-pwa` with iOS/Android safe-area (`viewport-fit=cover`) support.
- **Evergreen Multi-Stage Docker Setup:** Added a multi-stage `Dockerfile` tracking the latest `node:alpine`, `golang:alpine`, and `alpine:latest` base images alongside a production-ready `docker-compose.yml`.
- **GitHub Actions & API Automation:**
  - `ci.yml`: Automated frontend build, Go tests, and Docker build verification on push and pull requests.
  - `release.yml`: Multi-arch (`amd64`/`arm64`) image publishing to GHCR and automated GitHub Release creation triggered manually (`workflow_dispatch`) or via the GitHub REST API (`repository_dispatch`).
  - `update-base.yml`: Scheduled daily upstream base image digest checks with automated rebuilds when security patches or base updates are detected.
