import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { del, get, post, put } from '../api';
import { useAuth } from '../auth';
import { Avatar, Champ, Confirmation, Entete, Icone, MessageErreur, Modale, Pastille, Vide, initiales, libelle, moisAnnee } from '../ui';

type Ligne = { id: string; type: string; titre: string; organisme?: string | null; date_debut?: string | null; date_fin?: string | null; niveau?: number | null; description?: string | null };

function periode(l: { date_debut?: string | null; date_fin?: string | null }, lang: string, auj: string) {
  const d = l.date_debut ? moisAnnee(l.date_debut, lang) : '';
  const f = l.date_fin ? moisAnnee(l.date_fin, lang) : auj;
  if (!d) return l.date_fin ? moisAnnee(l.date_fin, lang) : '';
  return `${d} – ${f}`;
}
const annee = (l: Ligne) => (l.date_fin ?? l.date_debut ?? '').slice(0, 4);

function EditionLigne({ employeId, type, ligne, onFermer }: { employeId: string; type: string; ligne?: Ligne; onFermer: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [f, setF] = useState({ titre: ligne?.titre ?? '', organisme: ligne?.organisme ?? '', date_debut: ligne?.date_debut ?? '', date_fin: ligne?.date_fin ?? '', niveau: String(ligne?.niveau ?? (type === 'competence' || type === 'langue' ? 3 : '')), description: ligne?.description ?? '' });
  const set = (k: keyof typeof f) => (e: any) => setF({ ...f, [k]: e.target.value });
  const avecDates = ['experience', 'formation', 'certification'].includes(type);
  const avecNiveau = type === 'competence' || type === 'langue';
  const enreg = useMutation({
    mutationFn: () => {
      const corps: Record<string, any> = { type, titre: f.titre };
      if (!avecNiveau) corps.organisme = f.organisme || null;
      if (avecDates) { corps.date_debut = f.date_debut || null; corps.date_fin = f.date_fin || null; }
      if (avecNiveau) corps.niveau = f.niveau ? Number(f.niveau) : null;
      if (type === 'experience' || type === 'formation') corps.description = f.description || null;
      return ligne ? put(`/cv/lignes/${ligne.id}`, corps) : post(`/employes/${employeId}/cv/lignes`, corps);
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['cv'] }); onFermer(); },
  });
  const niveauxLangue = t('cv.niveauxLangue', { returnObjects: true }) as string[];
  return (
    <Modale titre={t(ligne ? 'cv.modifierLigne' : 'cv.nouvelleLigne', { type: t(`cv.types.${type}`) })} onFermer={onFermer}>
      <form onSubmit={(e) => { e.preventDefault(); enreg.mutate(); }}>
        <div className="grille-form">
          <div className="pleine"><Champ label={t('cv.champs.titre')}><input required maxLength={190} value={f.titre} onChange={set('titre')} /></Champ></div>
          {!avecNiveau && <div className="pleine"><Champ label={t('cv.champs.organisme')}><input maxLength={190} value={f.organisme} onChange={set('organisme')} /></Champ></div>}
          {avecDates && <>
            <Champ label={t('cv.champs.date_debut')}><input type="date" value={f.date_debut} onChange={set('date_debut')} /></Champ>
            <Champ label={t('cv.champs.date_fin')}><input type="date" min={f.date_debut || undefined} value={f.date_fin} onChange={set('date_fin')} /></Champ>
          </>}
          {avecNiveau && (
            <Champ label={t('cv.champs.niveau')}>
              <select value={f.niveau} onChange={set('niveau')}>
                {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{type === 'langue' ? niveauxLangue[n] : `${n} / 5`}</option>)}
              </select>
            </Champ>
          )}
          {(type === 'experience' || type === 'formation') && <div className="pleine"><Champ label={t('cv.champs.description')}><textarea rows={3} maxLength={2000} value={f.description} onChange={set('description')} /></Champ></div>}
        </div>
        <MessageErreur erreur={enreg.error} />
        <div className="modale-pied"><button type="button" onClick={onFermer}>{t('app.annuler')}</button><button className="btn primary" disabled={enreg.isPending}>{t('app.enregistrer')}</button></div>
      </form>
    </Modale>
  );
}

