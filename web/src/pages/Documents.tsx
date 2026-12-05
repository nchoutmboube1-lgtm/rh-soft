import { useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { del, envoyerFichier, get, ouvrirFichier, telecharger } from '../api';
import { useAuth } from '../auth';
import { Avatar, Champ, Confirmation, Entete, Icone, MessageErreur, Modale, Pastille, Vide, dateLocale } from '../ui';

const DOSSIERS = ['contrats', 'identite', 'diplomes', 'attestations', 'bulletins', 'evaluations', 'medical', 'autres'];
const ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx,.odt';

/** Pastille de validité : rouge si expiré, ambre sous 60 jours, sinon date simple. */
export function Validite({ d }: { d: any }) {
  const { t, i18n } = useTranslation();
  if (!d.valide_jusqu_a) return <span className="muted">—</span>;
  const date = dateLocale(d.valide_jusqu_a, i18n.language);
  if (d.jours_restants < 0) return <Pastille ton="rouge">{t('doc.expire', { date })}</Pastille>;
  if (d.jours_restants <= 60) return <Pastille ton="ambre">{t('doc.expireLe', { date })}</Pastille>;
  return <span className="muted">{t('doc.valideJusque', { date })}</span>;
}

const taille = (o: number) => (o > 1048576 ? `${(o / 1048576).toFixed(1)} Mo` : `${Math.max(1, Math.round(o / 1024))} Ko`);

/** Zone de dépôt : clic ou glisser-déposer. */
export function ZoneDepot({ texte, accept, onFichier, desactive }: { texte: string; accept: string; onFichier: (f: File) => void; desactive?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const [survol, setSurvol] = useState(false);
  return (
    <button type="button" className={'depot' + (survol ? ' survol' : '')} disabled={desactive}
      onClick={() => ref.current?.click()}
      onDragOver={(e) => { e.preventDefault(); setSurvol(true); }} onDragLeave={() => setSurvol(false)}
      onDrop={(e) => { e.preventDefault(); setSurvol(false); const f = e.dataTransfer.files?.[0]; if (f) onFichier(f); }}>
      <Icone nom="upload" /> {texte}
      <input ref={ref} type="file" accept={accept} hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onFichier(f); e.target.value = ''; }} />
    </button>
  );
}

function Envoi({ employeId, fichier, dossierInitial, dossiers, onFermer }: { employeId: string; fichier: File | null; dossierInitial: string; dossiers: string[]; onFermer: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [f, setF] = useState<File | null>(fichier);
  const [nom, setNom] = useState(fichier ? fichier.name.replace(/\.[^.]+$/, '') : '');
  const [dossier, setDossier] = useState(dossierInitial);
  const [validite, setValidite] = useState('');
  const envoi = useMutation({
    mutationFn: () => envoyerFichier(`/employes/${employeId}/documents`, 'fichier', f!, { nom, dossier, ...(validite ? { valide_jusqu_a: validite } : {}) }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['documents'] }); onFermer(); },
  });
  return (
    <Modale titre={t('doc.ajouter')} onFermer={onFermer}>
      <form onSubmit={(e) => { e.preventDefault(); envoi.mutate(); }}>
        <div className="grille-form">
          <Champ label={t('doc.fichier')}>
            <input type="file" accept={ACCEPT} required={!f} onChange={(e) => { const x = e.target.files?.[0] ?? null; setF(x); if (x && !nom) setNom(x.name.replace(/\.[^.]+$/, '')); }} />
            {f && <small className="muted">{f.name} · {taille(f.size)}</small>}
          </Champ>
          <Champ label={t('doc.nom')}><input required maxLength={190} value={nom} onChange={(e) => setNom(e.target.value)} /></Champ>
          <Champ label={t('doc.dossier')}>
            <select value={dossier} onChange={(e) => setDossier(e.target.value)}>
              {dossiers.map((d) => <option key={d} value={d}>{t(`doc.dossiers.${d}`)}{d === 'medical' ? ` (${t('doc.restreint')})` : ''}</option>)}
            </select>
          </Champ>
          <Champ label={t('doc.dateValidite')}><input type="date" value={validite} onChange={(e) => setValidite(e.target.value)} /></Champ>
        </div>
        <MessageErreur erreur={envoi.error} />
        <div className="modale-pied">
          <button type="button" onClick={onFermer}>{t('app.annuler')}</button>
          <button className="btn primary" disabled={!f || envoi.isPending}>{t('doc.envoyer')}</button>
        </div>
      </form>
    </Modale>
  );
}

