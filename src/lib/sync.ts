/** Optional backup to a private GitHub Gist, with a token that only has the `gist` scope. */
const API = 'https://api.github.com/gists';
const FILE = 'vector.json';
const TOKEN = 'vector-gist-token';
const ID = 'vector-gist-id';

export const connected = () => !!localStorage.getItem(TOKEN);

export function disconnect() {
  localStorage.removeItem(TOKEN);
  localStorage.removeItem(ID);
}

interface Gist {
  id: string;
  files: Record<string, { content?: string } | undefined>;
}

async function call<T>(url: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${localStorage.getItem(TOKEN)}`, Accept: 'application/vnd.github+json' },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(response.status === 401 ? 'GitHub refused that token.' : `Sync failed (${response.status}).`);
  return response.json() as Promise<T>;
}

/** Save the token and find the gist another install may already have made. */
export async function connect(token: string): Promise<void> {
  localStorage.setItem(TOKEN, token.trim());
  try {
    const found = (await call<Gist[]>(`${API}?per_page=100`)).find((g) => g.files[FILE]);
    if (found) localStorage.setItem(ID, found.id);
  } catch (e) {
    disconnect();
    throw e;
  }
}

export async function pull(): Promise<string | null> {
  const id = localStorage.getItem(ID);
  if (!connected() || !id) return null;
  return (await call<Gist>(`${API}/${id}`)).files[FILE]?.content ?? null;
}

export async function push(json: string): Promise<void> {
  if (!connected()) return;
  const files = { [FILE]: { content: json } };
  const id = localStorage.getItem(ID);
  if (id) await call(`${API}/${id}`, 'PATCH', { files });
  else localStorage.setItem(ID, (await call<Gist>(API, 'POST', { description: 'Vector backup', public: false, files })).id);
}

/** True if the backup was changed later than what is on this device. */
export function isNewer(json: string, changedAt: string): boolean {
  const remote = (JSON.parse(json) as { changedAt?: string }).changedAt ?? '';
  return remote > changedAt;
}
