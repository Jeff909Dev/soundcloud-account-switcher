import type { Push, Reply, Request } from "../shared/messages";
import type { UiState } from "../shared/types";
import { orderedAccounts, toPublic, type AccountStore } from "./accounts";
import type { AddAccountFlow } from "./addAccount";
import type { Switcher } from "./switcher";

export interface RouterDeps {
  store: AccountStore;
  switcher: Switcher;
  addFlow: AddAccountFlow;
  broadcast(): Promise<void>;
  lastSwitch(): UiState["lastSwitch"];
  lastError(): string | null;
}

/** Every Request type, checked against the union so the two can't drift apart. */
const REQUEST_TYPES: Record<Request["type"], true> = {
  getState: true,
  switch: true,
  "addAccount:start": true,
  "addAccount:cancel": true,
  "addAccount:resolveMismatch": true,
  "addAccount:dismiss": true,
  "account:update": true,
  "account:remove": true,
  "account:reorder": true,
  "prefs:update": true,
};

export function isRequest(msg: unknown): msg is Request {
  if (typeof msg !== "object" || msg === null) return false;
  const type = (msg as { type?: unknown }).type;
  return typeof type === "string" && Object.hasOwn(REQUEST_TYPES, type);
}

export async function buildUiState(deps: RouterDeps): Promise<UiState> {
  const s = await deps.store.load();
  return {
    accounts: orderedAccounts(s).map(toPublic),
    activeId: s.activeId,
    prefs: s.prefs,
    switchingTo: deps.switcher.switchingTo,
    lastSwitch: deps.lastSwitch(),
    add: await deps.addFlow.state(),
    error: deps.lastError(),
  };
}

export async function broadcastPush(push: Push): Promise<void> {
  await chrome.runtime.sendMessage(push).catch(() => undefined); // no popup open → nobody listens
}

export function createRouter(deps: RouterDeps) {
  const ok = <T>(data: T): Reply<T> => ({ ok: true, data });
  const fail = (error: string): Reply<never> => ({ ok: false, error });
  const mutate = async (fn: () => Promise<unknown>): Promise<Reply<null>> => {
    await fn();
    await deps.broadcast();
    return ok(null);
  };
  /** The add flow and the Switcher queue separately: let a running switch finish verifying before the add flow touches cookies. */
  const afterSwitch = async (fn: () => Promise<void>): Promise<void> => {
    await deps.switcher.idle();
    await fn();
  };
  const cancelPendingAdd = async (): Promise<void> => {
    if (await deps.addFlow.isWaiting()) await afterSwitch(() => deps.addFlow.cancel());
  };

  async function route(req: Request): Promise<Reply> {
    switch (req.type) {
      case "getState":
        return ok(await buildUiState(deps));
      case "switch":
        await cancelPendingAdd();
        void deps.switcher.switchTo(req.accountId); // the background owns the flow; the popup follows broadcasts
        return ok(null);
      case "addAccount:start":
        return mutate(() => afterSwitch(() => deps.addFlow.start(req.targetAccountId ?? null)));
      case "addAccount:cancel":
        return mutate(() => afterSwitch(() => deps.addFlow.cancel()));
      case "addAccount:resolveMismatch":
        return mutate(() => afterSwitch(() => deps.addFlow.resolveMismatch(req.addAsNew)));
      case "addAccount:dismiss":
        return mutate(() => deps.addFlow.dismiss());
      case "account:update":
        return mutate(async () => {
          if (req.patch.label !== undefined) await deps.store.rename(req.accountId, req.patch.label);
          if (req.patch.color !== undefined) await deps.store.setColor(req.accountId, req.patch.color);
        });
      case "account:remove":
        return mutate(() => deps.store.remove(req.accountId));
      case "account:reorder":
        return mutate(() => deps.store.reorder(req.order));
      case "prefs:update":
        return mutate(() => deps.store.updatePrefs(req.patch));
      default:
        return fail(`Unknown request ${(req as { type: string }).type}`);
    }
  }

  return async function handle(req: Request): Promise<Reply> {
    try {
      return await route(req); // await, so a rejected mutation lands in the catch instead of escaping
    } catch (e) {
      return fail(e instanceof Error ? e.message : String(e));
    }
  };
}
