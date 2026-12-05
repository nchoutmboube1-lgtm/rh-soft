import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { get, post, put } from '../api';
import { useAuth } from '../auth';
import { Avatar, Champ, Entete, Icone, MessageErreur, Modale, Vide, libelle } from '../ui';
import { ajouterJours, aujourdhui, jourCourt, jourMois, lundiDe, nombre } from '../temps';

/** Contenu d'une case du planning : congé, férié, horaire, pointage. */
function Case({ c }: { c: any }) {
  const { t } = useTranslation();
  if (c.conge) return <span className="sh s-conge">{t(`cg.types.${c.conge.type}`)}{c.conge.statut !== 'valide' && <small>{t('cg.statuts.en_attente')}</small>}</span>;
  if (c.ferie && !c.horaire) return <span className="sh s-ferie">{t('ft.ferie')}</span>;
  if (!c.horaire && !c.pointage) return null;
  return (
    <span className={`sh s-${c.horaire ?? 'repos'}`}>
      {c.horaire ? t(`pr.horaires.${c.horaire}`) : t('pr.pointe')}
      {c.debut && c.horaire !== 'repos' && <small>{c.debut} – {c.fin}</small>}
      {c.pointage && <small className={c.retard ? 'retard' : ''}>{c.pointage.arrivee ?? '··'} → {c.pointage.depart ?? '··'}{c.retard ? ` · ${t('pr.retard')}` : ''}</small>}
    </span>
  );
}

function Affecter({ planning, initial, onFermer }: { planning: any; initial?: { employe: string; jour: string; case?: any }; onFermer: () => void }) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const [employe, setEmploye] = useState(initial?.employe ?? '');
  const [jours, setJours] = useState<string[]>(initial ? [initial.jour] : planning.jours.slice(0, 5));
  const [horaire, setHoraire] = useState(initial?.case?.horaire ?? 'journee');
  const [arrivee, setArrivee] = useState(initial?.case?.pointage?.arrivee ?? '');
  const [depart, setDepart] = useState(initial?.case?.pointage?.depart ?? '');
  const m = useMutation({
    mutationFn: async () => {
      await put('/temps/affectations', { employe_id: employe, jours, horaire: horaire || null });
      if (initial && (arrivee || depart)) await post('/temps/pointages', { employe_id: employe, jour: initial.jour, ...(arrivee ? { arrivee } : {}), ...(depart ? { depart } : {}) });
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['planning'] }); onFermer(); },
  });
  return (
    <Modale titre={t('pr.affecter')} onFermer={onFermer}>
      <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
        <div className="grille-form">
          <div className="full"><Champ label={t('doc.employe')}>
            <select required value={employe} disabled={!!initial} onChange={(e) => setEmploye(e.target.value)}>
              <option value="">{t('doc.choisirEmploye')}</option>
              {planning.lignes.map((l: any) => <option key={l.employe.id} value={l.employe.id}>{l.employe.prenoms} {l.employe.nom}</option>)}
            </select>
          </Champ></div>
          <div className="full"><Champ label={t('pr.jours')}>
            <div className="filtres" style={{ margin: 0 }}>
              {planning.jours.map((j: string) => (
                <button type="button" key={j} className={jours.includes(j) ? 'actif' : ''} aria-pressed={jours.includes(j)} disabled={!!initial}
                  onClick={() => setJours(jours.includes(j) ? jours.filter((x) => x !== j) : [...jours, j])}>{jourCourt(j, i18n.language)}</button>
              ))}
            </div>
          </Champ></div>
          <div className="full"><Champ label={t('pr.horaire')}>
            <select value={horaire} onChange={(e) => setHoraire(e.target.value)}>
              <option value="">{t('pr.aucunHoraire')}</option>
              {planning.horaires.map((h: any) => <option key={h.code} value={h.code}>{t(`pr.horaires.${h.code}`)}{h.debut ? ` · ${h.debut} – ${h.fin}` : ''}</option>)}
            </select>
          </Champ></div>
          {initial && <>
            <Champ label={t('pr.arrivee')}><input type="time" value={arrivee} onChange={(e) => setArrivee(e.target.value)} /></Champ>
            <Champ label={t('pr.depart')}><input type="time" value={depart} onChange={(e) => setDepart(e.target.value)} /></Champ>
          </>}
        </div>
        <MessageErreur erreur={m.error} />
        <div className="modale-pied"><button type="button" onClick={onFermer}>{t('app.annuler')}</button><button className="btn" disabled={!employe || !jours.length || m.isPending}>{t('app.enregistrer')}</button></div>
      </form>
    </Modale>
  );
}

