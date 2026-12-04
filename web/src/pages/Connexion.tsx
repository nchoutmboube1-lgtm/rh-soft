import { useEffect, useState, type FormEvent } from 'react';
import QRCode from 'qrcode';
import { useTranslation } from 'react-i18next';
import { useMutation } from '@tanstack/react-query';
import { get, post, setJeton } from '../api';
import { useAuth } from '../auth';
import { Champ, MessageErreur } from '../ui';
import { LANGUES, changerLangue, type Langue } from '../i18n';

type Etape = { etape: 'connecte'; jeton: string } | { etape: '2fa_requise'; defi: string } | { etape: '2fa_a_configurer'; jeton: string };

export default function Connexion() {
  const { t, i18n } = useTranslation();
  const { ouvrir } = useAuth();
  const [entreprise, setEntreprise] = useState(() => {
    try { return new URLSearchParams(location.search).get('e') ?? localStorage.getItem('entreprise_code') ?? ''; } catch { return ''; }
  });
  const [email, setEmail] = useState('');
  const [mdp, setMdp] = useState('');
  const [voir, setVoir] = useState(false);
  const [identite, setIdentite] = useState<{ raison_sociale: string; sigle: string | null; logo: string | null } | null>(null);
  const [qr, setQr] = useState('');
  const [code, setCode] = useState('');
  const [etape, setEtape] = useState<Etape | null>(null);
  const [cle, setCle] = useState<{ secret: string; uri: string } | null>(null);

  const fin = (r: { jeton: string }) => {
    try { if (entreprise) localStorage.setItem('entreprise_code', entreprise.trim().toLowerCase()); else localStorage.removeItem('entreprise_code'); } catch { /* sans stockage */ }
    return ouvrir(r.jeton);
  };
  // Identité visuelle (nom, logo) de l'entreprise saisie
  useEffect(() => {
    const c = entreprise.trim().toLowerCase();
    if (c.length < 2) { setIdentite(null); return; }
    let annule = false;
    const h = setTimeout(() => { get(`/auth/entreprise/${encodeURIComponent(c)}`).then((r) => { if (!annule) setIdentite(r); }).catch(() => { if (!annule) setIdentite(null); }); }, 400);
    return () => { annule = true; clearTimeout(h); };
  }, [entreprise]);
  useEffect(() => { if (cle) void QRCode.toDataURL(cle.uri, { width: 220, margin: 1 }).then(setQr); }, [cle]);
  const connexion = useMutation({
    mutationFn: () => post<Etape>('/auth/connexion', { entreprise: entreprise || null, email, mot_de_passe: mdp }),
    onSuccess: (r) => { if (r.etape === 'connecte') void fin(r); else { if (r.etape === '2fa_a_configurer') setJeton(r.jeton); setEtape(r); } },
  });
  const verifier = useMutation({
    mutationFn: () => post<{ jeton: string }>('/auth/2fa/verifier', { defi: (etape as any).defi, code }),
    onSuccess: fin,
  });
  const preparer = useMutation({ mutationFn: () => post<{ secret: string; uri: string }>('/auth/2fa/preparer'), onSuccess: setCle });
  const confirmer = useMutation({
    mutationFn: () => post<{ jeton: string }>('/auth/2fa/confirmer', { code }),
    onSuccess: fin,
  });

  const submit = (f: (() => void)) => (e: FormEvent) => { e.preventDefault(); f(); };

  return (
    <div className="auth">
      <aside className="auth-marque">
        <div className="logo-rh" aria-hidden="true">RH</div>
        <h2>{t('app.nom')}</h2>
        <p>{t('connexion.slogan')}</p>
        <ul>{['p1', 'p2', 'p3'].map((k) => <li key={k}>{t(`connexion.${k}`)}</li>)}</ul>
      </aside>
      <main className="auth-form">
      <div className="card login">
        <div className="row" style={{ justifyContent: 'flex-end', marginBottom: 8 }}>
          <select aria-label={t('app.langue')} value={i18n.language} onChange={(e) => changerLangue(e.target.value as Langue)}>
            {LANGUES.map((l) => <option key={l} value={l}>{l.toUpperCase()}</option>)}
          </select>
        </div>

        {!etape && (
          <form onSubmit={submit(() => connexion.mutate())}>
            <div className="identite" aria-live="polite">
              {identite?.logo ? <img src={identite.logo} alt={identite.raison_sociale} /> : <div className="badge-entreprise">{(identite?.sigle || identite?.raison_sociale || 'RH').slice(0, 2).toUpperCase()}</div>}
              <div><strong>{identite?.raison_sociale ?? t('connexion.bienvenue')}</strong><div className="muted">{identite ? t('connexion.entrepriseTrouvee') : t('connexion.bienvenueAide')}</div></div>
            </div>
            <h1>{t('connexion.titre')}</h1>
            <Champ label={t('connexion.entreprise')}><input value={entreprise} onChange={(e) => setEntreprise(e.target.value)} placeholder="ex. mon-entreprise" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-describedby="aide-entreprise" /><small id="aide-entreprise" className="muted">{t('connexion.entrepriseAide')}</small></Champ>
            <Champ label={t('connexion.email')}><input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" /></Champ>
            <Champ label={t('connexion.mdp')}><div className="mdp"><input type={voir ? 'text' : 'password'} required value={mdp} onChange={(e) => setMdp(e.target.value)} autoComplete="current-password" /><button type="button" className="oeil" aria-label={voir ? t('connexion.masquer') : t('connexion.afficher')} aria-pressed={voir} onClick={() => setVoir(!voir)}>{voir ? '🙈' : '👁'}</button></div></Champ>
            <MessageErreur erreur={connexion.error} />
            <button className="primary" disabled={connexion.isPending}>{t('connexion.valider')}</button>
          </form>
        )}

        {etape?.etape === '2fa_requise' && (
          <form onSubmit={submit(() => verifier.mutate())}>
            <h1>{t('connexion.titre2fa')}</h1>
            <p className="muted">{t('connexion.aide2fa')}</p>
            <Champ label={t('connexion.code2fa')}><input inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required autoFocus value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" /></Champ>
            <MessageErreur erreur={verifier.error} />
            <button className="primary" disabled={verifier.isPending}>{t('connexion.verifier')}</button>
          </form>
        )}

        {etape?.etape === '2fa_a_configurer' && (
          <form onSubmit={submit(() => confirmer.mutate())}>
            <h1>{t('connexion.config2fa')}</h1>
            <p className="muted">{t('connexion.aideConfig')}</p>
            {!cle ? (
              <button type="button" className="primary" onClick={() => preparer.mutate()} disabled={preparer.isPending}>{t('connexion.preparer')}</button>
            ) : (
              <>
                {qr && <p style={{ textAlign: 'center' }}><img src={qr} alt={t('connexion.qr')} width={220} height={220} /></p>}
                <Champ label={t('connexion.cle')}><div className="mono card">{cle.secret}</div></Champ>
                <Champ label={t('connexion.code2fa')}><input inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" /></Champ>
                <button className="primary" disabled={confirmer.isPending}>{t('connexion.confirmer')}</button>
              </>
            )}
            <MessageErreur erreur={preparer.error ?? confirmer.error} />
          </form>
        )}
      </div>
      </main>
    </div>
  );
}
