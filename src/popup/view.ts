import { accountRowParts, avatarHtml, esc } from "../shared/html";
import type { PublicAccount, UiState } from "../shared/types";

export type Screen = "list" | "manage" | "addIntro";
export interface ViewState {
  screen: Screen;
  confirmRemoveId: string | null;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const labelOf = (s: UiState, id: string | null) => s.accounts.find((a) => a.id === id)?.label ?? "account";
const head = (title: string, back = false) =>
  `<header class="head">${back ? `<button class="btn ghost back" data-action="back" aria-label="Back">‹</button>` : ""}<span class="title">${esc(title)}</span></header>`;

function row(a: PublicAccount, i: number, s: UiState): string {
  const active = a.id === s.activeId;
  const signedOut = a.status === "signedOut";
  const { sub, right } = accountRowParts(a, i, s);
  return `<button class="row${active ? " active" : ""}" data-action="${signedOut ? "signin" : "switch"}" data-id="${esc(a.id)}">${avatarHtml(a.label, a.color)}<span class="who"><span class="label">${esc(a.label)}</span>${sub}</span>${right}</button>`;
}

function renderList(s: UiState, now: number): string {
  const top = `<header class="head"><span class="title"><img class="logo" src="icons/icon-32.png" width="16" height="16" alt=""> Account Switcher for SoundCloud</span><span class="kbd" title="Open this popup">⌥⇧S</span></header>`;
  const status = s.switchingTo
    ? `<div class="status"><span class="spinner"></span> Switching to ${esc(labelOf(s, s.switchingTo))}…</div>`
    : s.lastSwitch && now - s.lastSwitch.at < 10_000
      ? `<div class="status muted">${s.lastSwitch.reloadedTabs > 0 ? `Reloaded ${plural(s.lastSwitch.reloadedTabs, "SoundCloud tab")}` : "Switched"}</div>`
      : "";
  const body = s.accounts.length
    ? `<div class="list">${s.accounts.map((a, i) => row(a, i, s)).join("")}</div>`
    : `<div class="empty"><p>No accounts yet.</p><p class="muted">+ Add account first saves the SoundCloud account you're signed into, then opens SoundCloud signed out so you can sign in to another.</p></div>`;
  const foot = `<footer class="foot"><button class="btn ghost" data-action="addIntro">+ Add account</button><button class="btn ghost" data-action="manage">Manage</button><span class="muted count">${plural(s.accounts.length, "account")}</span></footer>`;
  return top + status + body + foot;
}

function renderAddIntro(): string {
  return `${head("Add account", true)}<div class="pane"><p>First we save the SoundCloud account you're signed into (if any). Then SoundCloud opens signed out, so you can sign in to another account.</p><p class="muted">Your other accounts stay signed in: the extension never signs anyone out.</p><button class="btn primary block" data-action="addStart">Open SoundCloud sign-in</button></div>`;
}

function renderAdd(s: UiState): string {
  const a = s.add;
  const target = s.accounts.find((x) => x.id === a.targetAccountId);
  switch (a.phase) {
    case "waitingLogin": {
      const hint = a.message
        ? `<p class="err">${esc(a.message)}</p>`
        : `<p class="muted">Sign in in the SoundCloud tab we opened. It gives up after 15 minutes.</p>`;
      return `${head("Add account")}<div class="pane"><p><span class="spinner"></span> Waiting for you to sign in${target ? ` as @${esc(target.permalink)}` : ""}…</p>${hint}<button class="btn block" data-action="addCancel">Cancel</button></div>`;
    }
    case "saved": {
      const acct = s.accounts.find((x) => x.id === a.savedAccountId);
      return `${head("Account saved")}<div class="pane"><p class="ok">✓ ${a.isNew ? "Saved" : "Updated"} @${esc(acct?.permalink ?? "")}</p><label class="field"><span class="muted">Label</span><input class="input" id="label" maxlength="32" value="${esc(acct?.label ?? "")}"></label><button class="btn primary block" data-action="addDone" data-id="${esc(a.savedAccountId ?? "")}">Done</button></div>`;
    }
    case "mismatch":
      return `${head("Different account")}<div class="pane"><p>You signed in as @${esc(a.mismatchPermalink ?? "")}, not ${target ? `@${esc(target.permalink)}` : "the account you picked"}.</p><button class="btn primary block" data-action="mismatchAdd">Add @${esc(a.mismatchPermalink ?? "")} as a new account</button><button class="btn block" data-action="mismatchCancel">Cancel</button></div>`;
    case "error":
      return `${head("Something went wrong")}<div class="pane"><p class="err">${esc(a.message ?? "")}</p><button class="btn block" data-action="addDismiss">Close</button></div>`;
    default:
      return "";
  }
}

function renderManage(s: UiState, v: ViewState): string {
  const rows = s.accounts
    .map((a, i) => {
      const isActive = a.id === s.activeId;
      return `<div class="mrow"><button class="avatar-btn" data-action="color" data-id="${esc(a.id)}" title="Change colour">${avatarHtml(a.label, a.color)}</button><input class="input slim" data-action="rename" data-id="${esc(a.id)}" value="${esc(a.label)}" maxlength="32" aria-label="Label for @${esc(a.permalink)}"><button class="btn ghost icon" data-action="up" data-id="${esc(a.id)}" aria-label="Move up"${i === 0 ? " disabled" : ""}>↑</button><button class="btn ghost icon" data-action="down" data-id="${esc(a.id)}" aria-label="Move down"${i === s.accounts.length - 1 ? " disabled" : ""}>↓</button><button class="btn ghost danger" data-action="remove" data-id="${esc(a.id)}"${isActive ? ' disabled title="Switch to another account first"' : ""}>${v.confirmRemoveId === a.id ? "Confirm" : "Remove"}</button></div>`;
    })
    .join("");
  // [stored value, shown text]
  const themes: [string, string][] = [["system", "system"], ["dark", "dark"], ["light", "light"]];
  const seg = `<div class="seg" role="group" aria-label="theme">${themes.map(([value, text]) => `<button data-action="pref" data-pref="theme" data-value="${value}" aria-pressed="${value === s.prefs.theme}">${text}</button>`).join("")}</div>`;
  return `${head("Manage", true)}<div class="pane">${rows || `<p class="muted">No accounts yet.</p>`}</div><hr class="divider"><div class="pane prefs"><div class="prefrow"><span>Theme</span>${seg}</div><p class="muted note">Saved sessions are stored unencrypted in this Chrome profile. Removing an account only forgets it here; it doesn't sign you out.</p></div>`;
}

/** A failed request or the background's last error, shown under the header of whichever screen is up. */
const withBanner = (html: string, error: string | null) =>
  error ? html.replace("</header>", () => `</header><div class="error" role="alert">${esc(error)}</div>`) : html;

export function render(s: UiState, v: ViewState, now: number, localError: string | null = null): string {
  const err = localError ?? s.error;
  if (s.add.phase !== "idle") return withBanner(renderAdd(s), err);
  if (v.screen === "addIntro") return withBanner(renderAddIntro(), err);
  if (v.screen === "manage") return withBanner(renderManage(s, v), err);
  return withBanner(renderList(s, now), err);
}
