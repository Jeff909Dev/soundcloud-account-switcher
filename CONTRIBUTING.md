# Contributing

Bug reports and pull requests are welcome. For a large change, open an issue first so we can agree on the approach.

## Build from source

You need Node 22.12 or later and pnpm 12.

```sh
pnpm install
pnpm typecheck && pnpm test     # types and unit tests; touches nothing outside the repo
pnpm exec playwright install chromium
pnpm test:e2e                   # loads the extension in Chromium against a local fake SoundCloud (tests/e2e/fakeSoundcloud.ts)
pnpm build                      # dist/, to Load unpacked in chrome://extensions
```

## Testing against the real SoundCloud

The automated tests never touch soundcloud.com. Before a release, or after a change to how sessions are saved or checked, run [`docs/spike.md`](docs/spike.md) with two SoundCloud accounts of your own, in a Chrome profile you don't mind signing in and out of. Never paste cookie or token values in an issue or a pull request.

## Pull requests

- Keep one change per pull request.
- Say how you tested it.
- Run `pnpm typecheck && pnpm test` before you push. CI runs the same commands, then the e2e tests.
