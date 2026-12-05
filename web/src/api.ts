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
  constructor(public statut: number, public code: string, public champs?: Record<string, string[]>, public donnees?: any) { super(code); }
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

/** Envoi de fichier (multipart) : logo, documents, imports. */
export async function envoyerFichier<T = any>(chemin: string, champ: string, fichier: File, extra: Record<string, string> = {}): Promise<T> {
  const fd = new FormData();
  fd.append(champ, fichier);
  Object.entries(extra).forEach(([k, v]) => fd.append(k, v));
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (jeton) headers.Authorization = `Bearer ${jeton}`;
  if (entrepriseActive) headers['X-Entreprise'] = entrepriseActive;
  const r = await fetch(BASE + chemin, { method: 'POST', headers, body: fd });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErreurApi(r.status, data.erreur ?? data.message ?? 'erreur', data.errors);
  return data as T;
}

/** Téléchargement authentifié (PDF, Excel) : ouvre le fichier reçu. */
export async function telecharger(chemin: string, nom: string): Promise<void> {
  const headers: Record<string, string> = {};
  if (jeton) headers.Authorization = `Bearer ${jeton}`;
  if (entrepriseActive) headers['X-Entreprise'] = entrepriseActive;
  const r = await fetch(BASE + chemin, { headers });
  if (!r.ok) throw new ErreurApi(r.status, 'erreur');
  const url = URL.createObjectURL(await r.blob());
  const a = document.createElement('a'); a.href = url; a.download = nom; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Ouvre un fichier servi par l'API dans un nouvel onglet (le jeton ne peut pas passer dans un lien). */
export async function ouvrirFichier(chemin: string): Promise<void> {
  const onglet = window.open('', '_blank');
  const headers: Record<string, string> = {};
  if (jeton) headers.Authorization = `Bearer ${jeton}`;
  if (entrepriseActive) headers['X-Entreprise'] = entrepriseActive;
  const r = await fetch(BASE + chemin, { headers });
  if (!r.ok) { onglet?.close(); throw new ErreurApi(r.status, 'erreur'); }
  const url = URL.createObjectURL(await r.blob());
  if (onglet) onglet.location.href = url; else window.location.href = url;
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
