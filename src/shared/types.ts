export type SameSite = "no_restriction" | "lax" | "strict" | "unspecified";

export interface StoredCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  secure: boolean;
  httpOnly: boolean;
  sameSite: SameSite;
  hostOnly: boolean;
  expirationDate?: number; // seconds since epoch; absent = session cookie
}

export interface Identity {
  userId: string; // SoundCloud's numeric user id, as a string
  username: string; // display name
  permalink: string; // profile URL slug: soundcloud.com/<permalink>
}

export type AccountStatus = "ok" | "signedOut";

export interface Account {
  id: string; // userId
  username: string;
  permalink: string;
  label: string;
  color: number; // index into ACCOUNT_COLORS
  cookies: StoredCookie[];
  savedAt: number; // ms
  status: AccountStatus;
}

export type PublicAccount = Omit<Account, "cookies">;

export interface Prefs {
  theme: "system" | "dark" | "light";
}

export interface StoreState {
  version: 1;
  accounts: Record<string, Account>;
  order: string[];
  activeId: string | null;
  prefs: Prefs;
}

export type AddPhase = "idle" | "waitingLogin" | "saved" | "mismatch" | "error";

export interface AddFlowPublic {
  phase: AddPhase;
  targetAccountId: string | null;
  savedAccountId: string | null;
  isNew: boolean;
  mismatchPermalink: string | null;
  message: string | null;
}

export interface UiState {
  accounts: PublicAccount[]; // in display order
  activeId: string | null;
  prefs: Prefs;
  switchingTo: string | null;
  lastSwitch: { accountId: string; reloadedTabs: number; at: number } | null;
  add: AddFlowPublic;
  error: string | null;
}

export const ACCOUNT_COLORS = ["#ff5500", "#5b7aa6", "#7d8b4e", "#8e5a8a", "#b0893e", "#4f8f87"] as const;
