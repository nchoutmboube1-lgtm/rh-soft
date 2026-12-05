import { ListeConges, TON_STATUT } from './Conges';
import { nombre } from '../temps';
import { montant, nomMois } from '../paie';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { get, post } from '../api';
import { useAuth } from '../auth';
import { Avatar, Champ, Confirmation, Icone, MessageErreur, Modale, Pastille, Tableau, Vide, argent, dateLocale, libelle } from '../ui';
import EmployeForm from './EmployeForm';
import NouveauContrat from './NouveauContrat';
import { DossierDocuments } from './Documents';
import { CvEmploye } from './Cv';

function OngletContrats({ employeId, sorti, devise }: { employeId: string; sorti: boolean; devise: string }) {
  const { t, i18n } = useTranslation();
  const { peut } = useAuth();
  const qc = useQueryClient();
  const lang = i18n.language;
  const ecrire = peut('contrats', 'ecriture');
  const [nouveau, setNouveau] = useState(false);
  const liste = useQuery({ queryKey: ['contrats', employeId], queryFn: () => get<any[]>(`/employes/${employeId}/contrats`) });
  const activer = useMutation({ mutationFn: (id: string) => post(`/contrats/${id}/activer`), onSuccess: () => qc.invalidateQueries() });
  const ton = (s: string) => (s === 'actif' ? 'vert' : s === 'brouillon' ? 'bleu' : 'gris');
  return (
    <div className="card flush">
      <h3>{t('emp.contrats')}{ecrire && !sorti && <button className="mini" onClick={() => setNouveau(true)}><Icone nom="plus" taille={14} />{t('ctr.nouveau')}</button>}</h3>
      <Tableau>
        <thead><tr><th>{t('ctr.type')}</th><th>{t('ctr.debut')}</th><th>{t('ctr.fin')}</th><th>{t('ctr.finEssai')}</th><th>{t('ctr.salaire')}</th><th>{t('ctr.statut')}</th><th /></tr></thead>
        <tbody>
          {(liste.data ?? []).map((c) => (
            <tr key={c.id}>
              <td><Link to={`/contrats/${c.id}`}>{t(`ctr.types.${c.type}`)}</Link></td>
              <td>{dateLocale(c.date_debut, lang)}</td><td>{dateLocale(c.date_fin, lang) || '—'}</td><td>{dateLocale(c.fin_essai, lang) || '—'}</td>
              <td className="mono">{c.salaire_base !== undefined ? argent(c.salaire_base, lang, devise) : '—'}</td>
              <td><Pastille ton={ton(c.statut)}>{t(`ctr.statuts.${c.statut}`)}</Pastille></td>
              <td className="droite">
                {ecrire && c.statut === 'brouillon' && <button className="mini" onClick={() => activer.mutate(c.id)}>{t('ctr.activer')}</button>}
                <Link to={`/contrats/${c.id}`} className="mini btn sec">{t('ct3.ouvrir')}</Link>
              </td>
            </tr>
          ))}
        </tbody>
      </Tableau>
      {liste.data && liste.data.length === 0 && <Vide>{t('ctr2.aucunContrat')}</Vide>}
      <div style={{ padding: '0 16px' }}><MessageErreur erreur={activer.error} /></div>
      {nouveau && <NouveauContrat employeId={employeId} onFermer={() => setNouveau(false)} />}
    </div>
  );
}

type Onglet = 'identite' | 'contrats' | 'parcours' | 'conges' | 'paie' | 'documents' | 'cv' | 'feuilles';
const ONGLETS_BIENTOT: Onglet[] = [];
const LIVRAISON: Record<string, number> = { paie: 8 };

