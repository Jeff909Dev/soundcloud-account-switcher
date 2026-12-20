# Spike: confirm the SoundCloud facts (about 15 minutes, real soundcloud.com)

Everything the extension assumes about SoundCloud lives in `src/background/soundcloudApi.ts` (cookie names,
the identity endpoint, the sign-in path, the cookies left alone) and its fixture `tests/fixtures/me.json`.
Use two SoundCloud accounts of your own, in a Chrome profile you don't mind signing in and out of. Never paste
a cookie or token value anywhere: fill the Result column with names, statuses and yes/no only.

What was read from SoundCloud's public web bundle on 2026-12-20, before this spike: the access token is the
`oauth_token` cookie (set by JavaScript, `secure`, host-only, 365 days); every `api-v2` call carries the web
app's `client_id` and `Authorization: OAuth <token>`; the bundle also has code for an `oauth_refresh_token`
cookie and a `/api/refresh-token` proxy, which answered 404 that day (not in use yet); the pages load OneTrust
and DataDome.

| # | Check | How | Result |
|---|---|---|---|
| 1 | Cookie names | Signed in, DevTools → Application → Cookies → `https://soundcloud.com`, then `https://secure.soundcloud.com`. List every name; mark HttpOnly ones. Confirm `oauth_token` holds the session and whether `oauth_refresh_token` exists. | |
| 2 | Identity endpoint | Console on soundcloud.com: `const t = document.cookie.match(/oauth_token=([^;]+)/)[1]; (await fetch('https://api-v2.soundcloud.com/me', {headers: {Authorization: 'OAuth ' + t}})).status`. Note the status **without** `client_id`. Then copy a `client_id` from any `api-v2` request in the Network tab and repeat with `?client_id=…`: expect 200, and the body has `id`, `username`, `permalink`. If the first call is also 200, the `client_id` learning in `src/background/clientId.ts` is a safety net, not a must. | |
| 3 | Dead token | In an Incognito window (signed out): `(await fetch('https://api-v2.soundcloud.com/me?client_id=<id>', {headers: {Authorization: 'OAuth 2-000000-1-bogus'}})).status`. Expect 401 (`AuthError`). If it is 403, a dead login would look like DataDome: tell `whoAmI` apart. | |
| 4 | Extension end to end | `pnpm build`, Load unpacked `dist/`. Signed in as account 1 with a soundcloud.com tab open: popup → + Add account → Open SoundCloud sign-in → sign in as account 2 → "Saved @…". Both listed, 2 active. | |
| 5 | Switch | With two soundcloud.com tabs (two windows), click account 1: both reload signed in as 1 within 2 s. Press `2` in the popup: both are 2. | |
| 6 | Stale UI | After a switch, does any part of the page (avatar, likes, messages badge) still show the other account after the reload? If yes, note what (Application → Local Storage) holds it. | |
| 7 | Sign-in session | After step 4, open `https://secure.soundcloud.com`: it must not sign you in as account 1 by itself (its cookies were cleared with the rest). | |
| 8 | Bot check | Switch 10 times in a row: no DataDome challenge (captcha page) appears, and `datadome` keeps its value in DevTools. | |
| 9 | Worker asleep | Leave Chrome idle for 60 s (`chrome://serviceworker-internals` shows the worker stopped), then switch: it works. | |
| 10 | Restart | Quit Chrome, reopen it: the popup lists both accounts with ✓ on the active one, and a switch works. | |
| 11 | Remove | Manage → Remove an inactive account: you're still signed in as the active one, and the removed one, added again, still works. | |
| 12 | Signed out elsewhere | Sign account 2 out from SoundCloud's own menu while it's active, then switch to 1 and back to 2: the popup says "signed out — sign in again"; the browser stays on 1. Sign in again restores it. | |
