import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { get, post } from '../api';
import { useAuth } from '../auth';
import { Avatar, Champ, Confirmation, Entete, MessageErreur, Pastille, Vide, dateLocale } from '../ui';
import { ajouterJours, aujourdhui, jourMois, nombre } from '../temps';

export const TON_STATUT: Record<string, 'vert' | 'ambre' | 'rouge' | 'gris' | 'bleu'> = {
  valide: 'vert', validee: 'vert', en_attente: 'ambre', soumise: 'ambre', refuse: 'rouge', refusee: 'rouge', annule: 'gris', annulee: 'gris', brouillon: 'bleu', nouvelle: 'gris',
};

/** Libellé d'une étape de circuit : nom de la personne ou du rôle, et sa fonction. */
export function libelleEtape(e: any, t: (k: string, o?: any) => string) {
  const qui = e.type === 'role' ? t(`roleNoms.${e.role}`, { defaultValue: e.role }) : e.nom ?? t(`wf.etapes.${e.type}`);
  return { titre: t(`wf.titreEtape.${e.type}`), qui: e.type === 'role' ? qui : `${qui}, ${t(`wf.etapes.${e.type}`).toLowerCase()}` };
}

/** Liste des congés (les siens, ou ceux du périmètre) avec annulation. */
export function ListeConges({ employeId, titre }: { employeId?: string; titre?: string }) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const { moi, peut } = useAuth();
  const [annuler, setAnnuler] = useState<any>(null);
  const q = useQuery({ queryKey: ['conges', employeId ?? 'tous'], queryFn: () => get<any[]>(`/conges${employeId ? `?employe_id=${employeId}` : ''}`) });
  const m = useMutation({ mutationFn: (id: string) => post(`/conges/${id}/annuler`), onSuccess: () => { setAnnuler(null); void qc.invalidateQueries({ queryKey: ['conges'] }); void qc.invalidateQueries({ queryKey: ['conge-solde'] }); } });
  const gestion = peut('conges', 'validation');
  const autres = (q.data ?? []).some((c) => c.employe_id !== moi?.utilisateur.employe_id);
  const annulable = (c: any) => (c.statut === 'en_attente' && (c.employe_id === moi?.utilisateur.employe_id || gestion)) || (c.statut === 'valide' && gestion && c.date_debut > aujourdhui());
  return (
    <div className="card flush">
      <h3>{titre ?? t('cg.mesConges')}</h3>
      {(q.data ?? []).length === 0 ? <div style={{ padding: 16 }}><Vide>{t('cg.aucun')}</Vide></div> : (
        <div className="tablewrap"><table>
          <thead><tr>{autres && <th>{t('doc.employe')}</th>}<th>{t('cg.type')}</th><th>{t('cg.du')}</th><th>{t('cg.au')}</th><th>{t('cg.jours')}</th><th>{t('cg.statut')}</th><th /></tr></thead>
          <tbody>
            {(q.data ?? []).map((c) => (
              <tr key={c.id}>
                {autres && <td><span className="personne"><Avatar nom={c.employe?.nom} prenoms={c.employe?.prenoms} /><span><strong>{c.employe?.prenoms} {c.employe?.nom}</strong><small>{c.employe?.matricule}</small></span></span></td>}
                <td>{t(`cg.types.${c.type}`)}{c.commentaire && <small className="muted" style={{ display: 'block' }}>{c.commentaire}</small>}</td>
                <td>{dateLocale(c.date_debut, i18n.language)}</td>
                <td>{dateLocale(c.date_fin, i18n.language)}</td>
                <td>{nombre(c.nb_jours, i18n.language)} {t('cg.j')}</td>
                <td><Pastille ton={TON_STATUT[c.statut]}>{t(`cg.statuts.${c.statut}`)}</Pastille></td>
                <td style={{ textAlign: 'right' }}>{annulable(c) && <button className="sm" onClick={() => setAnnuler(c)}>{t('cg.annulerDemande')}</button>}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
      <MessageErreur erreur={m.error} />
      {annuler && <Confirmation message={t('cg.confirmerAnnulation')} libelleOui={t('cg.annulerDemande')} danger onNon={() => setAnnuler(null)} onOui={() => m.mutate(annuler.id)} />}
    </div>
  );
}

export default function Conges() {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const { moi, peut } = useAuth();
  const [params] = useSearchParams();
  const lang = i18n.language;
  const pourAutrui = peut('conges', 'ecriture') && moi?.droits?.conges?.perimetre !== 'soi';
  const [employe, setEmploye] = useState(params.get('employe') ?? moi?.utilisateur.employe_id ?? '');
  const debutDefaut = ajouterJours(aujourdhui(), 14);
  const [f, setF] = useState({ type: 'annuel', date_debut: debutDefaut, date_fin: ajouterJours(debutDefaut, 4), commentaire: '' });
  const [envoye, setEnvoye] = useState(false);
  const types = useQuery({ queryKey: ['conge-types'], queryFn: () => get<any[]>('/conges/types'), staleTime: Infinity });
  const emps = useQuery({ queryKey: ['employes-choix-200'], queryFn: () => get<any>('/employes?statut=actif&par_page=200'), enabled: pourAutrui });
  const valide = !!employe && f.date_debut && f.date_fin && f.date_fin >= f.date_debut;
  const corps = useMemo(() => ({ ...f, employe_id: employe }), [f, employe]);
  const sim = useQuery({ queryKey: ['conge-sim', corps], queryFn: () => post<any>('/conges/simuler', corps), enabled: !!valide, retry: false });
  const envoi = useMutation({
    mutationFn: () => post('/conges', corps),
    onSuccess: () => { setEnvoye(true); setF({ ...f, commentaire: '' }); void qc.invalidateQueries({ queryKey: ['conges'] }); void qc.invalidateQueries({ queryKey: ['conge-sim'] }); },
  });
  useEffect(() => { setEnvoye(false); }, [f.type, f.date_debut, f.date_fin, employe]);
  const s = sim.data;
  const typeDef = (types.data ?? []).find((x) => x.code === f.type);
  const nomEmp = pourAutrui ? (emps.data?.data ?? []).find((e: any) => e.id === employe) : null;
  const circuit: any[] = s?.circuit ?? [];
  const sous = circuit.length ? t('cg.sousCircuit', { etapes: circuit.map((e) => libelleEtape(e, t).titre.toLowerCase()).join(t('cg.puis')) }) : t('cg.sousAuto');

  return (
    <>
      <Entete titre={t('cg.titre')} sous={sous} />
      {!employe && !pourAutrui ? <Vide>{t('erreurs.aucun_employe_lie')}</Vide> : (
        <div className="g2">
          <div className="card">
            <form className="grille-form" onSubmit={(e) => { e.preventDefault(); envoi.mutate(); }}>
              {pourAutrui && (
                <div className="full"><Champ label={t('doc.employe')}>
                  <select required value={employe} onChange={(e) => setEmploye(e.target.value)}>
                    <option value="">{t('doc.choisirEmploye')}</option>
                    {(emps.data?.data ?? []).map((e: any) => <option key={e.id} value={e.id}>{e.prenoms} {e.nom} · {e.matricule}</option>)}
                  </select>
                </Champ></div>
              )}
              <div className="full"><Champ label={t('cg.type')}>
                <select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
                  {(types.data ?? [{ code: 'annuel' }]).map((x) => <option key={x.code} value={x.code}>{t(`cg.types.${x.code}`)}</option>)}
                </select>
              </Champ></div>
              <Champ label={t('cg.du')}><input type="date" required value={f.date_debut} onChange={(e) => setF({ ...f, date_debut: e.target.value, date_fin: f.date_fin < e.target.value ? e.target.value : f.date_fin })} /></Champ>
              <Champ label={t('cg.auInclus')}><input type="date" required min={f.date_debut} value={f.date_fin} onChange={(e) => setF({ ...f, date_fin: e.target.value })} /></Champ>
              <div className="full"><Champ label={t('cg.commentaire')}><textarea rows={2} maxLength={500} value={f.commentaire} onChange={(e) => setF({ ...f, commentaire: e.target.value })} /></Champ></div>
              <div className="full sum">
                <div><small>{t('cg.soldeActuel')}</small><b>{s ? `${nombre(s.solde_actuel, lang)} ${t('cg.j')}` : '—'}</b></div>
                <div><small>{t(s?.decompte === 'ouvres' ? 'cg.joursOuvres' : 'cg.joursOuvrables')}</small><b>{s ? `${nombre(s.jours, lang)} ${t('cg.j')}` : '—'}</b></div>
                <div><small>{t('cg.soldeApres')}</small><b className={s?.solde_apres < 0 ? 'neg' : ''}>{s && s.solde_apres !== null ? `${nombre(s.solde_apres, lang)} ${t('cg.j')}` : typeDef && !typeDef.solde ? t('cg.horsSolde') : '—'}</b></div>
              </div>
              <div className="full note" style={{ margin: 0 }}>
                {s && Object.keys(s.feries ?? {}).map((d) => <div key={d}>{t('cg.ferieNonDecompte', { date: jourMois(d, lang) })}</div>)}
                {typeDef?.max_jours && <div>{t('cg.maxJours', { n: typeDef.max_jours })}</div>}
                {s?.chevauchement && <div className="erreur">{t('erreurs.conge_chevauchement')}</div>}
                {s && s.solde_apres !== null && s.solde_apres < 0 && <div className="erreur">{t('erreurs.solde_insuffisant')}</div>}
              </div>
              <MessageErreur erreur={envoi.error} />
              {envoye && <div className="full"><Pastille ton="vert">{t('cg.envoyee')}</Pastille></div>}
              <div className="full modale-pied" style={{ margin: 0 }}>
                <button type="button" onClick={() => setF({ type: 'annuel', date_debut: debutDefaut, date_fin: ajouterJours(debutDefaut, 4), commentaire: '' })}>{t('app.annuler')}</button>
                <button type="submit" className="btn" disabled={!valide || envoi.isPending || !!s?.chevauchement}>{t('cg.envoyer')}</button>
              </div>
            </form>
          </div>
          <div className="card">
            <h3>{t('wf.circuit')}</h3>
            <ol className="flow">
              <li><span className="dot c">1</span><div><b>{t('wf.demandeCreee')}</b><span>{nomEmp ? `${nomEmp.prenoms} ${nomEmp.nom}` : t('wf.vous')} · {t('cg.statuts.brouillon').toLowerCase()}</span></div></li>
              {circuit.map((e, i) => {
                const l = libelleEtape(e, t);
                return <li key={i}><span className="dot">{i + 2}</span><div><b>{l.titre}</b><span>{l.qui}{e.delai_heures ? ` · ${t('wf.sousDelai', { n: e.delai_heures })}` : ''}</span></div></li>;
              })}
              <li><span className="dot">{circuit.length + 2}</span><div><b>{t('wf.priseEnCompte')}</b><span>{t('wf.priseEnCompteSous')}</span></div></li>
            </ol>
          </div>
        </div>
      )}
      <ListeConges titre={pourAutrui ? t('cg.congesPerimetre') : undefined} employeId={pourAutrui ? undefined : employe || undefined} />
    </>
  );
}