function OngletPaie({ employeId }: { employeId: string }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const navigate = useNavigate();
  const q = useQuery({ queryKey: ['bulletins-employe', employeId], queryFn: () => get<any[]>(`/paie/employes/${employeId}/bulletins`) });
  return (
    <div className="card flush">
      <h3 style={{ padding: '14px 16px 0' }}>{t('pa.historique')}</h3>
      {q.data && q.data.length === 0 ? <Vide>{t('pa.aucunBulletinEmploye')}</Vide> : (
        <div className="tablewrap"><table>
          <thead><tr><th>{t('pa.periode')}</th><th className="n">{t('pa.brut')}</th><th className="n">{t('pa.net')}</th><th>{t('pa.statut')}</th><th /></tr></thead>
          <tbody>{(q.data ?? []).map((b) => (
            <tr key={b.id} className="cliquable" onClick={() => navigate(`/bulletins/${b.id}`)}>
              <td>{nomMois(b.periode, lang)}</td><td className="n">{montant(b.brut, lang)}</td><td className="n"><b>{montant(b.net, lang)}</b></td>
              <td><Pastille ton={b.statut === 'cloturee' ? 'vert' : 'ambre'}>{t(`pa.statuts.${b.statut}`)}</Pastille></td><td><button className="sm sec">{t('pa.voir')}</button></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      <div style={{ padding: '0 16px' }}><MessageErreur erreur={q.error} /></div>
    </div>
  );
}

function OngletConges({ employeId }: { employeId: string }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const s = useQuery({ queryKey: ['conge-solde', employeId], queryFn: () => get<any>(`/conges/solde?employe_id=${employeId}`) });
  const n = (v: number) => `${nombre(v, lang)} ${t('cg.j')}`;
  return (
    <>
      {s.data && (
        <div className="g4">
          <div className="card kpi"><div className="t">{t('pr.acquis')} {s.data.annee}</div><b>{n(s.data.acquis)}</b><small>{s.data.dont_anciennete ? t('cg.dontAnciennete', { n: nombre(s.data.dont_anciennete, lang) }) : t('cg.moisService', { n: s.data.mois_service })}</small></div>
          <div className="card kpi"><div className="t">{t('pr.pris')}</div><b>{n(s.data.pris)}</b><small>{t('cg.enAttenteN', { n: nombre(s.data.en_attente, lang) })}</small></div>
          <div className="card kpi"><div className="t">{t('pr.solde')}</div><b>{n(s.data.solde)}</b><small>{t('cg.disponibleN', { n: nombre(s.data.disponible, lang) })}</small></div>
          <div className="card kpi"><div className="t">{t('cg.report')}</div><b>{n(s.data.report)}</b><small>{t('cg.ajustementN', { n: nombre(s.data.ajustement, lang) })}</small></div>
        </div>
      )}
      <ListeConges employeId={employeId} titre={t('fiche.conges')} />
      <p><Link className="btn sec" to={`/conges?employe=${employeId}`}>{t('cg.titre')}</Link></p>
    </>
  );
}

function OngletFeuilles({ employeId }: { employeId: string }) {
  const { t, i18n } = useTranslation();
  const q = useQuery({ queryKey: ['feuilles', 'emp', employeId], queryFn: () => get<any[]>(`/temps/feuilles?employe_id=${employeId}`) });
  return (
    <div className="card flush">
      {(q.data ?? []).length === 0 ? <div style={{ padding: 16 }}><Vide>{t('ft.aucuneFeuille')}</Vide></div> : (
        <Tableau>
          <thead><tr><th>{t('ft.semaine')}</th><th>{t('ft.total')}</th><th>{t('ft.heuresSup')}</th><th>{t('cg.statut')}</th></tr></thead>
          <tbody>{(q.data ?? []).map((f) => (
            <tr key={f.id}>
              <td><Link to={`/feuilles-de-temps?employe=${employeId}&semaine=${f.semaine}`}>{t('ft.semaineDuCourt', { date: dateLocale(f.semaine, i18n.language) })}</Link></td>
              <td>{nombre(f.total, i18n.language, 2)} h</td><td>{nombre(f.heures_sup, i18n.language, 2)} h</td>
              <td><Pastille ton={TON_STATUT[f.statut]}>{t(`ft.statuts.${f.statut}`)}</Pastille></td>
            </tr>
          ))}</tbody>
        </Tableau>
      )}
    </div>
  );
}

export default function EmployeFiche() {
  const { id = '' } = useParams();
  const { t, i18n } = useTranslation();
  const { peut } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const lang = i18n.language;
  const [onglet, setOnglet] = useState<Onglet>('identite');
  const [edition, setEdition] = useState(false);
  const [nouveauContrat, setNouveauContrat] = useState(false);
  const emp = useQuery({ queryKey: ['employe', id], queryFn: () => get(`/employes/${id}`) });
  const parcours = useQuery({ queryKey: ['parcours', id], queryFn: () => get<any[]>(`/employes/${id}/parcours`) });
  const contrats = useQuery({ queryKey: ['contrats', id], queryFn: () => get<any[]>(`/employes/${id}/contrats`), enabled: peut('contrats') });
  const moi = useQuery({ queryKey: ['moi-ent'], queryFn: () => get<any>('/auth/moi'), staleTime: 60000 });
  const devise = moi.data?.entreprise?.devise ?? 'XAF';
  const [sortie, setSortie] = useState<{ date_sortie: string; motif_sortie: string } | null>(null);
  const [confirmer, setConfirmer] = useState(false);
  const sortir = useMutation({
    mutationFn: () => post(`/employes/${id}/sortie`, sortie),
    onSuccess: () => { setSortie(null); setConfirmer(false); void qc.invalidateQueries(); },
    onError: () => setConfirmer(false),
  });
  const e = emp.data;
  if (emp.isError) return <Vide>{t('app.erreur')}</Vide>;
  if (!e) return <p>{t('app.chargement')}</p>;
  const c = e.contrat;
  const actif = (contrats.data ?? []).find((x) => x.statut === 'actif');
  const sousTitre = [libelle(e.emploi?.intitule, lang), libelle(e.direction?.libelle ?? e.unite?.libelle, lang), e.etablissement?.ville].filter(Boolean).join(' · ');
  const info = (cle: string, v: any, mono = false) => <div><dt>{t(cle)}</dt><dd className={mono ? 'mono' : undefined}>{v || '—'}</dd></div>;
  const onglets: [Onglet, string][] = [
    ['identite', t('fiche.identite')],
    ...(peut('contrats') ? ([['contrats', t('emp.contrats')]] as [Onglet, string][]) : []),
    ['parcours', t('emp.parcours')],
    ...(peut('documents') ? ([['documents', t('fiche.documents')]] as [Onglet, string][]) : []),
    ...(peut('cv') ? ([['cv', t('fiche.cv')]] as [Onglet, string][]) : []),
    ...(peut('conges') ? ([['conges', t('fiche.conges')]] as [Onglet, string][]) : []),
    ...(peut('temps') ? ([['feuilles', t('fiche.feuilles')]] as [Onglet, string][]) : []),
    ...(peut('paie') ? ([['paie', t('fiche.paie')]] as [Onglet, string][]) : []),
    ...ONGLETS_BIENTOT.map((o) => [o, t(`fiche.${o}`)] as [Onglet, string]),
  ];
  const evenement = (p: any) => t(`emp.evenements.${p.evenement}`);
  const detailParcours = (p: any) => (p.evenement === 'sortie' ? (p.details?.motif ? t(`motifs.${p.details.motif}`, { defaultValue: p.details.motif }) : '') : '');
  const ecrireEmp = peut('employes', 'ecriture');
  const ouvrirAvenant = () => { if (actif) navigate(`/contrats/${actif.id}?avenant=1`); else { setOnglet('contrats'); setNouveauContrat(true); } };
  return (
    <>
      <p className="fil"><Link to="/employes">← {t('emp.titre')}</Link></p>
      <div className="card fiche-entete">
        <Avatar nom={e.nom} prenoms={e.prenoms} grand />
        <div className="fiche-id">
          <h1>{e.prenoms} {e.nom}</h1>
          <p className="muted">{sousTitre}</p>
          <div className="badges">
            {c && <Pastille ton={c.type === 'CDI' ? 'vert' : 'ambre'}>{t(`ctr.types.${c.type}`)}</Pastille>}
            {e.emploi?.categorie && <Pastille ton="bleu">{t('ctr2.cat', { c: e.emploi.categorie, e: e.emploi.echelon ?? '—' })}</Pastille>}
            <span className="mono">{e.matricule}</span>
            {e.statut !== 'actif' && <Pastille ton={e.statut === 'suspendu' ? 'bleu' : 'gris'}>{t(`emp.statuts.${e.statut}`)}</Pastille>}
          </div>
        </div>
        <div className="head-actions">
          {ecrireEmp && e.statut !== 'sorti' && <button onClick={() => setEdition(true)}><Icone nom="edit" taille={16} />{t('app.modifier')}</button>}
          {peut('contrats', 'ecriture') && e.statut !== 'sorti' && <button className="btn primary" onClick={ouvrirAvenant}><Icone nom="plus" />{actif ? t('fiche.nouvelAvenant') : t('ctr.nouveau')}</button>}
        </div>
      </div>
      <div className="tabs" role="tablist">
        {onglets.map(([o, nom]) => (
          <button key={o} role="tab" aria-selected={onglet === o} title={ONGLETS_BIENTOT.includes(o) ? t('bt.livraison', { n: LIVRAISON[o] }) : undefined}
            className={(onglet === o ? 'actif' : '') + (ONGLETS_BIENTOT.includes(o) ? ' bientot' : '')} onClick={() => setOnglet(o)}>
            {nom}
          </button>
        ))}
      </div>
      {onglet === 'identite' && (
        <div className="g2">
          <div className="card">
            <h3>{t('fiche.infos')}</h3>
            <dl className="infos">
              {info('fiche.naissance', e.date_naissance ? `${dateLocale(e.date_naissance, lang)}${e.lieu_naissance ? ' · ' + e.lieu_naissance : ''}` : null)}
              {info('fiche.famille', e.situation_familiale ? `${t(`fiche.sit.${e.situation_familiale}`)}${e.nb_enfants ? ', ' + t('fiche.enfants', { n: e.nb_enfants }) : ''}` : null)}
              {info('emp.telephone', e.telephone, true)}
              {info('emp.email', e.email)}
              {e.n_cnps !== undefined && info('emp.cnps', e.n_cnps, true)}
              {e.niu !== undefined && info('emp.niu', e.niu, true)}
              {e.rib !== undefined && info('fiche.banque', [libelle(e.banque?.libelle, lang), e.rib].filter(Boolean).join(' · '), true)}
              {info('fiche.manager', e.manager ? <Link to={`/employes/${e.manager.id}`}>{e.manager.nom}</Link> : null)}
              {info('emp.dateEmbauche', dateLocale(e.date_embauche, lang))}
              {info('fiche.etab', e.etablissement ? `${e.etablissement.nom}${e.etablissement.ville ? ', ' + e.etablissement.ville : ''}` : null)}
              {e.adresse && info('ef.adresse', e.adresse)}
              {e.statut === 'sorti' && info('emp.dateSortie', `${dateLocale(e.date_sortie, lang)} · ${t(`motifs.${e.motif_sortie}`, { defaultValue: e.motif_sortie ?? '' })}`)}
            </dl>
            {ecrireEmp && e.statut !== 'sorti' && (
              <p className="pied-carte"><button className="danger mini" onClick={() => setSortie({ date_sortie: new Date().toISOString().slice(0, 10), motif_sortie: '' })}>{t('emp.sortie')}</button></p>
            )}
          </div>
          <div className="card">
            <h3>{t('emp.parcours')}</h3>
            <ol className="frise">
              {(parcours.data ?? []).slice().reverse().map((p) => (
                <li key={p.id}><strong>{evenement(p)}</strong><span className="muted">{t('fiche.depuis', { d: dateLocale(p.date_effet, lang) })}{detailParcours(p) ? ' · ' + detailParcours(p) : ''}</span></li>
              ))}
            </ol>
          </div>
        </div>
      )}
      {onglet === 'parcours' && (
        <div className="card flush">
          <Tableau>
            <thead><tr><th>{t('ctr.effet')}</th><th>{t('fiche.evenement')}</th><th>{t('fiche.detail')}</th></tr></thead>
            <tbody>{(parcours.data ?? []).map((p) => <tr key={p.id}><td>{dateLocale(p.date_effet, lang)}</td><td>{evenement(p)}</td><td className="muted">{detailParcours(p) || '—'}</td></tr>)}</tbody>
          </Tableau>
        </div>
      )}
      {onglet === 'documents' && <DossierDocuments employeId={id} />}
      {onglet === 'cv' && <CvEmploye employeId={id} />}
      {onglet === 'conges' && <OngletConges employeId={id} />}
      {onglet === 'feuilles' && <OngletFeuilles employeId={id} />}
      {onglet === 'paie' && <OngletPaie employeId={id} />}
      {onglet === 'contrats' && <OngletContrats employeId={id} sorti={e.statut === 'sorti'} devise={devise} />}
      {nouveauContrat && <NouveauContrat employeId={id} onFermer={() => setNouveauContrat(false)} />}
      {ONGLETS_BIENTOT.includes(onglet) && (
        <div className="card bientot">
          <h3>{t(`fiche.${onglet}`)}</h3>
          <p className="muted">{t('bt.aide', { n: LIVRAISON[onglet] })}</p>
        </div>
      )}
      {edition && <EmployeForm employe={e} onFermer={() => setEdition(false)} />}
      {sortie && !confirmer && (
        <Modale titre={t('emp.sortie')} onFermer={() => setSortie(null)}>
          <form onSubmit={(ev: FormEvent) => { ev.preventDefault(); setConfirmer(true); }}>
            <div className="grille-form">
              <Champ label={t('emp.dateSortie')}><input type="date" required value={sortie.date_sortie} onChange={(x) => setSortie({ ...sortie, date_sortie: x.target.value })} /></Champ>
              <Champ label={t('emp.motif')}>
                <select required value={sortie.motif_sortie} onChange={(x) => setSortie({ ...sortie, motif_sortie: x.target.value })}>
                  <option value="" />{['demission', 'licenciement', 'fin_cdd', 'retraite', 'rupture', 'deces', 'autre'].map((m) => <option key={m} value={m}>{t(`motifs.${m}`)}</option>)}
                </select>
              </Champ>
            </div>
            <p className="note">{t('ef.sortieAide')}</p>
            <MessageErreur erreur={sortir.error} />
            <div className="modale-pied"><button type="button" onClick={() => setSortie(null)}>{t('app.annuler')}</button><button className="btn danger-plein">{t('app.continuer')}</button></div>
          </form>
        </Modale>
      )}
      {sortie && confirmer && (
        <Confirmation danger message={t('ef.confirmerSortie', { nom: `${e.prenoms} ${e.nom}`, d: dateLocale(sortie.date_sortie, lang) })} libelleOui={t('emp.sortie')}
          onNon={() => setConfirmer(false)} onOui={() => sortir.mutate()} />
      )}
    </>
  );
}
