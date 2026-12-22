# DeWEB Desktop (Web)

A chain-native desktop for DeWEB sites, web apps, wallets and local-first profiles — built for the **TapeOut** on-chain ecosystem.

![Desktop](docs/screenshots/desktop.webp)

## Highlights

- **App Center** — discover DeWEB sites, search/filter, featured slots and one-click add to desktop.
- **TapeOut built in** — the TapeOut official protocol (`https://tapeout.net/`) and the TapeOut app directory (`https://tapeout.link/`) are included as built-in Web apps.
- **Real desktop** — draggable icons, marquee multi-select, folders, one-click tidy and auto-tiling windows.
- **Open Web** — add any HTTP(S) site to the desktop.
- **Wallet** — OKX Connect / injected wallet providers; wallet approval and signing stay outside embedded sites. The Android and Windows shells provide a native wallet window.
- **Local-first** — sites, folders, layout and wallpaper are stored locally; no account is required for local use.
- **Optional cloud sync** — wallet-signature login, encrypted profile and wallpaper backup via `api.dewebdesk.link` and TapeRelay direct storage. It is supported on `https://app.dewebdesk.link` (HttpOnly same-site cookie).
- **Desktop taskbar** — open windows appear in the bottom bar; right-click to close or pin.

![Mobile](docs/screenshots/mobile.webp)

## Architecture

```text
web/
  index.html                 canonical Web Desk source
  cloud-membership.js        optional encrypted cloud-sync client
  tape-direct-src.js         TapeRelay direct-storage client source
  tape-direct.bundle.js      built TapeRelay browser bundle
  _headers                   recommended static-host security headers
scripts/build-onchain.mjs    deterministic single-file build
web/test/                    regression tests
docs/screenshots/            README screenshots (placeholders)
```

The site index is maintained separately:
`https://github.com/yy54816464/deweb-index`

## Download and related repositories

- Android shell: [deweb-desktop-android](https://github.com/yy54816464/deweb-desktop-android)
- Windows shell: [deweb-desktop-pc](https://github.com/yy54816464/deweb-desktop-pc)
- Releases/download page: `https://download.dewebdesk.link/`

The Electron desktop shell described in older revisions was retired in 2026-12. The Windows client is `deweb-desktop-pc` (WPF + WebView2); Android ships as the Android shell.

## Quick start

Requires Node.js 22.12+.

```bash
node scripts/build-onchain.mjs --out out.html
node web/test/data.test.mjs
node --test web/test/audit-regressions.test.mjs
```

The deterministic single-file build inlines `tape-direct.bundle.js` and `cloud-membership.js` into `index.html`. Build output is intentionally not committed.

## Local-only mode

No account is required. The app stores:

```text
localStorage  profiles, installed apps, aliases, folders, desktop positions
IndexedDB     wallpaper blobs
```

## Optional cloud sync

Cloud sync is optional and only available on the official host `https://app.dewebdesk.link`.
Sign-in uses a wallet signature challenge. Profile and wallpaper data are encrypted in the browser with a
cloud-sync password; the password and profile key are not sent to the server. TapeRelay stores the encrypted
files and the Worker stores signed pointers. Gateway hosts such as `tapekit.org` / `tapeout.site` cannot
carry the cross-site cookie, so open the official host to use cloud sync.

## Security

- The Web Desk runs as a normal HTTPS page: no Node access, no local file APIs.
- Embedded sites are not given wallet signing access by the Web Desk.
- Wallet private keys never enter the app.
- Cloud profile data is end-to-end encrypted with a password-derived key.
- Signing out stops sync; local data stays on the device.

See [SECURITY.md](SECURITY.md).

## Desktop taskbar

![Taskbar](docs/screenshots/taskbar.webp)

Right-click an open app: **Close** / **Pin to taskbar / Unpin**. Pinned apps survive restarts.

## Current limits

- Some remote sites block iframe embedding; use "open in browser" for those.
- Cloud sync is local-first and merges by stable site name; it is not a collaborative multi-device editor.
- The site index is incremental and currently BSC-focused; X Layer runs on a separate bounded workflow.
- Version in this source snapshot: Web build `4EBD7464` (2026-12-13).

## License

MIT. See [LICENSE](LICENSE). Bundled third-party components retain their upstream licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).
