import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { get, post } from '../api';
import { useAuth } from '../auth';
import { Avatar, Champ, Icone, MessageErreur, Pastille, Tableau, argent, dateLocale, libelle } from '../ui';

function Contrats({ employeId, sorti }: { employeId: string; sorti: boolean }) {
  const { t, i18n } = useTranslation();
  const { peut } = useAuth();
  const qc = useQueryClient();
  const ecrire = peut('contrats', 'ecriture');
  const liste = useQuery({ queryKey: ['contrats', employeId], queryFn: () => get<any[]>(`/employes/${employeId}/contrats`) });
  const inval = () => qc.invalidateQueries({ queryKey: ['contrats', employeId] });
  const vide = { type: 'CDI', date_debut: new Date().toISOString().slice(0, 10), date_fin: '', fin_essai: '', salaire_base: '' };
  const [f, setF] = useState(vide);
  const creer = useMutation({
    mutationFn: () => post(`/employes/${employeId}/contrats`, { ...f, date_fin: f.date_fin || null, fin_essai: f.fin_essai || null }),
    onSuccess: () => { void inval(); setF(vide); },
  });
  const activer = useMutation({ mutationFn: (id: string) => post(`/contrats/${id}/activer`), onSuccess: inval });
  const [av, setAv] = useState<{ id: string; objet: string; effet: string; salaire: string } | null>(null);
  const avenant = useMutation({
    mutationFn: () => post(`/contrats/${av!.id}/avenants`, { objet: av!.objet, date_effet: av!.effet, modifications: { salaire_base: Number(av!.salaire) } }),
    onSuccess: () => { void inval(); setAv(null); },
  });
  const actif = (liste.data ?? []).find((c) => c.statut === 'actif');
  const detail = useQuery({ queryKey: ['contrat', actif?.id, actif?.updated_at], queryFn: () => get<any>(`/contrats/${actif!.id}`), enabled: !!actif });
  const fmtChamp = (k: string, v: any) => (v === null || v === undefined ? '∅' : k === 'salaire_base' ? argent(v, i18n.language) : String(v));
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const sub = (fn: () => void) => (e: FormEvent) => { e.preventDefault(); fn(); };

  return (
    <>
      {ecrire && !sorti && (
        <form className="card" onSubmit={sub(() => creer.mutate())}>
          <h3>{t('ctr.nouveau')}</h3>
          <div className="row">
            <Champ label={t('ctr.type')}><select value={f.type} onChange={set('type')}>{['CDI', 'CDD', 'essai', 'stage'].map((k) => <option key={k} value={k}>{t(`ctr.types.${k}`)}</option>)}</select></Champ>
            <Champ label={t('ctr.debut')}><input type="date" required value={f.date_debut} onChange={set('date_debut')} /></Champ>
            <Champ label={t('ctr.fin')}><input type="date" value={f.date_fin} onChange={set('date_fin')} /></Champ>
            <Champ label={t('ctr.finEssai')}><input type="date" value={f.fin_essai} onChange={set('fin_essai')} /></Champ>
            {peut('remuneration', 'ecriture') || peut('contrats', 'ecriture') ? <Champ label={t('ctr.salaire')}><input type="number" min={0} required value={f.salaire_base} onChange={set('salaire_base')} /></Champ> : null}
          </div>
          <MessageErreur erreur={creer.error ?? activer.error} />
          <p><button className="primary" disabled={creer.isPending}>{t('app.creer')}</button></p>
        </form>
      )}
      <div className="card flush"><Tableau>
        <thead><tr><th>{t('ctr.type')}</th><th>{t('ctr.debut')}</th><th>{t('ctr.fin')}</th><th>{t('ctr.finEssai')}</th><th>{t('ctr.salaire')}</th><th>{t('ctr.statut')}</th>{ecrire && <th>{t('app.actions')}</th>}</tr></thead>
        <tbody>
          {(liste.data ?? []).map((c) => (
            <tr key={c.id}>
              <td>{t(`ctr.types.${c.type}`)}</td><td>{dateLocale(c.date_debut, i18n.language)}</td><td>{dateLocale(c.date_fin, i18n.language)}</td><td>{dateLocale(c.fin_essai, i18n.language)}</td>
              <td>{c.salaire_base !== undefined ? argent(c.salaire_base, i18n.language) : '—'}</td>
              <td><span className={`badge ${c.statut}`}>{t(`ctr.statuts.${c.statut}`)}</span></td>
              {ecrire && <td>
                {c.statut === 'brouillon' && <button onClick={() => activer.mutate(c.id)}>{t('ctr.activer')}</button>}
                {c.statut === 'actif' && <button onClick={() => setAv({ id: c.id, objet: '', effet: new Date().toISOString().slice(0, 10), salaire: '' })}>{t('ctr.avenant')}</button>}
              </td>}
            </tr>
          ))}
          {liste.data && liste.data.length === 0 && <tr><td colSpan={7} className="muted">{t('app.aucun')}</td></tr>}
        </tbody>
      </Tableau></div>
      {actif && (
        <div className="g2" style={{ marginTop: 16 }}>
          <div className="card">
            <h3>{t('ctr2.enVigueur')}<Pastille ton="vert">{t(`ctr.types.${actif.type}`)} · {t('ctr.statuts.actif')}</Pastille></h3>
            <dl className="infos">
              <div><dt>{t('ctr2.type')}</dt><dd>{t(`ctr.types.${actif.type}`)}</dd></div>
              <div><dt>{t('ctr2.depuis')}</dt><dd>{dateLocale(actif.date_debut, i18n.language)}</dd></div>
              {actif.salaire_base !== undefined && <div><dt>{t('ctr2.salaire')}</dt><dd className="mono">{argent(actif.salaire_base, i18n.language)}</dd></div>}
              <div><dt>{t('ctr2.temps')}</dt><dd>{t('ctr2.tempsVal', { h: Number(actif.temps_travail_hebdo ?? 40) })}</dd></div>
              {actif.categorie && <div><dt>{t('ctr2.categorie')}</dt><dd>{t('ctr2.cat', { c: actif.categorie, e: actif.echelon ?? '—' })}</dd></div>}
            </dl>
          </div>
          <div className="card">
            <h3>{t('ctr2.echeances')}</h3>
            {!actif.fin_essai && !actif.date_fin && <p className="muted">{t('ctr2.aucuneEcheance')}</p>}
            {actif.fin_essai && <div className="evt"><Pastille ton="vert">{dateLocale(actif.fin_essai, i18n.language)}</Pastille><strong>{t('ctr2.essaiFin')}</strong></div>}
            {actif.date_fin && <div className="evt"><Pastille ton="ambre">{dateLocale(actif.date_fin, i18n.language)}</Pastille><strong>{t('ctr2.finCdd')}</strong></div>}
            <p><span className="btn sec disabled" aria-disabled="true"><Icone nom="download" />{t('ctr2.pdf')}</span></p>
          </div>
        </div>
      )}
      {actif && (
        <div className="card flush" style={{ marginTop: 16 }}>
          <h3 style={{ padding: '16px 16px 0' }}>{t('ctr2.avenants')}</h3>
          <table>
            <thead><tr><th>{t('ctr2.n')}</th><th>{t('ctr2.date')}</th><th>{t('ctr2.objet')}</th><th>{t('ctr2.changement')}</th></tr></thead>
            <tbody>
              {(detail.data?.avenants ?? []).map((a: any, i: number, tous: any[]) => (
                <tr key={a.id}>
                  <td>{tous.length - i}</td><td>{dateLocale(a.date_effet, i18n.language)}</td><td>{a.objet}</td>
                  <td className="mono">{Object.keys(a.apres ?? {}).map((k) => (
                    <div key={k}><del>{fmtChamp(k, a.avant?.[k])}</del> → <ins>{fmtChamp(k, a.apres[k])}</ins></div>
                  ))}</td>
                </tr>
              ))}
              {detail.data && (detail.data.avenants ?? []).length === 0 && <tr><td colSpan={4} className="muted">{t('app.aucun')}</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      {av && (
        <form className="card" style={{ marginTop: 16 }} onSubmit={sub(() => avenant.mutate())}>
          <h2 style={{ marginTop: 0 }}>{t('ctr.avenant')}</h2>
          <div className="row">
            <Champ label={t('ctr.objet')}><input required value={av.objet} onChange={(e) => setAv({ ...av, objet: e.target.value })} /></Champ>
            <Champ label={t('ctr.effet')}><input type="date" required value={av.effet} onChange={(e) => setAv({ ...av, effet: e.target.value })} /></Champ>
            <Champ label={t('ctr.salaire')}><input type="number" min={0} required value={av.salaire} onChange={(e) => setAv({ ...av, salaire: e.target.value })} /></Champ>
          </div>
          <MessageErreur erreur={avenant.error} />
          <p className="row"><button className="primary" disabled={avenant.isPending}>{t('app.enregistrer')}</button><button type="button" onClick={() => setAv(null)}>{t('app.annuler')}</button></p>
        </form>
      )}
    </>
  );
}

type Onglet = 'identite' | 'contrats' | 'parcours' | 'conges' | 'paie' | 'documents' | 'cv' | 'feuilles';
const ONGLETS_BIENTOT: Onglet[] = ['conges', 'paie', 'documents', 'cv', 'feuilles'];

export default function EmployeFiche() {
  const { id = '' } = useParams();
  const { t, i18n } = useTranslation();
  const { peut } = useAuth();
  const qc = useQueryClient();
  const lang = i18n.language;
  const [onglet, setOnglet] = useState<Onglet>('identite');
  const emp = useQuery({ queryKey: ['employe', id], queryFn: () => get(`/employes/${id}`) });
  const parcours = useQuery({ queryKey: ['parcours', id], queryFn: () => get<any[]>(`/employes/${id}/parcours`) });
  const [sortie, setSortie] = useState<{ date_sortie: string; motif_sortie: string } | null>(null);
  const sortir = useMutation({
    mutationFn: () => post(`/employes/${id}/sortie`, sortie),
    onSuccess: () => { setSortie(null); void qc.invalidateQueries(); },
  });
  const e = emp.data;
  if (!e) return <p>{t('app.chargement')}</p>;
  const c = e.contrat;
  const sousTitre = [libelle(e.emploi?.intitule, lang), libelle(e.direction?.libelle ?? e.unite?.libelle, lang), e.etablissement?.ville].filter(Boolean).join(' · ');
  const info = (cle: string, v: any, mono = false) => <div><dt>{t(cle)}</dt><dd className={mono ? 'mono' : undefined}>{v ?? '—'}</dd></div>;
  const onglets: [Onglet, string][] = [
    ['identite', t('fiche.identite')],
    ...(peut('contrats') ? ([['contrats', t('emp.contrats')]] as [Onglet, string][]) : []),
    ['parcours', t('emp.parcours')],
    ...ONGLETS_BIENTOT.map((o) => [o, t(`fiche.${o}`)] as [Onglet, string]),
  ];
  const evenement = (p: any) => {
    const base = t(`emp.evenements.${p.evenement}`);
    return base;
  };
  return (
    <>
      <p><Link to="/employes">← {t('app.retour')}</Link></p>
      <div className="card fiche-entete">
        <Avatar nom={e.nom} prenoms={e.prenoms} grand />
        <div className="fiche-id">
          <h1>{e.prenoms} {e.nom}</h1>
          <p className="muted">{sousTitre}</p>
          <div className="badges">
            {c && <Pastille ton={c.type === 'CDI' ? 'vert' : 'ambre'}>{t(`ctr.types.${c.type}`)}</Pastille>}
            {e.emploi?.categorie && <Pastille ton="bleu">{t('ctr2.cat', { c: e.emploi.categorie, e: e.emploi.echelon ?? '—' })}</Pastille>}
            <span className="mono">{e.matricule}</span>
            <Pastille ton={e.statut === 'actif' ? 'vert' : e.statut === 'suspendu' ? 'bleu' : 'gris'}>{t(`emp.statuts.${e.statut}`)}</Pastille>
          </div>
        </div>
        <div className="head-actions">
          {peut('contrats', 'ecriture') && e.statut !== 'sorti' && <button className="btn primary" onClick={() => setOnglet('contrats')}>{t('fiche.nouvelAvenant')}</button>}
        </div>
      </div>
      <div className="tabs" role="tablist">
        {onglets.map(([o, nom]) => (
          <button key={o} role="tab" aria-selected={onglet === o} className={(onglet === o ? 'actif' : '') + (ONGLETS_BIENTOT.includes(o) ? ' bientot' : '')} onClick={() => setOnglet(o)}>
            {nom}{ONGLETS_BIENTOT.includes(o) && <span className="tag">{t('fiche.bientot')}</span>}
          </button>
        ))}
      </div>
      {onglet === 'identite' && (
        <div className="g2">
          <div className="card">
            <h3>{t('fiche.infos')}</h3>
            <dl className="infos">
              {info('fiche.naissance', e.date_naissance ? dateLocale(e.date_naissance, lang) : null)}
              {info('fiche.famille', e.situation_familiale ? `${t(`fiche.sit.${e.situation_familiale}`)}${e.nb_enfants ? ', ' + t('fiche.enfants', { n: e.nb_enfants }) : ''}` : null)}
              {info('emp.telephone', e.telephone, true)}
              {info('emp.email', e.email)}
              {e.n_cnps !== undefined && info('emp.cnps', e.n_cnps, true)}
              {e.niu !== undefined && info('emp.niu', e.niu, true)}
              {e.rib !== undefined && info('fiche.banque', e.rib, true)}
              {info('fiche.manager', e.manager?.nom)}
              {info('emp.dateEmbauche', dateLocale(e.date_embauche, lang))}
              {info('fiche.etab', e.etablissement ? `${e.etablissement.nom}, ${e.etablissement.ville ?? ''}` : null)}
            </dl>
            {peut('employes', 'ecriture') && e.statut !== 'sorti' && (
              sortie ? (
                <form className="card" onSubmit={(ev: FormEvent) => { ev.preventDefault(); sortir.mutate(); }}>
                  <div className="row">
                    <Champ label={t('emp.dateSortie')}><input type="date" required value={sortie.date_sortie} onChange={(x) => setSortie({ ...sortie, date_sortie: x.target.value })} /></Champ>
                    <Champ label={t('emp.motif')}><input required value={sortie.motif_sortie} onChange={(x) => setSortie({ ...sortie, motif_sortie: x.target.value })} /></Champ>
                    <button className="danger" disabled={sortir.isPending}>{t('app.enregistrer')}</button>
                    <button type="button" onClick={() => setSortie(null)}>{t('app.annuler')}</button>
                  </div>
                  <MessageErreur erreur={sortir.error} />
                </form>
              ) : <button className="danger" onClick={() => setSortie({ date_sortie: new Date().toISOString().slice(0, 10), motif_sortie: '' })}>{t('emp.sortie')}</button>
            )}
          </div>
          <div className="card">
            <h3>{t('emp.parcours')}</h3>
            <ol className="frise">
              {(parcours.data ?? []).slice().reverse().map((p) => (
                <li key={p.id}><strong>{evenement(p)}</strong><span className="muted">{t('fiche.depuis', { d: dateLocale(p.date_effet, lang) })}</span></li>
              ))}
            </ol>
          </div>
        </div>
      )}
      {onglet === 'parcours' && (
        <div className="card flush">
          <Tableau>
            <thead><tr><th>{t('ctr.effet')}</th><th>{t('audit.action')}</th></tr></thead>
            <tbody>{(parcours.data ?? []).map((p) => <tr key={p.id}><td>{dateLocale(p.date_effet, lang)}</td><td>{evenement(p)}</td></tr>)}</tbody>
          </Tableau>
        </div>
      )}
      {onglet === 'contrats' && <Contrats employeId={id} sorti={e.statut === 'sorti'} />}
      {ONGLETS_BIENTOT.includes(onglet) && (
        <div className="card bientot">
          <h3>{t(`fiche.${onglet}`)}</h3>
          <p className="muted">{t('bt.aide', { n: ({ conges: 7, paie: 8, documents: 6, cv: 6, feuilles: 7 } as Record<string, number>)[onglet] })}</p>
        </div>
      )}
    </>
  );
}
