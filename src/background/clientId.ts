import { clientIdFrom } from "./soundcloudApi";

export const CLIENT_ID_KEY = "scas:clientId";

/** The SoundCloud web app's `client_id`, learned from the app's own API requests and kept across restarts. */
export class ClientIdCache {
  private known: string | null | undefined;

  constructor(private readonly area: chrome.storage.StorageArea) {}

  async get(): Promise<string | null> {
    if (this.known === undefined) {
      const v = (await this.area.get(CLIENT_ID_KEY))[CLIENT_ID_KEY];
      this.known = typeof v === "string" ? v : null;
    }
    return this.known;
  }

  async learn(url: string): Promise<void> {
    const id = clientIdFrom(url);
    if (!id || id === (await this.get())) return;
    this.known = id;
    await this.area.set({ [CLIENT_ID_KEY]: id });
  }
}
