# Chrome Web Store listing — Account Switcher for SoundCloud

Everything to paste into the Chrome Web Store Developer Dashboard, field by field. `SUBMIT.md` says where each
field is. Plain-text fields are in code blocks so they can be copied as they are.

## Package

- File: `soundcloud-account-switcher.zip` from `pnpm zip` (the built `dist/`, `manifest.json` at its root), or the
  same file from the GitHub release. `scripts/verify-dist.sh` checks it.
- Version: 0.1.0 (`src/manifest.json`; `package.json` must match).

## Store listing tab

**Title** comes from the manifest `name` (31 characters):

```
Account Switcher for SoundCloud
```

**Summary** comes from the manifest `description` (125 of 132 characters):

```
Keep several SoundCloud accounts signed in and switch between them in one click. Unofficial — not affiliated with SoundCloud.
```

**Description:**

```
Account Switcher for SoundCloud keeps several SoundCloud accounts signed in and lets you switch between them in one click, in the same window: your artist profile, your label, your personal account. Unofficial — not affiliated with SoundCloud.

WHAT IT DOES
• Switch in one click: click an account in the popup, or press 1–9 while it's open. Every open SoundCloud tab reloads signed in as that account.
• As many accounts as you like. Adding one never signs another out.
• Keyboard: Alt+Shift+S (⌥⇧S on Mac) opens the popup.
• Manage: rename, reorder, colour or remove accounts; system, light or dark theme.

HOW TO USE
1. Sign in to soundcloud.com, then pin the extension and open it.
2. Click "+ Add account", then "Open SoundCloud sign-in". The account you're signed into is saved first, then SoundCloud opens signed out so you can sign in to the next one.
3. Repeat for each account, then switch from the popup or with the number keys.
Removing an account only forgets it in the extension. It never signs you out of SoundCloud.

PRIVACY
• Your sessions stay in your browser, in the extension's local storage inside your Chrome profile (unencrypted at rest, like all extension storage).
• The extension only talks to SoundCloud, with the same request SoundCloud's own pages make to check who is signed in. No servers of ours, no analytics, no tracking, no ads. Your data is never sold or shared.
• Privacy policy: https://jeff909dev.github.io/soundcloud-account-switcher/privacy.html
• Open source (MIT): https://github.com/Jeff909Dev/soundcloud-account-switcher

Unofficial — not affiliated with, endorsed by or supported by SoundCloud. SoundCloud is a trademark of its owner, named here only to say which service this extension works with.
```

**Category:** Productivity. If the dashboard asks for a sub-category, pick **Tools**.

**Language:** English.

**Graphic assets:**

| Field | File |
|---|---|
| Store icon (128×128) | `store/icon-128.png` |
| Screenshots (1280×800), in this order | `store/screenshots/1-switch-accounts.png`, `2-add-accounts.png`, `3-manage-and-privacy.png` |
| Small promo tile (440×280) | `store/promo-440x280.png` |
| Marquee promo tile, promo video | leave empty |

The screenshots are the real extension popup from the e2e build, running against the local fake SoundCloud with
demo accounts ("Artist Project", "Label Records", "Personal"). To render them again: `CAPTURE_STORE=1 pnpm test:e2e`.
The promo tile's source is `store/promo-440x280.html`.

**Additional fields:**

| Field | Value |
|---|---|
| Official URL | None |
| Homepage URL | `https://jeff909dev.github.io/soundcloud-account-switcher/` |
| Support URL | `https://github.com/Jeff909Dev/soundcloud-account-switcher/issues` |
| Mature content | No |

## Privacy tab

**Single purpose description:**

```
Lets you keep several SoundCloud accounts signed in within one Chrome profile and switch between them. Everything the extension does serves that purpose: saving each account's SoundCloud login, restoring the one you pick, and checking with SoundCloud that a saved login belongs to the account you picked.
```

**Permission justifications** (one field per permission):

`cookies`

