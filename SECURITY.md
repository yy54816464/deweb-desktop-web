# Security

## Reporting

Please report vulnerabilities privately to the maintainer instead of opening a public issue with exploit details.

## Secrets

Never commit:

- Android/PC signing keystores or `keystore.properties`
- update/asset signing private keys (`*.pem`, `*.key`)
- Cloudflare API tokens, Worker secrets, `.env` / `.dev.vars`
- wallet private keys or seed phrases
- user session tokens or exported browser profiles

## Electron (retired)

The Electron desktop shell was removed in 2026-12; the Windows client is now `deweb-desktop-pc` (WPF + WebView2), and the mobile client is `deweb-desktop-android`.

## Cloud sync

Cloud sync stores encrypted desktop configuration and wallpaper files through TapeRelay; the Worker stores signed pointers. It does not store private keys or plaintext profile data. The profile key is derived from the user's cloud password in the browser. Signing out stops cloud sync; local data stays on the device.

## Scope

Out of scope: third-party sites opened from the desktop, wallet applications, RPC providers and user devices.
