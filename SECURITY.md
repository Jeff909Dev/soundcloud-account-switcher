# Security

## What Account Switcher for SoundCloud can access

- **Your SoundCloud sessions.** With the `cookies` permission it reads, removes and restores the cookies of `soundcloud.com` and its subdomains, and nothing else: its only host permission is `https://*.soundcloud.com/*`. DataDome's bot-check cookie and the OneTrust cookie choice are never read or changed. Code: [`src/background/cookieJar.ts`](src/background/cookieJar.ts).
- **Where it keeps them.** The saved cookies of each account, with its SoundCloud user id, display name and profile permalink, are stored in `chrome.storage.local`, inside your Chrome profile, unencrypted like all extension storage. The state of an account being added sits in `chrome.storage.session` until it finishes. Code: [`src/background/accounts.ts`](src/background/accounts.ts), [`src/background/addAccount.ts`](src/background/addAccount.ts).
- **What it sends.** One kind of request: `GET https://api-v2.soundcloud.com/me`, with the account's own access token in an `Authorization: OAuth` header and SoundCloud's web `client_id`, to check who a session belongs to. It sends no cookies with it. Nothing goes anywhere else: no server of ours, no analytics. Code: [`src/background/soundcloudApi.ts`](src/background/soundcloudApi.ts).
- **What it watches.** With `webRequest` it reads the URL of the API requests SoundCloud's own pages make to `api-v2.soundcloud.com`, only to pick up the `client_id` in them. It doesn't block, change or record those requests, and doesn't read their bodies or headers. Code: [`src/background/index.ts`](src/background/index.ts), [`src/background/clientId.ts`](src/background/clientId.ts).
- **What it never does.** It never signs an account out and never calls a SoundCloud sign-out endpoint. It runs no code on SoundCloud pages (no content scripts) and loads no remote code.

Anyone who can read your Chrome profile folder can read the saved sessions, as they can read Chrome's own cookies. Removing the extension deletes them.

## Supported versions

Only the latest release gets fixes.

## Report a vulnerability

Do not open a public issue for a security problem. Use **Report a vulnerability** on the [Security tab](https://github.com/Jeff909Dev/soundcloud-account-switcher/security) of this repository. The report stays private until a fix is out.
