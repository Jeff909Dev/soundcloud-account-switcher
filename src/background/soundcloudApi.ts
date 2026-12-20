/**
 * Every assumption about SoundCloud's web surface lives here.
 * After running docs/spike.md, update this file and tests/fixtures — nothing else.
 */
import { SC_API, SC_COOKIE_DOMAIN, SC_ORIGIN } from "../shared/env";
import type { Identity } from "../shared/types";

/** The web app's access token. It reads it with JavaScript and sends it as `Authorization: OAuth <token>`. */
export const SESSION_COOKIE = "oauth_token";
export const IDENTITY_PATH = "/me";
export const LOGIN_PATH = "/signin";
/** Browser-bound cookies (DataDome's bot check, the OneTrust cookie choice): never saved, cleared or restored. */
export const PRESERVED_COOKIES: ReadonlySet<string> = new Set(["datadome", "OptanonConsent", "OptanonAlertBoxClosed"]);

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;
const defaultFetch: FetchLike = (input, init) => fetch(input, init);

export class AuthError extends Error {
  constructor(readonly status: number) {
    super(`SoundCloud answered ${status}`);
    this.name = "AuthError";
  }
}

export class NetworkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NetworkError";
  }
}

const str = (v: unknown): string | undefined => (typeof v === "string" && v.length > 0 ? v : undefined);

export function parseIdentity(json: unknown): Identity {
  const me = json as Record<string, unknown> | null;
  const id = typeof me?.id === "number" || typeof me?.id === "string" ? String(me.id) : undefined;
  const permalink = str(me?.permalink);
  if (!id || !permalink) throw new Error("Unexpected identity response: missing user id or permalink");
  return { userId: id, permalink, username: str(me?.username) ?? permalink };
}

/**
 * Asks SoundCloud who `token` belongs to. The web app sends its `client_id` with every API call; without one,
 * a 401 can't tell a dead login from a refused call, so it is a NetworkError, never a sign-out.
 */
export async function whoAmI(opts: { token: string | null; clientId: string | null; fetchImpl?: FetchLike }): Promise<Identity> {
  if (!opts.token) throw new AuthError(401);
  const url = new URL(`${SC_API}${IDENTITY_PATH}`);
  if (opts.clientId) url.searchParams.set("client_id", opts.clientId);
  let res: Response;
  try {
    res = await (opts.fetchImpl ?? defaultFetch)(url.href, {
      credentials: "omit",
      cache: "no-store",
      headers: { accept: "application/json", authorization: `OAuth ${opts.token}` },
    });
  } catch (e) {
    throw new NetworkError(e instanceof Error ? e.message : String(e));
  }
  if (res.status === 401) {
    if (opts.clientId) throw new AuthError(401);
    throw new NetworkError("SoundCloud didn't answer yet: open soundcloud.com in a tab, then try again");
  }
  // 403 is DataDome's bot check or a block, not a dead login.
  if (!res.ok) throw new NetworkError(`SoundCloud answered ${res.status}`);
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new NetworkError("SoundCloud answered with a non-JSON body"); // e.g. a challenge page
  }
  return parseIdentity(json);
}

/** The `client_id` a SoundCloud web app request carries, if it looks like one. */
export function clientIdFrom(url: string): string | null {
  let id: string | null;
  try {
    id = new URL(url).searchParams.get("client_id");
  } catch {
    return null;
  }
  return id && /^[A-Za-z0-9]{8,64}$/.test(id) ? id : null;
}

export const loginUrl = (): string => `${SC_ORIGIN}${LOGIN_PATH}`;

export function hostMatchesSoundcloud(cookieDomain: string): boolean {
  const d = cookieDomain.replace(/^\./, "");
  return d === SC_COOKIE_DOMAIN || d.endsWith(`.${SC_COOKIE_DOMAIN}`);
}
