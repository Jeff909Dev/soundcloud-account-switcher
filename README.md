<p align="center"><img src="src/icons/icon-128.png" width="96" height="96" alt="Account Switcher for SoundCloud icon: a person on an orange cloud with a switch badge"></p>

<h1 align="center">Account Switcher for SoundCloud</h1>

<p align="center">A Chrome extension that keeps all your SoundCloud accounts signed in and switches between them in one click: your artist profile, your label, your personal account.<br><sub>Unofficial — not affiliated with SoundCloud.</sub></p>

<p align="center">
  <a href="https://github.com/Jeff909Dev/soundcloud-account-switcher/releases/latest"><img src="https://img.shields.io/github/v/release/Jeff909Dev/soundcloud-account-switcher" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/Chrome-120%2B-informational" alt="Chrome 120 or later">
</p>

<p align="center"><img src="docs/images/switch-accounts.png" width="800" alt="The extension popup listing three SoundCloud accounts, with a check next to the active one and keys 2 and 3 next to the others"></p>

## Features

- **Switch in one click.** Click an account in the popup, or press `1`–`9` while it's open. Every SoundCloud tab, in every window, reloads signed in as that account.
- **As many accounts as you like.** Add each one once. The extension never signs any of them out.
- **Open it from the keyboard.** `Alt+Shift+S` (`⌥⇧S` on Mac) opens the popup.
- **Manage.** Rename, reorder, colour or remove accounts. Light, dark or system theme.
- **Private.** Sessions stay in your Chrome profile. The extension only talks to SoundCloud. No server, no analytics.

## Install

### From a release

1. Download `soundcloud-account-switcher.zip` from the [latest release](https://github.com/Jeff909Dev/soundcloud-account-switcher/releases/latest) and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick the unzipped folder.
4. Click the puzzle icon in the toolbar and pin **Account Switcher for SoundCloud**.

Chrome doesn't update an unpacked extension by itself. To update, download the new zip and replace the folder, then click the reload arrow on the extension's card in `chrome://extensions`.

### Check a download

Every release has a `SHA256SUMS.txt` and a build attestation that proves the zip was built by this repository's release workflow:

```sh
shasum -a 256 -c SHA256SUMS.txt
gh attestation verify soundcloud-account-switcher.zip -R Jeff909Dev/soundcloud-account-switcher
```

## Use

1. Sign in to [soundcloud.com](https://soundcloud.com) as your first account.
2. Open the extension and click **+ Add account**, then **Open SoundCloud sign-in**. The account you're signed into is saved first. Then SoundCloud opens in a new tab, signed out.
3. Sign in as your next account. The popup shows **✓ Saved @your-profile**. Give it a label if you like, then click **Done**.
4. Repeat for every account.
5. To switch, click an account or press its number. The popup says **Reloaded N SoundCloud tabs**.

A row that says **signed out — sign in again** means SoundCloud ended that session (for example, you signed out of it somewhere else). Click the row and sign in again: the account is updated in place.

## How it works

SoundCloud's web app keeps your session in cookies on `soundcloud.com` and its subdomains. The access token is the `oauth_token` cookie, which the app sends to SoundCloud's API as `Authorization: OAuth <token>`.

- **Saving an account** copies those cookies into the extension's local storage, after asking SoundCloud's API (`api-v2.soundcloud.com/me`) who they belong to.
- **Switching** saves the current account's latest cookies, swaps in the saved ones, checks with SoundCloud that they belong to the account you picked, then reloads the SoundCloud tabs. If anything fails, the previous cookies are put back.
- **Adding an account** clears SoundCloud's cookies (after saving the current account) so the sign-in page opens signed out. It never calls SoundCloud's sign-out, so the saved sessions stay valid.
- DataDome's bot-check cookie and the OneTrust cookie-banner choice belong to the browser, not to an account, so they're never touched.
- The API, like SoundCloud's own web app, wants the app's `client_id` with every call. The extension reads it from the requests SoundCloud's own pages make (read-only `webRequest`), and never ships one.

Everything about SoundCloud's web surface lives in [`src/background/soundcloudApi.ts`](src/background/soundcloudApi.ts). [`docs/spike.md`](docs/spike.md) is the checklist to confirm it against the real site.

## Privacy

Saved sessions stay in your browser, in `chrome.storage.local` inside your Chrome profile, unencrypted like all extension storage. The extension only talks to SoundCloud, with requests SoundCloud's own pages make. Read the full [privacy policy](https://jeff909dev.github.io/soundcloud-account-switcher/privacy.html) (source: [`site/privacy.html`](site/privacy.html)).

## Uninstall

Open `chrome://extensions` and click **Remove** on the extension's card. Chrome deletes its storage, saved sessions included. You stay signed in to SoundCloud as the account you were using.

## Troubleshooting

- **"SoundCloud didn't answer yet: open soundcloud.com in a tab, then try again."** The extension hasn't seen SoundCloud's web app make a request since it was installed, so it doesn't know the app's `client_id` yet. Open or reload a soundcloud.com tab, then try again.
- **An account says "signed out — sign in again".** SoundCloud no longer accepts its saved session. Click it and sign in again.
- **A switch shows an error and nothing changed.** The extension put the previous account back. The message says why, often a network problem or SoundCloud's bot check. Reload a SoundCloud tab and try again.

## Build from source

You need Node 22.12 or later and pnpm 12.

```sh
pnpm install
pnpm exec playwright install chromium   # once, before the first pnpm test:e2e
pnpm test          # unit tests
pnpm test:e2e      # the real extension in Chromium, against a local fake SoundCloud
pnpm build         # dist/ — Load unpacked from there
pnpm zip           # soundcloud-account-switcher.zip
CAPTURE_STORE=1 pnpm test:e2e   # re-renders the Chrome Web Store images in store/
```

See [CONTRIBUTING.md](CONTRIBUTING.md). `store/` holds the Chrome Web Store listing and the steps to submit it.

## Limitations

- Chrome and other Chromium browsers only.
- Switching reloads the SoundCloud tabs, so playback stops.
- It works with soundcloud.com in the browser, not with SoundCloud's apps.
- Accounts live in one Chrome profile on one computer. Nothing syncs.

## License

[MIT](LICENSE). SoundCloud is a trademark of its owner, named here only to say which service this extension works with. This project is not affiliated with, endorsed by or supported by SoundCloud.
