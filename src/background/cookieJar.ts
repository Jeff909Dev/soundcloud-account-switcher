import { SC_COOKIE_DOMAIN } from "../shared/env";
import type { SameSite, StoredCookie } from "../shared/types";
import { PRESERVED_COOKIES, SESSION_COOKIE } from "./soundcloudApi";

// @types/chrome models some string fields as enums; cast through unknown at the boundary.
const asChrome = <T>(v: unknown): T => v as T;

export function toStored(c: chrome.cookies.Cookie): StoredCookie {
  const s: StoredCookie = {
    name: c.name,
    value: c.value,
    domain: c.domain,
    path: c.path,
    secure: c.secure,
    httpOnly: c.httpOnly,
    sameSite: String(c.sameSite ?? "unspecified") as SameSite,
    hostOnly: c.hostOnly,
  };
  if (c.expirationDate !== undefined) s.expirationDate = c.expirationDate;
  return s;
}

export function cookieUrl(c: Pick<StoredCookie, "domain" | "path" | "secure">): string {
  return `${c.secure ? "https" : "http"}://${c.domain.replace(/^\./, "")}${c.path || "/"}`;
}

export function isExpired(c: StoredCookie, nowMs: number): boolean {
  return c.expirationDate !== undefined && c.expirationDate * 1000 <= nowMs;
}

/** The live access token in a cookie set, or null when it has none (signed out, or expired). */
export function sessionToken(cookies: StoredCookie[], nowMs: number): string | null {
  return cookies.find((c) => c.name === SESSION_COOKIE && c.value !== "" && !isExpired(c, nowMs))?.value ?? null;
}

export function hasLiveSession(cookies: StoredCookie[], nowMs: number): boolean {
  return sessionToken(cookies, nowMs) !== null;
}

/** soundcloud.com's cookies and its subdomains', minus the browser-bound ones. */
async function soundcloudCookies(): Promise<chrome.cookies.Cookie[]> {
  const all = await chrome.cookies.getAll({ domain: SC_COOKIE_DOMAIN });
  return all.filter((c) => !PRESERVED_COOKIES.has(c.name));
}

export async function snapshot(): Promise<StoredCookie[]> {
  return (await soundcloudCookies()).map(toStored);
}

export async function clear(): Promise<number> {
  const doomed = await soundcloudCookies();
  await Promise.all(
    doomed.map((c) => chrome.cookies.remove({ url: cookieUrl(c), name: c.name, ...(c.storeId ? { storeId: c.storeId } : {}) })),
  );
  return doomed.length;
}

export async function restore(cookies: StoredCookie[], nowMs: number = Date.now()): Promise<number> {
  let restored = 0;
  for (const c of cookies) {
    if (PRESERVED_COOKIES.has(c.name) || isExpired(c, nowMs)) continue;
    const details: chrome.cookies.SetDetails = {
      url: cookieUrl(c),
      name: c.name,
      value: c.value,
      path: c.path,
      secure: c.secure,
      httpOnly: c.httpOnly,
      sameSite: asChrome<chrome.cookies.SetDetails["sameSite"]>(c.sameSite),
    };
    if (!c.hostOnly) details.domain = c.domain;
    if (c.expirationDate !== undefined) details.expirationDate = c.expirationDate;
    const set = await chrome.cookies.set(details);
    if (!set) throw new Error(`Chrome refused to restore cookie ${c.name}`);
    restored++;
  }
  return restored;
}
