import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { get, post, put } from '../api';
import { Champ, Confirmation, Entete, Icone, MessageErreur, Pastille, Vide, dateLocale } from '../ui';
import { ChoixLangueDefaut, ChoixPays, ChoixTheme, DetailPack } from './ChoixVisuels';

const genererMdp = () => {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const v = new Uint32Array(14); crypto.getRandomValues(v);
  return Array.from(v, (x) => a[x % a.length]).join('') + '#' + (v[0] % 90 + 10);
};

/** Assistant d'installation d'une entreprise en 4 étapes (maquette « Installation »). */
function Installation({ onFermer, onCree }: { onFermer: () => void; onCree: (code: string) => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const pays = useQuery({ queryKey: ['pays'], queryFn: () => get<any[]>('/plateforme/pays'), staleTime: Infinity });
  const [etape, setEtape] = useState(0);
  const [voir, setVoir] = useState(false);
  const [f, setF] = useState({ code: '', raison_sociale: '', sigle: '', adresse: '', pays_code: 'CM', langue_defaut: 'fr', theme: 'corporate', admin_email: '', admin_mot_de_passe: genererMdp() });
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const creer = useMutation({
    mutationFn: () => post('/plateforme/entreprises', { ...f, code: f.code.trim().toLowerCase(), sigle: f.sigle || null, adresse: f.adresse || null }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['entreprises'] }); setEtape(4); },
  });
  const etapes = [t('inst.e1'), t('inst.e2'), t('inst.e3'), t('inst.e4')];
  const p = (pays.data ?? []).find((x) => x.code === f.pays_code);
  const suivant = (e: FormEvent) => { e.preventDefault(); if (etape < 3) setEtape(etape + 1); else creer.mutate(); };
  if (etape === 4) {
    return (
      <div className="card">
        <h3>{t('inst.fini', { nom: f.raison_sociale })}</h3>
        <p>{t('inst.finiAide', { code: f.code.toLowerCase(), email: f.admin_email })}</p>
        <p className="note">{t('inst.mdpNote')}</p>
        <div className="row"><button onClick={onFermer}>{t('inst.retourListe')}</button><button className="btn primary" onClick={() => onCree(f.code.toLowerCase())}>{t('inst.ouvrir')}</button></div>
      </div>
    );
  }
  return (
    <form className="pile" onSubmit={suivant}>
      <div className="etapes">{etapes.map((nom, i) => <div key={nom} className={i < etape ? 'fait' : i === etape ? 'courant' : ''}>{i + 1}. {nom}</div>)}</div>
      {etape === 0 && (
        <div className="card">
          <h3>{t('inst.t1')}</h3>
          <div className="grille-form">
            <Champ label={t('ent.raison')}><input required autoFocus value={f.raison_sociale} onChange={set('raison_sociale')} /></Champ>
            <Champ label={t('par.sigle')}><input value={f.sigle} onChange={set('sigle')} /></Champ>
            <Champ label={t('ent.code')}><input required pattern="[a-zA-Z0-9_\-]{2,40}" value={f.code} onChange={set('code')} /><small className="muted">{t('inst.codeAide')}</small></Champ>
            <Champ label={t('ef.adresse')}><input value={f.adresse} onChange={set('adresse')} /></Champ>
          </div>
        </div>
      )}
      {etape === 1 && (
        <>
          <div className="section-titre">{t('inst.pays')}</div>
          <p className="note" style={{ marginTop: -6 }}>{t('inst.paysAide')}</p>
          <ChoixPays pays={pays.data ?? []} valeur={f.pays_code} onChange={(v) => setF({ ...f, pays_code: v })} />
          <DetailPack p={p} />
          <div className="section-titre">{t('inst.langue')}</div>
          <ChoixLangueDefaut valeur={f.langue_defaut} onChange={(v) => setF({ ...f, langue_defaut: v })} />
          <p className="note">{t('inst.langueAide')}</p>
        </>
      )}
      {etape === 2 && (
        <>
          <div className="section-titre">{t('inst.theme')}</div>
          <ChoixTheme valeur={f.theme} onChange={(v) => setF({ ...f, theme: v })} />
          <p className="note">{t('par.themeAide')}</p>
        </>
      )}
      {etape === 3 && (
        <div className="card">
          <h3>{t('inst.t4')}</h3>
          <div className="grille-form">
            <Champ label={t('ent.adminEmail')}><input type="email" required value={f.admin_email} onChange={set('admin_email')} /></Champ>
            <Champ label={t('ent.adminMdp')}>
              <span className="mdp"><input type={voir ? 'text' : 'password'} required minLength={12} value={f.admin_mot_de_passe} onChange={set('admin_mot_de_passe')} autoComplete="new-password" />
                <button type="button" className="oeil" aria-label={t('connexion.voir')} onClick={() => setVoir(!voir)}>{voir ? '🙈' : '👁'}</button></span>
              <small className="muted">{t('inst.mdpAide')}</small>
            </Champ>
          </div>
          <dl className="infos recap">
            <div><dt>{t('ent.raison')}</dt><dd>{f.raison_sociale} ({f.code.toLowerCase()})</dd></div>
            <div><dt>{t('inst.pays')}</dt><dd>{f.pays_code} · {p?.devise}</dd></div>
            <div><dt>{t('inst.langue')}</dt><dd>{f.langue_defaut.toUpperCase()}</dd></div>
            <div><dt>{t('inst.theme')}</dt><dd>{t(`themes.${f.theme}`)}</dd></div>
          </dl>
          <MessageErreur erreur={creer.error} />
        </div>
      )}
      <div className="row entre">
        <button type="button" onClick={() => (etape ? setEtape(etape - 1) : onFermer())}>{etape ? t('app.retour') : t('app.annuler')}</button>
        <button className="btn primary" disabled={creer.isPending}>{etape < 3 ? t('app.continuer') : t('inst.installer')}</button>
      </div>
    </form>
  );
}

