import type { PublicAccount, UiState } from "../../src/shared/types";

export const NOW = Date.parse("2026-10-01T20:00:00Z");

export const acct = (id: string, label: string, extra: Partial<PublicAccount> = {}): PublicAccount => ({
  id, username: label, permalink: label.toLowerCase(), label, color: 0, savedAt: 0, status: "ok", ...extra,
});

export const idleAdd: UiState["add"] = { phase: "idle", targetAccountId: null, savedAccountId: null, isNew: false, mismatchPermalink: null, message: null };

export const ui = (over: Partial<UiState> = {}): UiState => ({
  accounts: [acct("a", "Artist"), acct("b", "Label", { color: 1 }), acct("c", "Mixes", { status: "signedOut" })],
  activeId: "a",
  prefs: { theme: "system" },
  switchingTo: null,
  lastSwitch: null,
  add: idleAdd,
  error: null,
  ...over,
});
