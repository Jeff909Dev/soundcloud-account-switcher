import http from "node:http";

export const FAKE_PORT = 4319;
export const FAKE_ORIGIN = `http://localhost:${FAKE_PORT}`;
/** Like the real web app, every API call carries this; the fake API refuses calls without it. */
export const FAKE_CLIENT_ID = "fakeWebClient0123";

interface FakeUser {
  id: number;
  username: string;
  permalink: string;
}

/** Demo accounts only: these names appear in the store screenshots. */
const USERS: Record<string, FakeUser> = {
  "tok-artist": { id: 1001, username: "Artist Project", permalink: "your-artist" },
  "tok-label": { id: 1002, username: "Label Records", permalink: "your-label" },
  "tok-personal": { id: 1003, username: "Personal", permalink: "you-listening" },
};
export type FakeWho = "artist" | "label" | "personal";

function cookies(req: http.IncomingMessage): Record<string, string> {
  return Object.fromEntries((req.headers.cookie ?? "").split(/;\s*/).filter(Boolean).map((p) => {
    const i = p.indexOf("=");
    return [p.slice(0, i), decodeURIComponent(p.slice(i + 1))];
  }));
}

/** The page reads oauth_token from document.cookie and calls the API with it, as soundcloud.com does. */
const page = (body: string) => `<!doctype html><html><head><meta charset="utf-8"><meta name="color-scheme" content="light dark"><title>fake soundcloud</title></head><body style="font-family: system-ui">${body}<script>
  const token = (document.cookie.match(/(?:^|; )oauth_token=([^;]*)/) || [])[1];
  const who = document.getElementById("who");
  const api = token ? "/api-v2/me" : "/api-v2/featured";
  fetch(api + "?client_id=${FAKE_CLIENT_ID}&app_locale=en", { headers: token ? { Authorization: "OAuth " + decodeURIComponent(token) } : {} })
    .then((r) => (r.ok ? r.json() : null))
    .then((me) => { if (who) who.textContent = me && me.permalink ? "Signed in as @" + me.permalink : "Signed out"; });
</script></body></html>`;

export function startFakeSoundcloud(port = FAKE_PORT): Promise<http.Server> {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", `http://localhost:${port}`);
    const jar = cookies(req);
    const headers: Record<string, string | string[]> = {};
    // DataDome-style bot cookie: per browser, must survive every switch untouched.
    if (!jar.datadome) headers["set-cookie"] = [`datadome=dd-${Math.random().toString(36).slice(2)}; Path=/; SameSite=Lax; Max-Age=31536000`];
    const send = (status: number, type: string, body: string, extra: Record<string, string | string[]> = {}) => {
      res.writeHead(status, { "content-type": type, ...headers, ...extra });
      res.end(body);
    };
    const json = (status: number, body: unknown) => send(status, "application/json", JSON.stringify(body));

    if (url.pathname === "/signin") {
      return send(200, "text/html", page(`<h1>Sign in</h1><a id="as-artist" href="/fake/signin?as=artist">Continue as artist</a> <a id="as-label" href="/fake/signin?as=label">Continue as label</a> <a id="as-personal" href="/fake/signin?as=personal">Continue as personal</a>`));
    }
    if (url.pathname === "/fake/signin") {
      const token = `tok-${url.searchParams.get("as") ?? "artist"}`;
      const set = [`oauth_token=${token}; Path=/; SameSite=Lax; Max-Age=31536000`];
      return send(302, "text/plain", "", { location: "/discover", "set-cookie": [...((headers["set-cookie"] as string[]) ?? []), ...set] });
    }
    if (url.pathname.startsWith("/api-v2/")) {
      if (url.searchParams.get("client_id") !== FAKE_CLIENT_ID) return json(401, {});
      if (url.pathname === "/api-v2/featured") return json(200, { collection: [] });
      if (url.pathname !== "/api-v2/me") return json(404, {});
      const token = /^OAuth (.+)$/.exec(req.headers.authorization ?? "")?.[1];
      const user = USERS[token ?? ""];
      return user ? json(200, { ...user, kind: "user", avatar_url: null }) : json(401, {});
    }
    if (url.pathname === "/discover" || url.pathname === "/") return send(200, "text/html", page(`<p id="who">…</p>`));
    return send(404, "text/plain", "not found");
  });
  return new Promise((resolve) => server.listen(port, () => resolve(server)));
}