export default function Entreprises({ onOuvrir }: { onOuvrir: (code: string) => void }) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const [installer, setInstaller] = useState(false);
  const [suspendre, setSuspendre] = useState<any>(null);
  const liste = useQuery({ queryKey: ['entreprises'], queryFn: () => get<any[]>('/plateforme/entreprises') });
  const changer = useMutation({ mutationFn: ({ id, statut }: { id: string; statut: string }) => put(`/plateforme/entreprises/${id}`, { statut }), onSuccess: () => { setSuspendre(null); void qc.invalidateQueries({ queryKey: ['entreprises'] }); } });
  const ton = (s: string) => (s === 'actif' ? 'vert' : s === 'suspendu' ? 'rouge' : 'bleu');
  if (installer) return (<><Entete titre={t('inst.titre')} sous={t('inst.sousAssistant')} /><Installation onFermer={() => setInstaller(false)} onCree={(c) => { setInstaller(false); onOuvrir(c); }} /></>);
  return (
    <>
      <Entete titre={t('ent.titre')} sous={t('inst.sous')}>
        <button className="btn primary" onClick={() => setInstaller(true)}><Icone nom="plus" />{t('inst.nouvelle')}</button>
      </Entete>
      <div className="card flush">
        <table>
          <thead><tr><th>{t('ent.raison')}</th><th>{t('ent.code')}</th><th>{t('inst.pays')}</th><th>{t('ent.themeDefaut')}</th><th className="droite">{t('nav.employes')}</th><th className="droite">{t('ent.comptes')}</th><th>{t('inst.statut')}</th><th /></tr></thead>
          <tbody>
            {(liste.data ?? []).map((e) => (
              <tr key={e.id}>
                <td><strong>{e.raison_sociale}</strong><br /><small className="muted">{t('ent.creeLe', { d: dateLocale(e.created_at, i18n.language) })}</small></td>
                <td><span className="code">{e.code}</span></td>
                <td>{e.pays_code} · {e.devise} · {e.langue_defaut?.toUpperCase()}</td>
                <td>{t(`themes.${e.theme}`, { defaultValue: e.theme })}</td>
                <td className="droite">{e.nb_employes}</td><td className="droite">{e.nb_utilisateurs}</td>
                <td><Pastille ton={ton(e.statut)}>{t(`ent.statuts.${e.statut}`, { defaultValue: e.statut })}</Pastille></td>
                <td className="droite actions">
                  <button className="mini" onClick={() => onOuvrir(e.code)}>{t('inst.ouvrir')}</button>
                  {e.statut === 'suspendu'
                    ? <button className="mini" onClick={() => changer.mutate({ id: e.id, statut: 'actif' })}>{t('ent.reactiver')}</button>
                    : <button className="mini danger" onClick={() => setSuspendre(e)}>{t('ent.suspendre')}</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {liste.data && liste.data.length === 0 && <Vide>{t('app.aucun')}</Vide>}
      </div>
      <MessageErreur erreur={changer.error} />
      {suspendre && <Confirmation danger message={t('ent.confirmerSuspendre', { nom: suspendre.raison_sociale })} libelleOui={t('ent.suspendre')} onNon={() => setSuspendre(null)} onOui={() => changer.mutate({ id: suspendre.id, statut: 'suspendu' })} />}
    </>
  );
}
