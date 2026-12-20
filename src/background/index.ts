import { SC_API_PATTERN } from "../shared/env";
import type { Reply } from "../shared/messages";
import type { UiState } from "../shared/types";
import { AccountStore } from "./accounts";
import { AddAccountFlow } from "./addAccount";
import { ClientIdCache } from "./clientId";
import * as jar from "./cookieJar";
import { broadcastPush, buildUiState, createRouter, isRequest, type RouterDeps } from "./router";
import { whoAmI } from "./soundcloudApi";
import { Switcher, reloadSoundcloudTabs, type SwitchDeps } from "./switcher";

const store = new AccountStore(chrome.storage.local);
const clientIds = new ClientIdCache(chrome.storage.local);
const now = () => Date.now();
let lastSwitch: UiState["lastSwitch"] = null;
let lastError: string | null = null;

const switchDeps: SwitchDeps = {
  jar,
  store,
  api: { whoAmI: async () => whoAmI({ token: jar.sessionToken(await jar.snapshot(), now()), clientId: await clientIds.get() }) },
  tabs: { reloadSoundcloudTabs },
  now,
};

const pushState = () => void broadcast().catch(() => console.warn("Could not send the latest state"));

const switcher = new Switcher(switchDeps, (switchingTo, result) => {
  if (switchingTo !== null) lastError = null; // a new attempt replaces the last error
  if (result?.status === "switched") lastSwitch = { accountId: result.accountId, reloadedTabs: result.reloadedTabs, at: now() };
  if (result?.status === "signedOut") lastError = "That account is signed out — sign in again.";
  if (result?.status === "error") lastError = result.message;
  pushState();
});

const addFlow = new AddAccountFlow(
  {
    ...switchDeps,
    session: chrome.storage.session,
    openLoginTab: async (url) => (await chrome.tabs.create({ url, active: true })).id ?? null,
    closeTab: (id) => chrome.tabs.remove(id),
  },
  (s) => {
    if (s.phase === "saved") lastError = null; // e.g. a signed-out account has just been signed in again
    pushState();
  },
);

const routerDeps: RouterDeps = {
  store,
  switcher,
  addFlow,
  broadcast,
  lastSwitch: () => lastSwitch,
  lastError: () => lastError,
};
const handle = createRouter(routerDeps);

async function broadcast(): Promise<void> {
  await broadcastPush({ type: "state", state: await buildUiState(routerDeps) });
}

// Listeners are registered synchronously at top level so Chrome can wake the worker for them.
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!isRequest(msg)) return false;
  void handle(msg)
    .then(sendResponse)
    .catch(() => sendResponse({ ok: false, error: "The extension could not handle that request" } satisfies Reply));
  return true;
});

chrome.cookies.onChanged.addListener((info) => {
  void addFlow.onCookieChanged(info).catch(() => console.warn("Could not check the new SoundCloud login"));
});

// Read-only: learns the client_id the SoundCloud web app sends with its own API calls (tabId -1 is our own).
chrome.webRequest.onBeforeRequest.addListener(
  (d) => {
    if (d.tabId >= 0) void clientIds.learn(d.url).catch(() => console.warn("Could not remember SoundCloud's client id"));
    return undefined;
  },
  { urls: [SC_API_PATTERN], types: ["xmlhttprequest"] },
);
