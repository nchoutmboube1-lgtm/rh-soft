import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { get, post } from '../api';
import { Avatar, Champ, Entete, MessageErreur, Modale, Pastille, Vide, dateLocale, libelle } from '../ui';
import { jourMois, nombre, resumeDemande } from '../temps';
import { TON_STATUT } from './Conges';

/** Demandes que l'utilisateur peut valider maintenant : valider ou refuser avec un motif. */
export function AValider({ limite }: { limite?: number }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const qc = useQueryClient();
  const [refus, setRefus] = useState<any>(null);
  const [motif, setMotif] = useState('');
  const q = useQuery({ queryKey: ['a-valider'], queryFn: () => get<any[]>('/demandes/a-valider') });
  const fin = () => { setRefus(null); setMotif(''); ['a-valider', 'equipe', 'conges', 'feuilles', 'feuille', 'demandes-historique', 'notif-compte'].forEach((k) => void qc.invalidateQueries({ queryKey: [k] })); };
  const val = useMutation({ mutationFn: (id: string) => post(`/demandes/${id}/valider`), onSuccess: fin });
  const ref = useMutation({ mutationFn: () => post(`/demandes/${refus.id}/refuser`, { commentaire: motif }), onSuccess: fin });
  const liste = (q.data ?? []).slice(0, limite ?? 99);
  const depuis = (d: any) => Math.floor((Date.now() - new Date(d.etape_depuis ?? d.created_at).getTime()) / 3600000);
  return (
    <>
      {liste.length === 0 ? <Vide>{t('eq.rienAValider')}</Vide> : liste.map((d) => (
        <div className="li" key={d.id}>
          <Avatar nom={d.employe?.nom} prenoms={d.employe?.prenoms} />
          <div className="x">
            <b>{d.employe?.prenoms} {d.employe?.nom} · {t(`wf.types.${d.type}`).toLowerCase()}</b>
            <span>{resumeDemande(d.type, d.resume, t, lang)}{d.solde_apres !== undefined ? ` · ${t('eq.soldeApres', { n: nombre(d.solde_apres, lang) })}` : ''}
              {d.nb_etapes > 1 ? ` · ${t('eq.etape', { n: d.etape + 1, total: d.nb_etapes })}` : ''}
              {depuis(d) >= 48 ? <> · <span className="erreur" style={{ fontSize: 13 }}>{t('eq.depuisH', { n: depuis(d) })}</span></> : ''}</span>
            {d.objet?.commentaire && <span style={{ display: 'block' }}>« {d.objet.commentaire} »</span>}
          </div>
          <div className="actions">
            <button className="sm sec" onClick={() => setRefus(d)}>{t('eq.refuser')}</button>
            <button className="btn sm" disabled={val.isPending} onClick={() => val.mutate(d.id)}>{t('eq.valider')}</button>
          </div>
        </div>
      ))}
      <MessageErreur erreur={val.error} />
      {refus && (
        <Modale titre={t('eq.refuserTitre', { nom: `${refus.employe?.prenoms} ${refus.employe?.nom}` })} onFermer={() => setRefus(null)}>
          <form onSubmit={(e) => { e.preventDefault(); ref.mutate(); }}>
            <Champ label={t('eq.motif')}><textarea required rows={3} maxLength={500} value={motif} onChange={(e) => setMotif(e.target.value)} /></Champ>
            <MessageErreur erreur={ref.error} />
            <div className="modale-pied"><button type="button" onClick={() => setRefus(null)}>{t('app.annuler')}</button><button className="btn danger-plein" disabled={!motif.trim() || ref.isPending}>{t('eq.refuser')}</button></div>
          </form>
        </Modale>
      )}
    </>
  );
}

export default function Equipe() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const q = useQuery({ queryKey: ['equipe'], queryFn: () => get<any>('/equipe') });
  const d = q.data;
  return (
    <>
      <Entete titre={t('eq.titre')} sous={d ? t('eq.sous', { count: d.stats.effectif }) : ''}><Link className="btn sec" to="/presence">{t('eq.voirPlanning')}</Link></Entete>
      {!d ? <MessageErreur erreur={q.error} /> : <>
        <div className="g4">
          <div className="card kpi"><div className="t">{t('eq.presents')}</div><b>{d.stats.effectif - d.stats.absents} / {d.stats.effectif}</b><small>{t('eq.absentsAuj', { count: d.stats.absents })}</small></div>
          <div className="card kpi"><div className="t">{t('eq.aValider')}</div><b>{d.a_valider}</b><small>{t('eq.aValiderSous')}</small></div>
          <div className="card kpi"><div className="t">{t('eq.feuilles')}</div><b>{d.stats.feuilles_soumises}</b><small>{t('eq.feuillesSous')}</small></div>
          <div className="card kpi"><div className="t">{t('eq.echeances')}</div><b>{d.echeances.length}</b><small>{t('eq.echeancesSous')}</small></div>
        </div>
        <div className="g2">
          <div className="card"><h3>{t('eq.aValider')}</h3><AValider /></div>
          <div className="card"><h3>{t('eq.congesEquipe')}</h3>
            {d.absences.length === 0 ? <Vide>{t('eq.aucuneAbsence')}</Vide> : d.absences.map((a: any) => (
              <div className="li" key={a.id}><Pastille ton="ambre">{jourMois(a.date_debut, lang)}</Pastille><div className="x"><b>{a.employe}</b><span>{t(`cg.types.${a.type}`)} · {t('eq.jusquau', { date: jourMois(a.date_fin, lang) })} · {nombre(a.nb_jours, lang)} {t('cg.j')}</span></div></div>
            ))}
            <p className="note">{t('eq.alerteSeuil')}</p>
          </div>
        </div>
        {d.echeances.length > 0 && (
          <div className="card"><h3>{t('eq.echeances')}</h3>
            {d.echeances.map((c: any) => (
              <div className="li" key={c.id}><div className="x"><b>{c.employe}</b><span>{c.fin_essai && c.fin_essai >= new Date().toISOString().slice(0, 10) ? t('eq.finEssai', { date: dateLocale(c.fin_essai, lang) }) : t('eq.finContrat', { type: c.type, date: dateLocale(c.date_fin, lang) })}</span></div></div>
            ))}
          </div>
        )}
        <div className="card flush"><h3>{t('eq.membres')}</h3>
          <div className="tablewrap" style={{ border: 0 }}><table>
            <thead><tr><th>{t('doc.employe')}</th><th>{t('eq.emploi')}</th><th>{t('pr.solde')}</th><th>{t('eq.feuilleSemaine')}</th><th>{t('eq.aujourdhui')}</th></tr></thead>
            <tbody>{d.membres.map((m: any) => (
              <tr key={m.id}>
                <td><Link to={`/employes/${m.id}`} className="personne"><Avatar nom={m.nom} prenoms={m.prenoms} /><span><strong>{m.prenoms} {m.nom}</strong><small>{m.matricule}</small></span></Link></td>
                <td>{libelle(m.emploi, lang) || '—'}</td><td>{nombre(m.solde, lang)} {t('cg.j')}</td>
                <td><Link to={`/feuilles-de-temps?employe=${m.id}`}><Pastille ton={TON_STATUT[m.feuille]}>{t(`ft.statuts.${m.feuille}`)}</Pastille></Link></td>
                <td>{m.absent ? <Pastille ton="ambre">{t('eq.absent')}</Pastille> : <Pastille ton="vert">{t('eq.present')}</Pastille>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        </div>
      </>}
    </>
  );
}