function Versions({ doc, onFermer }: { doc: any; onFermer: () => void }) {
  const { t, i18n } = useTranslation();
  const v = useQuery({ queryKey: ['documents', 'versions', doc.groupe_id], queryFn: () => get<any[]>(`/documents/${doc.id}/versions`) });
  return (
    <Modale titre={t('doc.versionsTitre', { nom: doc.nom })} onFermer={onFermer}>
      <div className="tablewrap">
        <table>
          <thead><tr><th>{t('doc.version')}</th><th>{t('doc.fichier')}</th><th>{t('doc.ajoutePar')}</th><th /></tr></thead>
          <tbody>
            {(v.data ?? []).map((x) => (
              <tr key={x.id}>
                <td>v{x.version} {x.derniere && <Pastille ton="vert">{t('doc.actuelle')}</Pastille>}</td>
                <td><span className="ellipse">{x.nom_origine}</span><br /><small className="muted">{dateLocale(x.created_at?.slice(0, 10), i18n.language)} · {taille(x.taille)}</small></td>
                <td>{x.ajoute_par ?? '—'}</td>
                <td className="droite"><button className="mini" onClick={() => void telecharger(`/documents/${x.id}/fichier?telecharger=1`, `${x.nom}-v${x.version}.${x.extension}`)}>{t('doc.telecharger')}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Modale>
  );
}

/** Dossier documentaire d'un employé : dossiers à gauche, documents à droite, dépôt en bas. */
export function DossierDocuments({ employeId, avecEntete }: { employeId: string; avecEntete?: boolean }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [dossier, setDossier] = useState<string>('');
  const [envoi, setEnvoi] = useState<{ fichier: File | null } | null>(null);
  const [versions, setVersions] = useState<any>(null);
  const [supprimer, setSupprimer] = useState<any>(null);
  const versionRef = useRef<HTMLInputElement>(null);
  const [cibleVersion, setCibleVersion] = useState<any>(null);
  const q = useQuery({ queryKey: ['documents', employeId], queryFn: () => get<any>(`/employes/${employeId}/documents`) });
  const suppr = useMutation({ mutationFn: (id: string) => del(`/documents/${id}`), onSuccess: () => { setSupprimer(null); void qc.invalidateQueries({ queryKey: ['documents'] }); } });
  const nouvelleVersion = useMutation({
    mutationFn: ({ id, f }: { id: string; f: File }) => envoyerFichier(`/documents/${id}/versions`, 'fichier', f),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['documents'] }),
  });
  const ouvrir = useMutation({ mutationFn: (id: string) => ouvrirFichier(`/documents/${id}/fichier`) });
  if (q.isError) return <Vide>{t('app.erreur')}</Vide>;
  if (!q.data) return <p>{t('app.chargement')}</p>;
  const d = q.data;
  const dossiers: string[] = d.dossiers.map((x: any) => x.code);
  const courant = dossier || '';
  const docs = (d.documents as any[]).filter((x) => !courant || x.dossier === courant);
  const e = d.employe;

  return (
    <>
      {avecEntete && (
        <Entete titre={t('doc.titreEmploye')} sous={t('doc.sous', { nom: `${e.prenoms} ${e.nom}` })}>
          {d.peut_ecrire && <button className="btn primary" onClick={() => setEnvoi({ fichier: null })}><Icone nom="plus" />{t('doc.ajouter')}</button>}
        </Entete>
      )}
      <div className="docs-grille">
        <nav className="card docs-dossiers" aria-label={t('doc.dossier')}>
          <button className={courant === '' ? 'actif' : ''} onClick={() => setDossier('')}><span>{t('doc.tous')}</span><span>{d.documents.length}</span></button>
          {d.dossiers.map((x: any) => (
            <button key={x.code} className={courant === x.code ? 'actif' : ''} onClick={() => setDossier(x.code)}>
              <span>{t(`doc.dossiers.${x.code}`)}{x.restreint ? ` (${t('doc.restreint')})` : ''}</span><span>{x.nombre}</span>
            </button>
          ))}
        </nav>
        <div className="card flush docs-liste">
          {!avecEntete && d.peut_ecrire && (
            <h3 className="docs-titre">{courant ? t(`doc.dossiers.${courant}`) : t('doc.tous')}<button className="mini" onClick={() => setEnvoi({ fichier: null })}><Icone nom="plus" taille={14} />{t('doc.ajouter')}</button></h3>
          )}
          <table>
            <thead><tr><th>{t('doc.document')}</th><th>{t('doc.version')}</th><th>{t('doc.ajoutePar')}</th><th>{t('doc.validite')}</th><th /></tr></thead>
            <tbody>
              {docs.map((x) => (
                <tr key={x.id}>
                  <td><strong>{x.nom}</strong><br /><small className="muted">{x.extension.toUpperCase()} · {taille(x.taille)}{!courant ? ` · ${t(`doc.dossiers.${x.dossier}`)}` : ''}{x.confidentiel ? ` · ${t('doc.confidentiel')}` : ''}</small></td>
                  <td>{x.version > 1 ? <button className="lien" onClick={() => setVersions(x)}>v{x.version}</button> : 'v1'}</td>
                  <td><span className="ellipse auteur" title={x.ajoute_par ?? ''}>{x.ajoute_par ?? '—'}</span></td>
                  <td><Validite d={x} /></td>
                  <td className="droite actions">
                    <button className="mini" onClick={() => ouvrir.mutate(x.id)}>{t('doc.ouvrir')}</button>
                    {d.peut_ecrire && <>
                      <button className="mini icone" title={t('doc.nouvelleVersion')} aria-label={t('doc.nouvelleVersion')} onClick={() => { setCibleVersion(x); versionRef.current?.click(); }}><Icone nom="upload" taille={14} /></button>
                      <button className="mini icone" title={t('doc.supprimer')} aria-label={t('doc.supprimer')} onClick={() => setSupprimer(x)}><Icone nom="trash" taille={14} /></button>
                    </>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {docs.length === 0 && <Vide>{t('doc.aucun')}</Vide>}
          <MessageErreur erreur={nouvelleVersion.error ?? ouvrir.error} />
          {d.peut_ecrire && (
            <div style={{ padding: 16 }}>
              <ZoneDepot texte={t('doc.deposer', { max: d.taille_max_mo })} accept={ACCEPT} onFichier={(f) => setEnvoi({ fichier: f })} />
            </div>
          )}
        </div>
      </div>
      <input ref={versionRef} type="file" accept={ACCEPT} hidden onChange={(ev) => { const f = ev.target.files?.[0]; if (f && cibleVersion) nouvelleVersion.mutate({ id: cibleVersion.id, f }); ev.target.value = ''; }} />
      {envoi && <Envoi employeId={employeId} fichier={envoi.fichier} dossierInitial={courant || 'autres'} dossiers={dossiers} onFermer={() => setEnvoi(null)} />}
      {versions && <Versions doc={versions} onFermer={() => setVersions(null)} />}
      {supprimer && <Confirmation danger message={t('doc.confirmerSuppression', { nom: supprimer.nom })} libelleOui={t('doc.supprimer')} onOui={() => suppr.mutate(supprimer.id)} onNon={() => setSupprimer(null)} />}
    </>
  );
}

/** Choix d'un employé par recherche (liste des employés visibles). */
export function ChoixEmploye({ valeur, onChoix }: { valeur: string; onChoix: (id: string) => void }) {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const liste = useQuery({ queryKey: ['employes-choix-q', q], queryFn: () => get<any>(`/employes?statut=actif&par_page=30&q=${encodeURIComponent(q)}`) });
  return (
    <div className="choix-employe">
      <input type="search" aria-label={t('doc.rechercherEmploye')} placeholder={t('doc.rechercherEmploye')} value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="choix-liste">
        {(liste.data?.data ?? []).map((e: any) => (
          <button key={e.id} className={'personne' + (valeur === e.id ? ' actif' : '')} onClick={() => onChoix(e.id)}>
            <Avatar nom={e.nom} prenoms={e.prenoms} /><span><strong>{e.prenoms} {e.nom}</strong><small>{e.matricule}</small></span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Page « Documents » : dossier d'un employé choisi, ou échéances de tout le périmètre. */
export default function Documents() {
  const { t, i18n } = useTranslation();
  const { moi } = useAuth();
  const [params, setParams] = useSearchParams();
  const soi = moi?.droits?.documents?.perimetre === 'soi';
  const employe = params.get('employe') ?? (soi ? moi?.utilisateur.employe_id ?? '' : '');
  const vue = params.get('vue') === 'echeances' ? 'echeances' : 'dossier';
  const ech = useQuery({ queryKey: ['documents', 'echeances'], queryFn: () => get<any[]>('/documents/echeances?jours=60'), enabled: !soi });
  const nb = ech.data?.length ?? 0;

  if (soi) return employe ? <DossierDocuments employeId={employe} avecEntete /> : <Vide>{t('doc.aucunEmploye')}</Vide>;
  return (
    <>
      {vue === 'dossier' && employe ? (
        <>
          <p className="fil"><button className="lien" onClick={() => setParams({})}>← {t('doc.choisirEmploye')}</button></p>
          <DossierDocuments employeId={employe} avecEntete />
        </>
      ) : (
        <>
          <Entete titre={t('doc.titre')} sous={t('doc.sousPage')} />
          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={vue === 'dossier'} className={vue === 'dossier' ? 'actif' : ''} onClick={() => setParams({})}>{t('doc.choisirEmploye')}</button>
            <button role="tab" aria-selected={vue === 'echeances'} className={vue === 'echeances' ? 'actif' : ''} onClick={() => setParams({ vue: 'echeances' })}>
              {t('doc.echeances')}{nb > 0 && <span className="compteur">{nb}</span>}
            </button>
          </div>
          {vue === 'dossier' && <div className="card"><ChoixEmploye valeur={employe} onChoix={(id) => setParams({ employe: id })} /></div>}
          {vue === 'echeances' && (
            <div className="card flush">
              <h3 className="docs-titre">{t('doc.echeancesSous', { n: 60 })}</h3>
              <table>
                <thead><tr><th>{t('doc.employe')}</th><th>{t('doc.document')}</th><th>{t('doc.dossier')}</th><th>{t('doc.validite')}</th><th /></tr></thead>
                <tbody>
                  {(ech.data ?? []).map((x) => (
                    <tr key={x.id}>
                      <td><Link to={`/documents?employe=${x.employe.id}`} className="personne"><Avatar nom={x.employe.nom} prenoms={x.employe.prenoms} /><span><strong>{x.employe.prenoms} {x.employe.nom}</strong><small>{x.employe.matricule}</small></span></Link></td>
                      <td><strong>{x.nom}</strong></td>
                      <td>{t(`doc.dossiers.${x.dossier}`)}</td>
                      <td><Validite d={x} /></td>
                      <td className="droite"><Link className="mini btn sec" to={`/documents?employe=${x.employe.id}`}>{t('doc.ouvrir')}</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {nb === 0 && <Vide>{t('doc.aucuneEcheance')}</Vide>}
              <p className="muted" style={{ padding: '0 16px 12px' }}>{dateLocale(new Date().toISOString().slice(0, 10), i18n.language)}</p>
            </div>
          )}
        </>
      )}
    </>
  );
}
export { DOSSIERS };
