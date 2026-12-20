import type { Account, AccountStatus, Identity, Prefs, PublicAccount, StoreState, StoredCookie } from "../shared/types";
import { ACCOUNT_COLORS } from "../shared/types";
import { createSerialQueue } from "./serial";

export const STORE_KEY = "scas:state";
export const DEFAULT_PREFS: Prefs = { theme: "system" };
export const LABEL_MAX = 32;

export class UnsupportedStoreVersion extends Error {}

export function emptyState(): StoreState {
  return { version: 1, accounts: {}, order: [], activeId: null, prefs: { ...DEFAULT_PREFS } };
}

export function migrate(raw: unknown): StoreState {
  if (raw === undefined || raw === null) return emptyState();
  const r = raw as Partial<StoreState> & { version?: unknown };
  if (r.version !== 1) throw new UnsupportedStoreVersion(`Unsupported store version ${String(r.version)}`);
  return { ...emptyState(), ...r, prefs: sanitizePrefs({ ...DEFAULT_PREFS, ...(r.prefs ?? {}) }) } as StoreState;
}

export function defaultLabel(identity: Pick<Identity, "username" | "permalink">): string {
  return (identity.username.trim() || identity.permalink).slice(0, LABEL_MAX);
}

/** The display name, then the permalink, then "Name 2", "Name 3"… so every label is unique. */
export function pickLabel(identity: Pick<Identity, "username" | "permalink">, taken: Set<string>): string {
  const first = defaultLabel(identity);
  if (!taken.has(first)) return first;
  const second = identity.permalink.slice(0, LABEL_MAX);
  if (second && !taken.has(second)) return second;
  let n = 2;
  while (taken.has(`${first} ${n}`)) n++;
  return `${first} ${n}`;
}

export function orderedAccounts(state: StoreState): Account[] {
  return state.order.map((id) => state.accounts[id]).filter((a): a is Account => a !== undefined);
}

export function toPublic(a: Account): PublicAccount {
  const { cookies: _cookies, ...rest } = a;
  return rest;
}

function sanitizePrefs(p: Prefs): Prefs {
  return { theme: p.theme === "dark" || p.theme === "light" ? p.theme : "system" };
}

function firstFreeColor(used: Set<number>): number {
  for (let i = 0; i < ACCOUNT_COLORS.length; i++) if (!used.has(i)) return i;
  return used.size % ACCOUNT_COLORS.length;
}

export class AccountStore {
  private readonly serial = createSerialQueue();

  constructor(private readonly area: chrome.storage.StorageArea = chrome.storage.local) {}

  async load(): Promise<StoreState> {
    const got = await this.area.get(STORE_KEY);
    return migrate(got[STORE_KEY]);
  }

  /** Read-modify-write, serialized so concurrent callers never lose each other's writes. */
  update(fn: (s: StoreState) => void): Promise<StoreState> {
    return this.serial(async () => {
      const s = await this.load();
      fn(s);
      await this.area.set({ [STORE_KEY]: s });
      return s;
    });
  }

  async list(): Promise<Account[]> {
    return orderedAccounts(await this.load());
  }

  async get(id: string): Promise<Account | undefined> {
    return (await this.load()).accounts[id];
  }

  async upsert(identity: Identity, cookies: StoredCookie[], now: number): Promise<{ account: Account; isNew: boolean }> {
    let out: { account: Account; isNew: boolean } | undefined;
    await this.update((s) => {
      const prev = s.accounts[identity.userId];
      const others = Object.values(s.accounts).filter((a) => a.id !== identity.userId);
      const account: Account = {
        id: identity.userId,
        username: identity.username,
        permalink: identity.permalink,
        label: prev?.label ?? pickLabel(identity, new Set(others.map((a) => a.label))),
        color: prev?.color ?? firstFreeColor(new Set(others.map((a) => a.color))),
        cookies,
        savedAt: now,
        status: "ok",
      };
      s.accounts[account.id] = account;
      if (!s.order.includes(account.id)) s.order.push(account.id);
      out = { account, isNew: !prev };
    });
    return out!;
  }

  async setCookies(id: string, cookies: StoredCookie[], now: number): Promise<void> {
    await this.update((s) => {
      const a = s.accounts[id];
      if (!a) return;
      a.cookies = cookies;
      a.savedAt = now;
      a.status = "ok";
    });
  }

  async setActive(id: string | null): Promise<void> {
    await this.update((s) => {
      s.activeId = id !== null && s.accounts[id] ? id : null;
    });
  }

  async setStatus(id: string, status: AccountStatus): Promise<void> {
    await this.update((s) => {
      const a = s.accounts[id];
      if (a) a.status = status;
    });
  }

  async rename(id: string, label: string): Promise<void> {
    await this.update((s) => {
      const a = s.accounts[id];
      if (!a) return;
      const trimmed = label.trim().slice(0, LABEL_MAX);
      a.label = trimmed || defaultLabel(a);
    });
  }

  async setColor(id: string, color: number): Promise<void> {
    await this.update((s) => {
      const a = s.accounts[id];
      if (!a) return;
      const n = ACCOUNT_COLORS.length;
      a.color = ((Math.trunc(color) % n) + n) % n;
    });
  }

  async remove(id: string): Promise<void> {
    await this.update((s) => {
      delete s.accounts[id];
      s.order = s.order.filter((x) => x !== id);
      if (s.activeId === id) s.activeId = null;
    });
  }

  async reorder(order: string[]): Promise<void> {
    await this.update((s) => {
      const known = order.filter((id, i) => s.accounts[id] !== undefined && order.indexOf(id) === i);
      s.order = [...known, ...s.order.filter((id) => !known.includes(id))];
    });
  }

  async updatePrefs(patch: Partial<Prefs>): Promise<void> {
    await this.update((s) => {
      s.prefs = sanitizePrefs({ ...s.prefs, ...patch });
    });
  }
}
