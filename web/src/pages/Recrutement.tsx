import { FormEvent, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { envoyerFichier, get, ouvrirFichier, post, put } from '../api';
import { useAuth } from '../auth';
import { Champ, Entete, Icone, MessageErreur, Modale, Pastille, Vide, dateLocale, libelle } from '../ui';
import { aujourdhui, quand } from '../temps';

const ETAPES = ['recue', 'preselection', 'entretien', 'offre', 'embauche', 'refuse'];
const SOURCES = ['site', 'cooptation', 'cabinet', 'spontanee', 'interne', 'reseau'];
const TON_OFFRE: Record<string, 'vert' | 'gris' | 'bleu' | 'ambre'> = { ouverte: 'vert', brouillon: 'gris', pourvue: 'bleu', fermee: 'gris' };
const OFFRE_VIDE = { intitule: '', unite_org_id: '', emploi_id: '', type_contrat: 'CDI', nb_postes: 1, lieu: '', description: '', statut: 'ouverte', date_limite: '' };

export const Etoiles = ({ n }: { n: number | null }) => n === null ? null : <span className="etoiles" aria-label={`${n}/5`}>{'★'.repeat(Math.round(n))}<s>{'★'.repeat(5 - Math.round(n))}</s></span>;

export default function Recrutement() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const q = useQuery({ queryKey: ['offres'], queryFn: () => get<any>('/recrutement/offres') });
  const offres: any[] = q.data?.offres ?? [];
  const choix = params.get('offre') ?? offres[0]?.id;
  const offre = offres.find((o) => o.id === choix);
  const cands = useQuery({ queryKey: ['candidats', choix], queryFn: () => get<any>(`/recrutement/offres/${choix}/candidats`), enabled: !!choix });
  const [formOffre, setFormOffre] = useState<any | null>(null);
  const [nouveauCand, setNouveauCand] = useState(false);
  const [candidat, setCandidat] = useState<string | null>(null);
  const ecrire = !!q.data?.peut_ecrire;
  const org = useQuery({ queryKey: ['rc-unites'], queryFn: () => get<any>('/organisation/unites').catch(() => null), enabled: !!formOffre });
  const emplois = useQuery({ queryKey: ['rc-emplois'], queryFn: () => get<any>('/organisation/emplois').catch(() => null), enabled: !!formOffre });
  const enregOffre = useMutation({
    mutationFn: (d: any) => { const c = { ...d, unite_org_id: d.unite_org_id || null, emploi_id: d.emploi_id || null, date_limite: d.date_limite || null }; return d.id ? put(`/recrutement/offres/${d.id}`, c) : post('/recrutement/offres', c); },
    onSuccess: (o: any) => { setFormOffre(null); void qc.invalidateQueries({ queryKey: ['offres'] }); setParams({ offre: o.id }); },
  });
  const st = q.data?.stats;
  const parEtape = (e: string) => (cands.data?.candidats ?? []).filter((c: any) => c.etape === e);
  const listeUnites: any[] = Array.isArray(org.data) ? org.data : org.data?.unites ?? org.data?.data ?? [];
  const listeEmplois: any[] = Array.isArray(emplois.data) ? emplois.data : emplois.data?.data ?? [];

  return (
    <>
      <Entete titre={t('rc.titre')} sous={t('rc.sous')}>
        {ecrire && <button className="btn" onClick={() => { enregOffre.reset(); setFormOffre({ ...OFFRE_VIDE }); }}><Icone nom="plus" />{t('rc.nouvelleOffre')}</button>}
      </Entete>
      <MessageErreur erreur={q.error} />
      <div className="g4">
        <div className="card kpi"><div className="t">{t('rc.kOffres')}<i><Icone nom="doc" /></i></div><b>{st?.ouvertes ?? '—'}</b><small>{t('rc.kOffresAide')}</small></div>
        <div className="card kpi"><div className="t">{t('rc.kCandidats')}<i><Icone nom="users" /></i></div><b>{st?.candidats ?? '—'}</b><small>{t('rc.kCandidatsAide')}</small></div>
        <div className="card kpi"><div className="t">{t('rc.kEntretiens')}<i><Icone nom="calendar" /></i></div><b>{st?.entretiens ?? '—'}</b><small>{t('rc.kEntretiensAide')}</small></div>
        <div className="card kpi"><div className="t">{t('rc.kEmbauches')}<i><Icone nom="check" /></i></div><b>{st?.embauches_annee ?? '—'}</b><small>{t('rc.kEmbauchesAide')}</small></div>
      </div>
      <div className="g2" style={{ gridTemplateColumns: 'minmax(240px,.7fr) minmax(0,2.3fr)', marginTop: 14 }}>
        <div className="card" style={{ padding: 8 }}>
          {offres.length === 0 && <Vide>{t('rc.aucuneOffre')}</Vide>}
          {offres.map((o) => (
            <button key={o.id} className={'wl' + (o.id === choix ? ' actif' : '')} onClick={() => setParams({ offre: o.id })}>
              <span><b>{o.intitule}</b><small>{o.reference} · {libelle(o.unite, lang) || o.lieu || o.type_contrat}</small></span>
              <span className="wl-droite"><Pastille ton={TON_OFFRE[o.statut]}>{t(`rc.statuts.${o.statut}`)}</Pastille><small>{t('rc.nbCandidats', { count: o.candidats })}</small></span>
            </button>
          ))}
        </div>
        {offre && (
          <div className="card">
            <h3 style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>{offre.intitule} <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>{offre.reference} · {offre.type_contrat} · {t('rc.postes', { count: offre.nb_postes })}{offre.date_limite ? ` · ${t('rc.jusquau', { date: dateLocale(offre.date_limite, lang) })}` : ''}</span>
              <span style={{ marginLeft: 'auto' }} />
              {ecrire && <button className="sm sec" onClick={() => { enregOffre.reset(); setFormOffre({ ...OFFRE_VIDE, ...offre, unite_org_id: offre.unite_org_id ?? '', emploi_id: offre.emploi_id ?? '', lieu: offre.lieu ?? '', description: offre.description ?? '', date_limite: (offre.date_limite ?? '').slice(0, 10) }); }}><Icone nom="edit" taille={14} />{t('app.modifier')}</button>}
              {ecrire && offre.statut === 'ouverte' && <button className="sm btn" onClick={() => setNouveauCand(true)}><Icone nom="plus" taille={14} />{t('rc.ajouterCandidat')}</button>}
            </h3>
            {offre.description && <p className="muted petit" style={{ whiteSpace: 'pre-line' }}>{offre.description}</p>}
            <div className="kanban">
              {ETAPES.map((e) => (
                <div key={e} className={'kb-col kb-' + e}>
                  <div className="kb-titre">{t(`rc.etapes.${e}`)}<span>{parEtape(e).length}</span></div>
                  {parEtape(e).map((c: any) => (
                    <button key={c.id} className="kb-carte" onClick={() => setCandidat(c.id)}>
                      <b>{c.prenoms} {c.nom}</b>
                      <small>{t(`rc.sources.${c.source}`)}{c.nb_avis ? ` · ${t('rc.nbAvis', { count: c.nb_avis })}` : ''}</small>
                      <Etoiles n={c.note} />
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      {formOffre && (
        <Modale titre={formOffre.id ? t('rc.modifierOffre') : t('rc.nouvelleOffre')} onFermer={() => setFormOffre(null)} large>
          <form onSubmit={(ev: FormEvent) => { ev.preventDefault(); enregOffre.mutate(formOffre); }}>
            <div className="grille-form">
              <div className="full"><Champ label={t('rc.intitule')}><input required maxLength={150} value={formOffre.intitule} onChange={(e) => setFormOffre({ ...formOffre, intitule: e.target.value })} /></Champ></div>
              <Champ label={t('rc.unite')}><select value={formOffre.unite_org_id} onChange={(e) => setFormOffre({ ...formOffre, unite_org_id: e.target.value })}><option value="">—</option>{listeUnites.map((u: any) => <option key={u.id} value={u.id}>{libelle(u.libelle, lang)}</option>)}</select></Champ>
              <Champ label={t('rc.emploi')}><select value={formOffre.emploi_id} onChange={(e) => setFormOffre({ ...formOffre, emploi_id: e.target.value })}><option value="">—</option>{listeEmplois.map((u: any) => <option key={u.id} value={u.id}>{libelle(u.intitule, lang)}</option>)}</select></Champ>
              <Champ label={t('rc.typeContrat')}><select value={formOffre.type_contrat} onChange={(e) => setFormOffre({ ...formOffre, type_contrat: e.target.value })}>{['CDI', 'CDD', 'stage', 'essai'].map((x) => <option key={x}>{x}</option>)}</select></Champ>
              <Champ label={t('rc.nbPostes')}><input type="number" min={1} max={500} value={formOffre.nb_postes} onChange={(e) => setFormOffre({ ...formOffre, nb_postes: Number(e.target.value) })} /></Champ>
              <Champ label={t('rc.lieu')}><input value={formOffre.lieu} onChange={(e) => setFormOffre({ ...formOffre, lieu: e.target.value })} /></Champ>
              <Champ label={t('rc.dateLimite')}><input type="date" value={formOffre.date_limite} onChange={(e) => setFormOffre({ ...formOffre, date_limite: e.target.value })} /></Champ>
              <Champ label={t('rc.statut')}><select value={formOffre.statut} onChange={(e) => setFormOffre({ ...formOffre, statut: e.target.value })}>{['brouillon', 'ouverte', 'pourvue', 'fermee'].map((x) => <option key={x} value={x}>{t(`rc.statuts.${x}`)}</option>)}</select></Champ>
              <div className="full"><Champ label={t('rc.description')}><textarea rows={4} value={formOffre.description} onChange={(e) => setFormOffre({ ...formOffre, description: e.target.value })} /></Champ></div>
            </div>
            <MessageErreur erreur={enregOffre.error} />
            <div className="modale-pied"><button type="button" className="sec" onClick={() => setFormOffre(null)}>{t('app.annuler')}</button><button className="btn" disabled={enregOffre.isPending}>{t('app.enregistrer')}</button></div>
          </form>
        </Modale>
      )}
      {nouveauCand && offre && <NouveauCandidat offreId={offre.id} onFermer={() => setNouveauCand(false)} />}
      {candidat && <FicheCandidat id={candidat} ecrire={ecrire} onFermer={() => setCandidat(null)} />}
    </>
  );
}

function NouveauCandidat({ offreId, onFermer }: { offreId: string; onFermer: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [f, setF] = useState({ nom: '', prenoms: '', email: '', telephone: '', source: 'site' });
  const fichier = useRef<HTMLInputElement>(null);
  const m = useMutation({
    mutationFn: () => {
      const cv = fichier.current?.files?.[0];
      const champs = Object.fromEntries(Object.entries(f).filter(([, v]) => v !== ''));
      return cv ? envoyerFichier(`/recrutement/offres/${offreId}/candidats`, 'cv', cv, champs) : post(`/recrutement/offres/${offreId}/candidats`, champs);
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['candidats', offreId] }); void qc.invalidateQueries({ queryKey: ['offres'] }); onFermer(); },
  });
  return (
    <Modale titre={t('rc.ajouterCandidat')} onFermer={onFermer}>
      <form onSubmit={(ev: FormEvent) => { ev.preventDefault(); m.mutate(); }}>
        <div className="grille-form">
          <Champ label={t('rc.nom')}><input required maxLength={100} value={f.nom} onChange={(e) => setF({ ...f, nom: e.target.value })} /></Champ>
          <Champ label={t('rc.prenoms')}><input maxLength={150} value={f.prenoms} onChange={(e) => setF({ ...f, prenoms: e.target.value })} /></Champ>
          <Champ label={t('rc.email')}><input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Champ>
          <Champ label={t('rc.telephone')}><input value={f.telephone} onChange={(e) => setF({ ...f, telephone: e.target.value })} /></Champ>
          <Champ label={t('rc.source')}><select value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })}>{SOURCES.map((s) => <option key={s} value={s}>{t(`rc.sources.${s}`)}</option>)}</select></Champ>
          <Champ label={t('rc.cv')}><input ref={fichier} type="file" accept=".pdf,.doc,.docx,.odt,.jpg,.jpeg,.png" /></Champ>
        </div>
        <MessageErreur erreur={m.error} />
        <div className="modale-pied"><button type="button" className="sec" onClick={onFermer}>{t('app.annuler')}</button><button className="btn" disabled={m.isPending}>{t('app.enregistrer')}</button></div>
      </form>
    </Modale>
  );
}

function FicheCandidat({ id, ecrire, onFermer }: { id: string; ecrire: boolean; onFermer: () => void }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { peut } = useAuth();
  const q = useQuery({ queryKey: ['candidat', id], queryFn: () => get<any>(`/recrutement/candidats/${id}`) });
  const [avis, setAvis] = useState({ note: '', commentaire: '' });
  const [refus, setRefus] = useState<string | null>(null);
  const [embauche, setEmbauche] = useState<string | null>(null);
  const [erreurCv, setErreurCv] = useState<unknown>(null);
  const maj = () => { void qc.invalidateQueries({ queryKey: ['candidat', id] }); void qc.invalidateQueries({ queryKey: ['candidats'] }); void qc.invalidateQueries({ queryKey: ['offres'] }); };
  const etape = useMutation({ mutationFn: (d: any) => put(`/recrutement/candidats/${id}/etape`, d), onSuccess: () => { setRefus(null); maj(); } });
  const donnerAvis = useMutation({ mutationFn: () => post(`/recrutement/candidats/${id}/avis`, { note: avis.note ? Number(avis.note) : null, commentaire: avis.commentaire }), onSuccess: () => { setAvis({ note: '', commentaire: '' }); maj(); } });
  const embaucher = useMutation({ mutationFn: () => post<any>(`/recrutement/candidats/${id}/embaucher`, { date_embauche: embauche }), onSuccess: (r) => { maj(); navigate(`/employes/${r.employe_id}`); } });
  useEffect(() => { etape.reset(); }, [id]);
  const c = q.data;
  const peutEmbaucher = peut('recrutement', 'validation') && peut('employes', 'ecriture') && c && ['entretien', 'offre'].includes(c.etape);
  return (
    <Modale titre={c ? `${c.prenoms ?? ''} ${c.nom}` : '…'} onFermer={onFermer} large>
      {!c ? <MessageErreur erreur={q.error} /> : (
        <>
          <dl className="kv">
            <div><dt>{t('rc.offre')}</dt><dd>{c.offre?.intitule} <span className="muted">({c.offre?.reference})</span></dd></div>
            <div><dt>{t('rc.etape')}</dt><dd><Pastille ton={c.etape === 'refuse' ? 'rouge' : c.etape === 'embauche' ? 'vert' : 'bleu'}>{t(`rc.etapes.${c.etape}`)}</Pastille>{c.motif_refus && <span className="muted"> · {c.motif_refus}</span>}</dd></div>
            <div><dt>{t('rc.email')}</dt><dd>{c.email ?? '—'}</dd></div>
            <div><dt>{t('rc.telephone')}</dt><dd>{c.telephone ?? '—'}</dd></div>
            <div><dt>{t('rc.source')}</dt><dd>{t(`rc.sources.${c.source}`)}</dd></div>
            <div><dt>{t('rc.note')}</dt><dd>{c.note !== null ? <><Etoiles n={c.note} /> {c.note}/5</> : '—'}</dd></div>
          </dl>
          <div className="actions-sim">
            {c.a_cv && <button className="sec" onClick={() => { setErreurCv(null); ouvrirFichier(`/recrutement/candidats/${id}/cv`).catch(setErreurCv); }}><Icone nom="doc" taille={14} />{t('rc.voirCv')}</button>}
            {ecrire && c.etape !== 'embauche' && (
              <select aria-label={t('rc.changerEtape')} value="" onChange={(e) => { if (e.target.value === 'refuse') setRefus(''); else if (e.target.value) etape.mutate({ etape: e.target.value }); }}>
                <option value="">{t('rc.changerEtape')}</option>
                {ETAPES.filter((x) => x !== c.etape && x !== 'embauche').map((x) => <option key={x} value={x}>{t(`rc.etapes.${x}`)}</option>)}
              </select>
            )}
            {peutEmbaucher && <button className="btn" onClick={() => setEmbauche(aujourdhui())}><Icone nom="check" taille={14} />{t('rc.embaucher')}</button>}
            {c.employe_id && <button className="sec" onClick={() => navigate(`/employes/${c.employe_id}`)}>{t('rc.voirFiche')}</button>}
          </div>
          {refus !== null && (
            <form className="ligne-form" onSubmit={(ev: FormEvent) => { ev.preventDefault(); etape.mutate({ etape: 'refuse', motif_refus: refus }); }}>
              <input required placeholder={t('rc.motifRefus')} value={refus} onChange={(e) => setRefus(e.target.value)} />
              <button className="btn">{t('rc.confirmerRefus')}</button>
            </form>
          )}
          {embauche !== null && (
            <form className="ligne-form" onSubmit={(ev: FormEvent) => { ev.preventDefault(); embaucher.mutate(); }}>
              <label>{t('rc.dateEmbauche')} <input type="date" required value={embauche} onChange={(e) => setEmbauche(e.target.value)} /></label>
              <button className="btn" disabled={embaucher.isPending}>{t('rc.creerFiche')}</button>
            </form>
          )}
          <MessageErreur erreur={etape.error ?? embaucher.error ?? erreurCv} />
          <h3 style={{ marginTop: 18 }}>{t('rc.avis')}</h3>
          {c.avis.length === 0 && <p className="muted">{t('rc.aucunAvis')}</p>}
          {c.avis.map((a: any) => (
            <div className="li" key={a.id}><div className="x"><b>{a.auteur ?? '—'} · {t(`rc.etapes.${a.etape}`)} {a.note && <Etoiles n={a.note} />}</b><span>{a.commentaire}</span></div><small className="muted">{quand(a.created_at, lang, t)}</small></div>
          ))}
          <form className="grille-form" style={{ marginTop: 10 }} onSubmit={(ev: FormEvent) => { ev.preventDefault(); donnerAvis.mutate(); }}>
            <Champ label={t('rc.note')}><select value={avis.note} onChange={(e) => setAvis({ ...avis, note: e.target.value })}><option value="">—</option>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{'★'.repeat(n)}</option>)}</select></Champ>
            <div className="full"><Champ label={t('rc.votreAvis')}><textarea rows={2} required maxLength={1000} value={avis.commentaire} onChange={(e) => setAvis({ ...avis, commentaire: e.target.value })} /></Champ></div>
            <div className="full"><button className="btn" disabled={donnerAvis.isPending}>{t('rc.donnerAvis')}</button></div>
          </form>
          <MessageErreur erreur={donnerAvis.error} />
        </>
      )}
    </Modale>
  );
}
