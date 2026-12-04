const BASE = '/api/v1';
let jeton: string | null = (() => { try { return sessionStorage.getItem('jeton'); } catch { return null; } })();
let entrepriseActive: string | null = null; // code entreprise choisi par le super-administrateur

export const setJeton = (j: string | null) => {
  jeton = j;
  try { j ? sessionStorage.setItem('jeton', j) : sessionStorage.removeItem('jeton'); } catch { /* ignoré */ }
};
export const getJeton = () => jeton;
export const setEntrepriseActive = (c: string | null) => { entrepriseActive = c; };

export class ErreurApi extends Error {
  constructor(public statut: number, public code: string, public champs?: Record<string, string[]>) { super(code); }
}

let surSessionExpiree: (() => void) | null = null;
export const onSessionExpiree = (f: () => void) => { surSessionExpiree = f; };

export async function api<T = any>(methode: string, chemin: string, corps?: unknown): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (corps !== undefined) headers['Content-Type'] = 'application/json';
  if (jeton) headers.Authorization = `Bearer ${jeton}`;
  if (entrepriseActive) headers['X-Entreprise'] = entrepriseActive;
  const r = await fetch(BASE + chemin, { method: methode, headers, body: corps !== undefined ? JSON.stringify(corps) : undefined });
  if (r.status === 204) return undefined as T;
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && jeton && !chemin.startsWith('/auth/')) { surSessionExpiree?.(); throw new ErreurApi(401, 'session_expiree'); }
    throw new ErreurApi(r.status, r.status === 429 ? 'trop_de_tentatives' : (data.erreur ?? data.message ?? 'erreur'), data.errors);
  }
  return data as T;
}
export const get = <T = any>(c: string) => api<T>('GET', c);
export const post = <T = any>(c: string, b?: unknown) => api<T>('POST', c, b ?? {});
export const put = <T = any>(c: string, b?: unknown) => api<T>('PUT', c, b ?? {});
export const del = <T = any>(c: string) => api<T>('DELETE', c);