function EditionEntete({ employeId, cv, onFermer }: { employeId: string; cv: any; onFermer: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [titre, setTitre] = useState(cv.titre_saisi ?? '');
  const [resume, setResume] = useState(cv.resume ?? '');
  const enreg = useMutation({ mutationFn: () => put(`/employes/${employeId}/cv`, { titre: titre || null, resume: resume || null }), onSuccess: () => { void qc.invalidateQueries({ queryKey: ['cv'] }); onFermer(); } });
  return (
    <Modale titre={t('cv.resume')} onFermer={onFermer}>
      <form onSubmit={(e) => { e.preventDefault(); enreg.mutate(); }}>
        <Champ label={t('cv.titrePoste')}><input maxLength={190} value={titre} placeholder={typeof cv.titre === 'string' ? cv.titre : libelle(cv.titre, 'fr')} onChange={(e) => setTitre(e.target.value)} /></Champ>
        <Champ label={t('cv.resume')}><textarea rows={5} maxLength={2000} value={resume} onChange={(e) => setResume(e.target.value)} /></Champ>
        <MessageErreur erreur={enreg.error} />
        <div className="modale-pied"><button type="button" onClick={onFermer}>{t('app.annuler')}</button><button className="btn primary" disabled={enreg.isPending}>{t('app.enregistrer')}</button></div>
      </form>
    </Modale>
  );
}

/** CV d'un employé, au style de la maquette : panneau sombre à gauche, parcours à droite. */
export function CvEmploye({ employeId, avecEntete }: { employeId: string; avecEntete?: boolean }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const qc = useQueryClient();
  const [edition, setEdition] = useState(false);
  const [ligne, setLigne] = useState<{ type: string; ligne?: Ligne } | null>(null);
  const [entete, setEntete] = useState(false);
  const [supprimer, setSupprimer] = useState<Ligne | null>(null);
  const q = useQuery({ queryKey: ['cv', employeId], queryFn: () => get<any>(`/employes/${employeId}/cv`) });
  const suppr = useMutation({ mutationFn: (id: string) => del(`/cv/lignes/${id}`), onSuccess: () => { setSupprimer(null); void qc.invalidateQueries({ queryKey: ['cv'] }); } });
  if (q.isError) return <Vide>{t('app.erreur')}</Vide>;
  if (!q.data) return <p>{t('app.chargement')}</p>;
  const cv = q.data;
  const e = cv.employe;
  const lignes: Ligne[] = cv.lignes;
  const par = (type: string) => lignes.filter((l) => l.type === type);
  const auj = t('cv.aujourdhui');
  const ecrire = cv.peut_ecrire && edition;
  const titre = typeof cv.titre === 'string' ? cv.titre : libelle(cv.titre, lang);
  const niveauxLangue = t('cv.niveauxLangue', { returnObjects: true }) as string[];
  const outils = (l: Ligne) => ecrire && (
    <span className="cv-outils">
      <button className="mini icone" aria-label={t('cv.modifier')} onClick={() => setLigne({ type: l.type, ligne: l })}><Icone nom="edit" taille={13} /></button>
      <button className="mini icone" aria-label={t('doc.supprimer')} onClick={() => setSupprimer(l)}><Icone nom="trash" taille={13} /></button>
    </span>
  );
  const section = (cle: string, type: string, contenu: React.ReactNode, vide: boolean) => (
    <section className="cv-section">
      <h3>{t(`cv.${cle}`)}{ecrire && <button className="lien" onClick={() => setLigne({ type })}>{t('cv.ajouter')}</button>}</h3>
      {contenu}
      {vide && <p className="muted">{t('cv.vide')}</p>}
    </section>
  );
  const experiences = [
    ...cv.entreprise.map((p: any) => ({ ...p, interne: true, titre: typeof p.titre === 'string' ? p.titre : libelle(p.titre, lang) })),
    ...par('experience'),
  ].sort((a: any, b: any) => (b.date_debut ?? '').localeCompare(a.date_debut ?? ''));

  return (
    <>
      {avecEntete && <Entete titre={t('cv.titreEmploye')} sous={t('cv.sous')} />}
      <div className="row cv-actions">
        {cv.peut_ecrire && <button className={edition ? 'btn primary' : ''} onClick={() => setEdition(!edition)}><Icone nom={edition ? 'check' : 'edit'} taille={15} />{edition ? t('cv.terminer') : t('cv.modifier')}</button>}
        <button className={edition ? '' : 'btn primary'} onClick={() => window.print()}><Icone nom="download" taille={15} />{t('cv.pdf')}</button>
      </div>
      <article className="cv-feuille">
        <aside className="cv-cote">
          <div className="cv-avatar">{initiales(e.nom, e.prenoms)}</div>
          <h4>{t('cv.contact')}</h4>
          {e.telephone && <p>{e.telephone}</p>}
          {e.email && <p className="ellipse">{e.email}</p>}
          {(e.ville || e.adresse) && <p>{e.ville ?? e.adresse}</p>}
          <h4>{t('cv.competences')}{ecrire && <button className="lien" onClick={() => setLigne({ type: 'competence' })}>{t('cv.ajouter')}</button>}</h4>
          {par('competence').map((l) => (
            <div key={l.id} className="cv-comp"><span>{l.titre}</span><span className="cv-barre"><i style={{ width: `${((l.niveau ?? 3) / 5) * 100}%` }} /></span>{outils(l)}</div>
          ))}
          {par('competence').length === 0 && <p className="cv-vide">{t('cv.aucuneCompetence')}</p>}
          <h4>{t('cv.langues')}{ecrire && <button className="lien" onClick={() => setLigne({ type: 'langue' })}>{t('cv.ajouter')}</button>}</h4>
          {par('langue').map((l) => <p key={l.id} className="cv-langue">{l.titre} · {niveauxLangue[l.niveau ?? 3]?.toLowerCase()}{outils(l)}</p>)}
        </aside>
        <div className="cv-corps">
          <h2>{e.prenoms} {e.nom}</h2>
          {titre && <p className="cv-titre">{titre}</p>}
          <p className="cv-resume">{cv.resume || (ecrire ? <span className="muted">{t('cv.resumeVide')}</span> : null)}{ecrire && <button className="mini icone" aria-label={t('cv.resume')} onClick={() => setEntete(true)}><Icone nom="edit" taille={13} /></button>}</p>
          {section('experience', 'experience', experiences.map((l: any, i: number) => (
            <div className="cv-ligne" key={l.id ?? `int-${i}`}>
              <span className="cv-date">{periode(l, lang, auj)}</span>
              <div>
                <strong>{l.titre}</strong>{l.interne && <Pastille ton="vert">{t('cv.dansEntreprise')}</Pastille>}{!l.interne && outils(l)}
                {l.organisme && <small>{l.organisme}</small>}
                {l.description && <p>{l.description}</p>}
              </div>
            </div>
          )), experiences.length === 0)}
          {section('formation', 'formation', par('formation').map((l) => (
            <div className="cv-ligne" key={l.id}><span className="cv-date">{annee(l)}</span><div><strong>{l.titre}</strong>{outils(l)}{l.organisme && <small>{l.organisme}</small>}{l.description && <p>{l.description}</p>}</div></div>
          )), par('formation').length === 0)}
          {section('certifications', 'certification', par('certification').map((l) => (
            <div className="cv-ligne" key={l.id}><span className="cv-date">{annee(l)}</span><div><strong>{l.titre}</strong>{outils(l)}{l.organisme && <small>{l.organisme}</small>}</div></div>
          )), par('certification').length === 0)}
        </div>
      </article>
      {ligne && <EditionLigne employeId={employeId} type={ligne.type} ligne={ligne.ligne} onFermer={() => setLigne(null)} />}
      {entete && <EditionEntete employeId={employeId} cv={cv} onFermer={() => setEntete(false)} />}
      {supprimer && <Confirmation danger message={t('cv.confirmerSuppression', { titre: supprimer.titre })} libelleOui={t('doc.supprimer')} onOui={() => suppr.mutate(supprimer.id)} onNon={() => setSupprimer(null)} />}
    </>
  );
}

/** Page CV d'un employé (/cv/:id). */
export function CvPage() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  return <><p className="fil"><Link to="/cv">← {t('cv.titre')}</Link></p><CvEmploye employeId={id} avecEntete /></>;
}