```
Switching accounts works by swapping SoundCloud cookies. The extension reads the SoundCloud cookies to save the account you're signed into, removes them so you can sign in to another account, and restores the saved cookies of the account you pick. It only touches cookies of soundcloud.com and its subdomains (its only host permission is https://*.soundcloud.com/*), and leaves the browser's bot-check (DataDome) and cookie-consent (OneTrust) cookies alone. Saved cookies stay in the extension's local storage and only ever go back to SoundCloud, through the browser itself.
```

`storage`

```
Keeps the user's saved accounts (SoundCloud cookies, user id, display name, profile permalink, label and colour), SoundCloud's public web client_id and the theme preference in chrome.storage.local, and the state of an account being added in chrome.storage.session (so Cancel can restore the previous login). Nothing is synced or sent off the device.
```

`webRequest`

```
Read-only. The extension listens to webRequest.onBeforeRequest for https://*.soundcloud.com/* (only requests SoundCloud pages send to its API, api-v2.soundcloud.com) to read the public client_id parameter in their URL. SoundCloud's API wants that identifier of SoundCloud's own web app with every call, and reading it from SoundCloud's own requests means the extension never ships or guesses one. It doesn't block or change requests, doesn't read their bodies or headers and doesn't record them.
```

Host permission `https://*.soundcloud.com/*`

```
The extension only works with SoundCloud and asks for no other site. It needs soundcloud.com and its subdomains to read, save and restore SoundCloud cookies (a login spans soundcloud.com and secure.soundcloud.com); to ask SoundCloud's API (api-v2.soundcloud.com/me) who a saved login belongs to; to read the client_id in SoundCloud's own API requests; and to find and reload the open SoundCloud tabs after a switch. It injects no scripts into SoundCloud pages.
```

**Remote code:** select **No, I am not using remote code**. Justification, if a field asks for one:

```
All code ships in the package (background.js and popup.js, bundled with esbuild). The extension loads no external scripts, uses no eval or new Function, and fetches no remote configuration; its only network request is a JSON call to SoundCloud's own API (https://api-v2.soundcloud.com/me).
```

**Data usage** — what to tick under "What user data do you plan to collect from users now or in the future?".
Nothing ever leaves the browser except the identity check to SoundCloud, but the extension does handle this data
on the user's device, so it is declared. Declaring more never causes a rejection; declaring less can.

| Category | Tick | What exactly |
|---|---|---|
| Personally identifiable information | **Yes** | The display name, profile permalink and user id of each saved SoundCloud account, as SoundCloud reports them; stored locally to label the accounts. |
| Health information | No | |
| Financial and payment information | No | |
| Authentication information | **Yes** | The SoundCloud session cookies of each saved account, stored locally to switch accounts. |
| Personal communications | No | Messages and comments are never read. |
| Location | No | |
| Web history | No | Tab URLs aren't read or stored; tabs are only matched against soundcloud.com to reload them. |
| User activity | **Yes** | Network monitoring limited to the URL of SoundCloud's own API requests (`webRequest`, read-only), from which only the public `client_id` is kept. No keystroke logging. |
| Website content | No | Page content is never read; the extension runs no code on SoundCloud pages. |

Then tick all three certifications:

- I do not sell or transfer user data to third parties, outside of the approved use cases.
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

**Privacy policy URL:**

```
https://jeff909dev.github.io/soundcloud-account-switcher/privacy.html
```

## Distribution tab

- Payments: free.
- Visibility: **Public** (or **Unlisted** to share it by link only; it can be made public later).
- Regions: all regions.

## Test instructions tab (notes for the reviewer)

```
The extension works with any SoundCloud account, including free ones. Two accounts show everything.
1. Sign in at https://soundcloud.com with account A, then pin the extension and open it (Alt+Shift+S).
2. Click "+ Add account", then "Open SoundCloud sign-in". Account A is saved and SoundCloud opens signed out in a new tab. Sign in with account B: the popup shows "Saved @…" and lists A and B.
3. Click A in the popup (or press 1 while it's open): every SoundCloud tab reloads signed in as A.
4. Manage → Remove forgets an account in the extension only; it never signs it out of SoundCloud.
No servers of our own are involved: the extension only talks to SoundCloud. Source: https://github.com/Jeff909Dev/soundcloud-account-switcher
```

Only add login details if you want the reviewer to use accounts you provide: use throwaway accounts, never your
own.
