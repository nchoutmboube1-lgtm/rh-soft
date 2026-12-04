import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { del, envoyerFichier, get, put } from '../api';
import { useAuth } from '../auth';
import { Champ, Entete, Icone, MessageErreur } from '../ui';
import { appliquer, modeCourant, type Theme } from '../theme';
import { ChoixLangueDefaut, ChoixPays, ChoixTheme, DetailPack } from './ChoixVisuels';

/** Paramètres de l'entreprise : identité, logo, langue et thème par défaut. Le pays est fixé à l'installation. */
export default function Parametres() {
  const { t } = useTranslation();
  const { peut } = useAuth();
  const qc = useQueryClient();
  const ecrire = peut('parametres', 'ecriture');
  const ent = useQuery({ queryKey: ['entreprise'], queryFn: () => get<any>('/entreprise') });
  const pays = useQuery({ queryKey: ['pays'], queryFn: () => get<any[]>('/plateforme/pays'), staleTime: Infinity });
  const [f, setF] = useState<any>(null);
  const [ok, setOk] = useState(false);
  const fichier = useRef<HTMLInputElement>(null);
  useEffect(() => { if (ent.data && !f) setF({ raison_sociale: ent.data.raison_sociale ?? '', sigle: ent.data.sigle ?? '', adresse: ent.data.adresse ?? '', n_contribuable: ent.data.n_contribuable ?? '', langue_defaut: ent.data.langue_defaut, theme: ent.data.theme }); }, [ent.data, f]);
  const rafraichir = () => { void qc.invalidateQueries({ queryKey: ['entreprise'] }); void qc.invalidateQueries({ queryKey: ['moi'] }); };
  const enregistrer = useMutation({
    mutationFn: () => put('/entreprise', f),
    onSuccess: () => { rafraichir(); setOk(true); setTimeout(() => setOk(false), 3000); try { localStorage.removeItem('theme_perso'); } catch { /* */ } appliquer(f.theme as Theme, modeCourant()); },
  });
  const logo = useMutation({ mutationFn: (fi: File) => envoyerFichier('/entreprise/logo', 'logo', fi), onSuccess: rafraichir });
  const retirerLogo = useMutation({ mutationFn: () => del('/entreprise/logo'), onSuccess: rafraichir });
  if (!ent.data || !f) return <p>{t('app.chargement')}</p>;
  const e = ent.data;
  const set = (k: string) => (ev: any) => setF({ ...f, [k]: ev.target.value });
  const paysEnt = (pays.data ?? []).find((p) => p.code === e.pays_code);
  return (
    <form onSubmit={(ev: FormEvent) => { ev.preventDefault(); enregistrer.mutate(); }} className="pile">
      <Entete titre={t('par.titre')} sous={t('par.sous')}>
        {ecrire && <button className="btn primary" disabled={enregistrer.isPending}><Icone nom="check" />{t('app.enregistrer')}</button>}
      </Entete>
      {ok && <div className="succes" role="status">{t('par.enregistre')}</div>}
      <MessageErreur erreur={enregistrer.error} />
      <div className="g2">
        <div className="card">
          <h3>{t('par.identite')}</h3>
          <div className="grille-form">
            <Champ label={t('ent.raison')}><input required disabled={!ecrire} value={f.raison_sociale} onChange={set('raison_sociale')} /></Champ>
            <Champ label={t('par.sigle')}><input disabled={!ecrire} value={f.sigle} onChange={set('sigle')} /></Champ>
            <Champ label={t('par.contribuable')}><input disabled={!ecrire} value={f.n_contribuable} onChange={set('n_contribuable')} /></Champ>
            <Champ label={t('par.code')}><input disabled value={e.code} /></Champ>
            <div className="pleine"><Champ label={t('ef.adresse')}><textarea rows={2} disabled={!ecrire} value={f.adresse} onChange={set('adresse')} /></Champ></div>
          </div>
        </div>
        <div className="card">
          <h3>{t('par.logo')}</h3>
          <div className="logo-zone">
            <div className="logo-apercu">{e.logo ? <img src={e.logo} alt={t('par.logo')} /> : (e.sigle || e.raison_sociale).slice(0, 2).toUpperCase()}</div>
            <div>
              <p className="muted" style={{ marginTop: 0 }}>{t('par.logoAide')}</p>
              {ecrire && (
                <div className="row">
                  <input ref={fichier} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(ev) => { const fi = ev.target.files?.[0]; if (fi) logo.mutate(fi); ev.target.value = ''; }} />
                  <button type="button" onClick={() => fichier.current?.click()} disabled={logo.isPending}><Icone nom="upload" taille={16} />{e.logo ? t('par.remplacer') : t('par.televerser')}</button>
                  {e.logo && <button type="button" className="danger" onClick={() => retirerLogo.mutate()}><Icone nom="trash" taille={16} />{t('par.retirer')}</button>}
                </div>
              )}
              <MessageErreur erreur={logo.error ?? retirerLogo.error} />
            </div>
          </div>
        </div>
      </div>
      <div className="section-titre">{t('inst.pays')}</div>
      <ChoixPays pays={pays.data ?? []} valeur={e.pays_code} lecture />
      <p className="note">{t('inst.paysAide')}</p>
      <DetailPack p={paysEnt} />
      <div className="section-titre">{t('inst.langue')}</div>
      <ChoixLangueDefaut valeur={f.langue_defaut} onChange={(v) => ecrire && setF({ ...f, langue_defaut: v })} />
      <p className="note">{t('inst.langueAide')}</p>
      <div className="section-titre">{t('inst.theme')}</div>
      <ChoixTheme valeur={f.theme} onChange={(v) => ecrire && setF({ ...f, theme: v })} />
      <p className="note">{t('par.themeAide')}</p>
    </form>
  );
}