/** Page « CV et compétences » : recherche par compétence dans le périmètre. */
export default function Competences() {
  const { t, i18n } = useTranslation();
  const { moi } = useAuth();
  const [q, setQ] = useState('');
  const soi = moi?.droits?.cv?.perimetre === 'soi';
  const r = useQuery({ queryKey: ['cv', 'recherche', q], queryFn: () => get<any>(`/cv/recherche?q=${encodeURIComponent(q)}`), enabled: !soi });
  const monId = moi?.utilisateur.employe_id;
  if (soi) return monId ? <CvEmploye employeId={monId} avecEntete /> : <Vide>{t('doc.aucunEmploye')}</Vide>;
  const d = r.data;
  return (
    <>
      <Entete titre={t('cv.titre')} sous={t('cv.sousPage')}>
        {monId && <Link className="btn" to={`/cv/${monId}`}>{t('cv.monCv')}</Link>}
      </Entete>
      <div className="card">
        <div className="filtres" style={{ margin: 0 }}>
          <input type="search" aria-label={t('cv.rechercher')} placeholder={t('cv.rechercher')} value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1 }} />
        </div>
        {d && <p className="muted">{t('cv.avecCv', { n: d.avec_cv, total: d.effectif })}</p>}
        {d && d.frequentes.length > 0 && (
          <>
            <h3>{t('cv.frequentes')}</h3>
            <div className="puces">
              {d.frequentes.map((f: any) => (
                <button key={f.type + f.titre} className={'puce' + (q === f.titre ? ' actif' : '')} onClick={() => setQ(f.titre)}>
                  {f.titre} <span className="muted">{f.nombre}</span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
      {q && d && (
        <div className="card flush">
          <h3 className="docs-titre">{t('cv.resultats', { n: d.resultats.length })}</h3>
          <table>
            <tbody>
              {d.resultats.map((e: any) => (
                <tr key={e.id}>
                  <td><Link to={`/cv/${e.id}`} className="personne"><Avatar nom={e.nom} prenoms={e.prenoms} /><span><strong>{e.prenoms} {e.nom}</strong><small>{e.matricule}{e.emploi ? ' · ' + libelle(e.emploi, i18n.language) : ''}</small></span></Link></td>
                  <td>{e.correspondances.map((c: any, i: number) => <Pastille key={i} ton={c.type === 'langue' ? 'bleu' : 'vert'}>{c.titre}{c.niveau ? ` · ${c.niveau}/5` : ''}</Pastille>)}</td>
                  <td className="droite"><Link className="mini btn sec" to={`/cv/${e.id}`}>{t('cv.voirCv')}</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
          {d.resultats.length === 0 && <Vide>{t('cv.aucunResultat')}</Vide>}
        </div>
      )}
    </>
  );
}
