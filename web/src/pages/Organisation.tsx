import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { del, get, post } from '../api';
import { useAuth } from '../auth';
import { Champ, Entete, Icone, MessageErreur, Tableau, libelle } from '../ui';

function Noeud({ n, lang, peutEcrire, onFermer }: { n: any; lang: string; peutEcrire: boolean; onFermer: (id: string) => void }) {
  const { t } = useTranslation();
  return (
    <li>
      <div className={`org-noeud type-${n.type}`}>
        <strong>{libelle(n.libelle, lang)}</strong>
        <small>{n.effectif} · <span className="mono">{n.code}</span></small>
        {peutEcrire && <button className="mini danger" title={t('org.fermer')} aria-label={`${t('org.fermer')} ${n.code}`} onClick={() => onFermer(n.id)}>×</button>}
      </div>
      {n.enfants?.length > 0 && <ul>{n.enfants.map((e: any) => <Noeud key={e.id} n={e} lang={lang} peutEcrire={peutEcrire} onFermer={onFermer} />)}</ul>}
    </li>
  );
}

const aplatir = (arbre: any[], out: any[] = []): any[] => { arbre.forEach((n) => { out.push(n); aplatir(n.enfants ?? [], out); }); return out; };

export default function Organisation() {
  const { t, i18n } = useTranslation();
  const { peut } = useAuth();
  const ecrire = peut('organisation', 'ecriture');
  const qc = useQueryClient();
  const inval = () => qc.invalidateQueries();
  const [ouvert, setOuvert] = useState<'' | 'unite' | 'etab' | 'emploi'>('');
  const arbre = useQuery({ queryKey: ['arbre'], queryFn: () => get<any[]>('/organisation/arbre') });
  const etabs = useQuery({ queryKey: ['etabs'], queryFn: () => get<any[]>('/organisation/etablissements') });
  const emplois = useQuery({ queryKey: ['emplois'], queryFn: () => get<any[]>('/organisation/emplois') });

  const [u, setU] = useState({ type: 'direction', code: '', libelle: '', parent_id: '', date_debut: new Date().toISOString().slice(0, 10) });
  const creerU = useMutation({
    mutationFn: () => post('/organisation/unites', { type: u.type, code: u.code, libelle: { [i18n.language]: u.libelle, fr: u.libelle }, parent_id: u.parent_id || null, date_debut: u.date_debut }),
    onSuccess: () => { void inval(); setU({ ...u, code: '', libelle: '' }); setOuvert(''); },
  });
  const fermer = useMutation({ mutationFn: (id: string) => post(`/organisation/unites/${id}/fermer`), onSuccess: inval });

  const [e, setE] = useState({ nom: '', ville: '', n_employeur_cnps: '' });
  const creerE = useMutation({ mutationFn: () => post('/organisation/etablissements', e), onSuccess: () => { void inval(); setE({ nom: '', ville: '', n_employeur_cnps: '' }); setOuvert(''); } });
  const supprE = useMutation({ mutationFn: (id: string) => del(`/organisation/etablissements/${id}`), onSuccess: inval });

  const [j, setJ] = useState({ code: '', intitule: '', categorie: '', echelon: '', salaire_minimum: '' });
  const creerJ = useMutation({
    mutationFn: () => post('/organisation/emplois', { code: j.code, intitule: { fr: j.intitule, [i18n.language]: j.intitule }, categorie: j.categorie || null, echelon: j.echelon || null, salaire_minimum: j.salaire_minimum || null }),
    onSuccess: () => { void inval(); setJ({ code: '', intitule: '', categorie: '', echelon: '', salaire_minimum: '' }); setOuvert(''); },
  });
  const supprJ = useMutation({ mutationFn: (id: string) => del(`/organisation/emplois/${id}`), onSuccess: inval });

  const sub = (f: () => void) => (ev: FormEvent) => { ev.preventDefault(); f(); };
  const lang = i18n.language;
  const basculer = (k: 'unite' | 'etab' | 'emploi') => setOuvert(ouvert === k ? '' : k);
  const total = (arbre.data ?? []).reduce((a, n) => a + (n.effectif ?? 0), 0);
  return (
    <>
      <Entete titre={t('org2.titre')} sous={t('org2.sous')}>
        <span className="btn sec disabled" aria-disabled="true">{t('org2.importer')}</span>
        {ecrire && <button className="btn primary" onClick={() => basculer('unite')}><Icone nom="plus" />{t('org2.ajouter')}</button>}
      </Entete>

      {ecrire && ouvert === 'unite' && (
        <form className="card" onSubmit={sub(() => creerU.mutate())}>
          <h3>{t('org.nouvelle')}</h3>
          <div className="row">
            <Champ label={t('org.type')}><select value={u.type} onChange={(x) => setU({ ...u, type: x.target.value })}>{['direction', 'departement', 'service', 'equipe'].map((k) => <option key={k} value={k}>{t(`org.types.${k}`)}</option>)}</select></Champ>
            <Champ label={t('org.code')}><input required value={u.code} onChange={(x) => setU({ ...u, code: x.target.value })} /></Champ>
            <Champ label={t('org.libelle')}><input required value={u.libelle} onChange={(x) => setU({ ...u, libelle: x.target.value })} /></Champ>
            <Champ label={t('org.parent')}>
              <select value={u.parent_id} onChange={(x) => setU({ ...u, parent_id: x.target.value })}>
                <option value="">{t('org.racine')}</option>
                {aplatir(arbre.data ?? []).map((n) => <option key={n.id} value={n.id}>{n.code} {libelle(n.libelle, lang)}</option>)}
              </select>
            </Champ>
            <Champ label={t('org.debut')}><input type="date" required value={u.date_debut} onChange={(x) => setU({ ...u, date_debut: x.target.value })} /></Champ>
          </div>
          <MessageErreur erreur={creerU.error ?? fermer.error} />
          <p><button className="primary" disabled={creerU.isPending}>{t('app.creer')}</button></p>
        </form>
      )}

      <div className="card tree">
        <h3>{t('org2.chart', { n: total })}</h3>
        {arbre.data?.length ? <ul className="orgchart">{arbre.data.map((n) => <Noeud key={n.id} n={n} lang={lang} peutEcrire={ecrire} onFermer={(id) => fermer.mutate(id)} />)}</ul> : <span className="muted">{t('app.aucun')}</span>}
        {fermer.error && <MessageErreur erreur={fermer.error} />}
      </div>

      <div className="g2 egal">
        <div className="card flush">
          <h3 style={{ padding: '16px 16px 0' }}>{t('org2.etab')}{ecrire && <button className="mini" onClick={() => basculer('etab')}>{t('org2.ajouterEtab')}</button>}</h3>
          {ecrire && ouvert === 'etab' && (
            <form className="inline-form" onSubmit={sub(() => creerE.mutate())}>
              <div className="row">
                <Champ label={t('org.nom')}><input required value={e.nom} onChange={(x) => setE({ ...e, nom: x.target.value })} /></Champ>
                <Champ label={t('org.ville')}><input value={e.ville} onChange={(x) => setE({ ...e, ville: x.target.value })} /></Champ>
                <Champ label={t('org.cnps')}><input value={e.n_employeur_cnps} onChange={(x) => setE({ ...e, n_employeur_cnps: x.target.value })} /></Champ>
                <button className="primary" disabled={creerE.isPending}>{t('app.creer')}</button>
              </div>
              <MessageErreur erreur={creerE.error} />
            </form>
          )}
          <Tableau>
            <thead><tr><th>{t('org.nom')}</th><th>{t('org.ville')}</th><th>{t('org2.cnps')}</th>{ecrire && <th />}</tr></thead>
            <tbody>{(etabs.data ?? []).map((x) => <tr key={x.id}><td>{x.nom}</td><td>{x.ville}</td><td className="mono">{x.n_employeur_cnps}</td>{ecrire && <td><button className="mini danger" aria-label={`${t('app.annuler')} ${x.nom}`} onClick={() => supprE.mutate(x.id)}>×</button></td>}</tr>)}</tbody>
          </Tableau>
        </div>
        <div className="card flush">
          <h3 style={{ padding: '16px 16px 0' }}>{t('org2.emplois')}{ecrire && <button className="mini" onClick={() => basculer('emploi')}>{t('org2.ajouterEmploi')}</button>}</h3>
          {ecrire && ouvert === 'emploi' && (
            <form className="inline-form" onSubmit={sub(() => creerJ.mutate())}>
              <div className="row">
                <Champ label={t('org.code')}><input required value={j.code} onChange={(x) => setJ({ ...j, code: x.target.value })} /></Champ>
                <Champ label={t('org.intitule')}><input required value={j.intitule} onChange={(x) => setJ({ ...j, intitule: x.target.value })} /></Champ>
                <Champ label={t('org.categorie')}><input value={j.categorie} onChange={(x) => setJ({ ...j, categorie: x.target.value })} /></Champ>
                <Champ label={t('org.echelon')}><input value={j.echelon} onChange={(x) => setJ({ ...j, echelon: x.target.value })} /></Champ>
                <button className="primary" disabled={creerJ.isPending}>{t('app.creer')}</button>
              </div>
              <MessageErreur erreur={creerJ.error} />
            </form>
          )}
          <Tableau>
            <thead><tr><th>{t('org.code')}</th><th>{t('org.intitule')}</th><th>{t('org.categorie')}</th>{ecrire && <th />}</tr></thead>
            <tbody>{(emplois.data ?? []).map((x) => <tr key={x.id}><td><span className="code">{x.code}</span></td><td>{libelle(x.intitule, lang)}</td><td>{x.categorie}{x.echelon ? ` · ${x.echelon}` : ''}</td>{ecrire && <td><button className="mini danger" aria-label={`${t('app.annuler')} ${x.code}`} onClick={() => supprJ.mutate(x.id)}>×</button></td>}</tr>)}</tbody>
          </Tableau>
        </div>
      </div>
      <p className="note">{t('org2.autres')}</p>
    </>
  );
}
