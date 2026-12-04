import crypto from 'node:crypto';
import fs from 'node:fs';
const SECRETS_FILE = process.env.SECRETS_FILE ?? './secrets.json';

export function base32decode(s) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const c of s.replace(/=+$/, '').toUpperCase()) bits += A.indexOf(c).toString(2).padStart(5, '0');
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}
export function totp(secret, offset = 0) {
  const counter = Math.floor(Date.now() / 30000) + offset;
  const buf = Buffer.alloc(8); buf.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', base32decode(secret)).update(buf).digest();
  const o = h[h.length - 1] & 0xf;
  const code = ((h[o] & 0x7f) << 24 | h[o + 1] << 16 | h[o + 2] << 8 | h[o + 3]) % 1000000;
  return String(code).padStart(6, '0');
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function client(base) {
  const secrets = (() => { try { return JSON.parse(fs.readFileSync(SECRETS_FILE, 'utf8')); } catch { return {}; } })();
  const sauver = () => fs.writeFileSync(SECRETS_FILE, JSON.stringify(secrets));
  async function raw(method, path, { token, body, entreprise } = {}) {
    for (let essai = 0; essai < 6; essai++) {
      const headers = { Accept: 'application/json' };
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      if (token) headers.Authorization = `Bearer ${token}`;
      if (entreprise) headers['X-Entreprise'] = entreprise;
      const r = await fetch(base + '/api/v1' + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
      if (r.status === 429) { await sleep(15000); continue; }
      const text = await r.text();
      let json; try { json = JSON.parse(text); } catch { json = text; }
      return { status: r.status, json };
    }
    throw new Error('429 persistant');
  }
  /** Connexion complète : gère la configuration 2FA obligatoire et le code 2FA. */
  async function login({ entreprise, email, mdp }) {
    const key = `${entreprise ?? ''}|${email}`;
    let r = await raw('POST', '/auth/connexion', { body: { entreprise: entreprise ?? null, email, mot_de_passe: mdp } });
    if (r.status !== 200) return { ok: false, ...r };
    if (r.json.etape === 'connecte') return { ok: true, token: r.json.jeton };
    if (r.json.etape === '2fa_a_configurer') {
      const t0 = r.json.jeton;
      const p = await raw('POST', '/auth/2fa/preparer', { token: t0 });
      secrets[key] = p.json.secret; sauver();
      const c = await raw('POST', '/auth/2fa/confirmer', { token: t0, body: { code: totp(secrets[key]) } });
      return c.status === 200 ? { ok: true, token: c.json.jeton, enrolled: true } : { ok: false, ...c };
    }
    if (r.json.etape === '2fa_requise') {
      const v = await raw('POST', '/auth/2fa/verifier', { body: { defi: r.json.defi, code: totp(secrets[key]) } });
      return v.status === 200 ? { ok: true, token: v.json.jeton } : { ok: false, ...v };
    }
    return { ok: false, ...r };
  }
  return { raw, login, secrets };
}

/** Collecte des résultats de scénarios. */
export function suite() {
  const res = [];
  let groupe = '';
  return {
    groupe: (g) => { groupe = g; console.log('\n## ' + g); },
    async test(nom, fn) {
      try { await fn(); res.push({ groupe, nom, ok: true }); console.log('  ✓ ' + nom); }
      catch (e) { res.push({ groupe, nom, ok: false, erreur: String(e.message ?? e) }); console.log('  ✗ ' + nom + ' — ' + (e.message ?? e)); }
    },
    resultats: () => res,
  };
}
export function eq(a, b, msg = '') { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg} attendu ${JSON.stringify(b)}, reçu ${JSON.stringify(a)}`); }
export function ok(c, msg = 'condition fausse') { if (!c) throw new Error(msg); }
