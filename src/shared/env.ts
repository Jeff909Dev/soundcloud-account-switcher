/** Build-time origins. Production builds use SoundCloud; the e2e build points both at a local fake. */
declare const __SC_ORIGIN__: string | undefined;
declare const __SC_API__: string | undefined;

export const SC_ORIGIN: string = typeof __SC_ORIGIN__ === "string" ? __SC_ORIGIN__ : "https://soundcloud.com";
export const SC_API: string = typeof __SC_API__ === "string" ? __SC_API__ : "https://api-v2.soundcloud.com";
const site = new URL(SC_ORIGIN);
const api = new URL(SC_API);
/** A SoundCloud login is every cookie of this domain and its subdomains (secure., api-auth.…). */
export const SC_COOKIE_DOMAIN: string = site.hostname;
/** Match pattern for every SoundCloud page, subdomains included (a pattern without port matches any port). */
export const SC_TAB_PATTERN =
  site.hostname === "localhost" ? `${site.protocol}//localhost/*` : `${site.protocol}//*.${site.hostname}/*`;
/** Match pattern for the API the SoundCloud web app calls. */
export const SC_API_PATTERN = `${api.protocol}//${api.hostname}/*`;