export default function Presence() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { peut, moi } = useAuth();
  const [params, setParams] = useSearchParams();
  const semaine = lundiDe(params.get('semaine') ?? undefined);
  const unite = params.get('unite') ?? '';
  const [modale, setModale] = useState<null | { employe: string; jour: string; case?: any } | 'nouveau'>(null);
  const unites = useQuery({ queryKey: ['unites'], queryFn: () => get<any[]>('/organisation/unites'), enabled: peut('organisation') });
  const q = useQuery({ queryKey: ['planning', semaine, unite], queryFn: () => get<any>(`/temps/planning?semaine=${semaine}${unite ? `&unite_org_id=${unite}` : ''}`) });
  const p = q.data;
  const auj = aujourdhui();
  const aller = (x: Record<string, string>) => setParams({ semaine, ...(unite ? { unite } : {}), ...x });
  const tous = moi?.droits?.temps?.perimetre === 'entreprise' ? t('pr.toutes') : t('pr.monPerimetre');
  const nomUnite = libelle((unites.data ?? []).find((u) => u.id === unite)?.libelle, lang) || tous;
  const s = p?.stats;
  const pct = s?.effectif ? Math.round((s.presents / s.effectif) * 100) : 0;
  return (
    <>
      <Entete titre={t('pr.titre')} sous={`${nomUnite} · ${t('pr.semaineDu', { date: jourMois(semaine, lang) })} · ${t('pr.sources')}`}>
        {(unites.data ?? []).length > 0 && (
          <select aria-label={t('pr.equipe')} value={unite} onChange={(e) => aller({ unite: e.target.value })}>
            <option value="">{t('pr.equipe')} : {tous}</option>
            {(unites.data ?? []).map((u) => <option key={u.id} value={u.id}>{t('pr.equipe')} : {libelle(u.libelle, lang)}</option>)}
          </select>
        )}
        <button className="sec" aria-label={t('ft.precedente')} title={t('ft.precedente')} onClick={() => aller({ semaine: ajouterJours(semaine, -7) })}>‹</button>
        <button className="sec" aria-label={t('ft.suivante')} title={t('ft.suivante')} onClick={() => aller({ semaine: ajouterJours(semaine, 7) })}>›</button>
        {p?.modifiable && <button className="btn" onClick={() => setModale('nouveau')}><Icone nom="plus" />{t('pr.affecter')}</button>}
      </Entete>
      {!p ? <MessageErreur erreur={q.error} /> : <>
        <div className="g4">
          <div className="card kpi"><div className="t">{t('pr.presents')}</div><b>{s.presents}</b><small>{t('pr.surEffectif', { n: s.effectif, p: pct })}</small></div>
          <div className="card kpi"><div className="t">{t('pr.retards')}</div><b>{s.retards}</b><small>{t('pr.retardsSous')}</small></div>
          <div className="card kpi"><div className="t">{t('pr.absents')}</div><b>{s.absents}</b><small>{t('pr.absentsSous')}</small></div>
          <div className="card kpi"><div className="t">{t('pr.heuresSemaine')}</div><b>{nombre(s.heures_planifiees, lang)} h</b><small>{t('pr.heuresSemaineSous', { p: nombre(s.heures_pointees, lang), s: nombre(s.heures_sup, lang) })}</small></div>
        </div>
        {p.alertes.length > 0 && <div className="card" role="status">{p.alertes.map((a: any, i: number) => <div key={i} className="erreur" style={{ margin: 0 }}>{t('pr.alerte', { date: jourMois(a.jour, lang), n: a.nb, unite: libelle(a.unite, lang) || '—' })}</div>)}</div>}
        <div className="card flush"><h3>{t('pr.planning')}</h3>
          {p.lignes.length === 0 ? <div style={{ padding: 16 }}><Vide>{t('pr.aucun')}</Vide></div> : (
            <div className="tablewrap" style={{ border: 0 }}><table className="pl">
              <thead><tr><th>{t('doc.employe')}</th>{p.jours.map((j: string) => <th key={j} className={j === auj ? 'today' : ''}>{jourCourt(j, lang)}{j === auj ? ` · ${t('pr.aujourdhui')}` : ''}</th>)}</tr></thead>
              <tbody>{p.lignes.map((l: any) => (
                <tr key={l.employe.id}>
                  <td><b>{l.employe.prenoms} {l.employe.nom}</b><span>{l.employe.matricule}</span></td>
                  {l.jours.map((c: any) => (
                    <td key={c.jour} className={c.jour === auj ? 'today' : ''}>
                      {p.modifiable && !c.conge ? <button className="case" aria-label={`${l.employe.prenoms} ${l.employe.nom} ${jourCourt(c.jour, lang)}`} onClick={() => setModale({ employe: l.employe.id, jour: c.jour, case: c })}><Case c={c} /></button> : <Case c={c} />}
                    </td>
                  ))}
                </tr>
              ))}</tbody>
            </table></div>
          )}
          <div className="legende" style={{ padding: '0 16px 14px' }}>
            {p.horaires.filter((h: any) => h.code !== 'repos').map((h: any) => <span key={h.code}><span className={`sh inline s-${h.code}`}>{t(`pr.horaires.${h.code}`)}</span> {h.debut ? `${h.debut} – ${h.fin}` : ''}</span>)}
            <span><span className="sh inline s-conge">{t('pr.conge')}</span></span><span><span className="sh inline s-ferie">{t('ft.ferie')}</span></span><span><span className="sh inline s-repos">{t('pr.horaires.repos')}</span></span>
          </div>
        </div>
        <div className="card flush"><h3>{t('pr.compteurs', { date: jourMois(p.jours[6], lang) })}</h3>
          <div className="tablewrap" style={{ border: 0 }}><table>
            <thead><tr><th>{t('doc.employe')}</th><th>{t('pr.acquis')}</th><th>{t('pr.pris')}</th><th>{t('pr.solde')}</th><th>{t('pr.supMois')}</th><th>{t('pr.retardsMois')}</th></tr></thead>
            <tbody>{p.lignes.map((l: any) => (
              <tr key={l.employe.id}>
                <td><span className="personne"><Avatar nom={l.employe.nom} prenoms={l.employe.prenoms} /><span><strong>{l.employe.prenoms} {l.employe.nom}</strong><small>{l.employe.matricule}</small></span></span></td>
                <td>{nombre(l.compteurs.acquis, lang)} {t('cg.j')}</td><td>{nombre(l.compteurs.pris, lang)} {t('cg.j')}</td><td><strong>{nombre(l.compteurs.solde, lang)} {t('cg.j')}</strong></td>
                <td>{nombre(l.compteurs.heures_sup_mois, lang)} h</td><td>{l.compteurs.retards_mois}</td>
              </tr>
            ))}</tbody>
          </table></div>
          <p className="note" style={{ padding: '0 16px 14px', margin: 0 }}>{t('pr.compteursNote')}</p>
        </div>
      </>}
      {modale && p && <Affecter planning={p} initial={modale === 'nouveau' ? undefined : modale} onFermer={() => setModale(null)} />}
    </>
  );
}
