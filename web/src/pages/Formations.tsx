import { FormEvent, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { del, get, post, put } from '../api';
import { Avatar, Champ, Entete, Icone, MessageErreur, Modale, Pastille, Vide, argent, dateLocale } from '../ui';
import { Etoiles } from './Recrutement';

const DOMAINES = ['metier', 'securite', 'management', 'informatique', 'langues', 'reglementaire'];
const TON_STATUT: Record<string, 'bleu' | 'vert' | 'gris' | 'ambre' | 'rouge'> = { planifiee: 'bleu', terminee: 'vert', annulee: 'gris', demandee: 'ambre', inscrit: 'bleu', present: 'vert', absent: 'rouge', refusee: 'gris' };
const VIDE = { intitule: '', organisme: '', domaine: 'metier', modalite: 'presentiel', date_debut: '', date_fin: '', duree_heures: 7, lieu: '', cout: 0, places: 10, statut: 'planifiee', description: '' };
const jour = (d: string | null) => (d ?? '').slice(0, 10);

export default function Formations() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const annee = Number(params.get('annee') ?? new Date().getFullYear());
  const q = useQuery({ queryKey: ['formations', annee], queryFn: () => get<any>(`/formations?annee=${annee}`) });
  const [form, setForm] = useState<any | null>(null);
  const [demande, setDemande] = useState<any | null>(null);
  const ouverte = params.get('id');
  const ecrire = !!q.data?.peut_ecrire;
  const enreg = useMutation({
    mutationFn: (d: any) => d.id ? put(`/formations/${d.id}`, d) : post('/formations', d),
    onSuccess: () => { setForm(null); void qc.invalidateQueries({ queryKey: ['formations'] }); void qc.invalidateQueries({ queryKey: ['formation'] }); },
  });
  const demander = useMutation({ mutationFn: (d: any) => post(`/formations/${d.id}/demander`, { commentaire: d.commentaire || null }), onSuccess: () => { setDemande(null); void qc.invalidateQueries({ queryKey: ['formations'] }); } });
  const st = q.data?.stats;
  const liste: any[] = q.data?.formations ?? [];
  const aller = (p: Record<string, string>) => setParams({ annee: String(annee), ...p });
  return (
    <>
      <Entete titre={t('fo.titre')} sous={t('fo.sous')}>
        <select aria-label={t('fo.annee')} value={annee} onChange={(e) => setParams({ annee: e.target.value })}>{[0, 1, 2].map((n) => { const a = new Date().getFullYear() + 1 - n; return <option key={a}>{a}</option>; })}</select>
        {ecrire && <button className="btn" onClick={() => { enreg.reset(); setForm({ ...VIDE }); }}><Icone nom="plus" />{t('fo.nouvelle')}</button>}
      </Entete>
      <MessageErreur erreur={q.error} />
      <div className="g4">
        <div className="card kpi"><div className="t">{t('fo.kSessions')}<i><Icone nom="calendar" /></i></div><b>{st?.sessions ?? '—'}</b><small>{t('fo.kSessionsAide', { annee })}</small></div>
        <div className="card kpi"><div className="t">{t('fo.kHeures')}<i><Icone nom="clock" /></i></div><b>{st ? Math.round(st.heures) : '—'}</b><small>{t('fo.kHeuresAide')}</small></div>
        <div className="card kpi"><div className="t">{t('fo.kBudget')}<i><Icone nom="wallet" /></i></div><b style={{ fontSize: 22 }}>{st ? argent(st.budget_engage, lang) : '—'}</b><small>{t('fo.kBudgetAide')}</small></div>
        <div className="card kpi"><div className="t">{t('fo.kDemandes')}<i><Icone nom="bell" /></i></div><b>{st?.demandes ?? '—'}</b><small>{t('fo.kDemandesAide')}</small></div>
      </div>
      <div className="card flush" style={{ marginTop: 14 }}>
        {liste.length === 0 ? <Vide>{t('fo.aucune')}</Vide> : (
          <div className="tablewrap"><table>
            <thead><tr><th>{t('fo.intitule')}</th><th>{t('fo.domaine')}</th><th>{t('fo.dates')}</th><th className="n">{t('fo.duree')}</th><th className="n">{t('fo.inscrits')}</th><th>{t('fo.satisfaction')}</th><th>{t('fo.statut')}</th><th /></tr></thead>
            <tbody>
              {liste.map((f) => (
                <tr key={f.id} className="cliquable" onClick={() => aller({ id: f.id })}>
                  <td><b>{f.intitule}</b><div className="muted petit">{f.organisme ?? '—'} · {t(`fo.modalites.${f.modalite}`)}</div></td>
                  <td>{t(`fo.domaines.${f.domaine}`)}</td>
                  <td>{dateLocale(f.date_debut, lang)}{jour(f.date_fin) !== jour(f.date_debut) ? ` → ${dateLocale(f.date_fin, lang)}` : ''}</td>
                  <td className="n">{Number(f.duree_heures)} h</td>
                  <td className="n">{f.inscrits}/{f.places}{f.demandes > 0 && <> <Pastille ton="ambre">{t('fo.nbDemandes', { count: f.demandes })}</Pastille></>}</td>
                  <td>{f.satisfaction ? <><Etoiles n={f.satisfaction} /> {f.satisfaction}</> : '—'}</td>
                  <td><Pastille ton={TON_STATUT[f.statut]}>{t(`fo.statuts.${f.statut}`)}</Pastille></td>
                  <td onClick={(e) => e.stopPropagation()} style={{ textAlign: 'right' }}>
                    {f.mon_statut ? <Pastille ton={TON_STATUT[f.mon_statut]}>{t(`fo.insc.${f.mon_statut}`)}</Pastille>
                      : f.statut === 'planifiee' && <button className="sm sec" onClick={() => { demander.reset(); setDemande({ id: f.id, intitule: f.intitule, commentaire: '' }); }}>{t('fo.demander')}</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div>
      {form && (
        <Modale titre={form.id ? t('fo.modifier') : t('fo.nouvelle')} onFermer={() => setForm(null)} large>
          <form onSubmit={(ev: FormEvent) => { ev.preventDefault(); enreg.mutate(form); }}>
            <div className="grille-form">
              <div className="full"><Champ label={t('fo.intitule')}><input required maxLength={150} value={form.intitule} onChange={(e) => setForm({ ...form, intitule: e.target.value })} /></Champ></div>
              <Champ label={t('fo.organisme')}><input value={form.organisme ?? ''} onChange={(e) => setForm({ ...form, organisme: e.target.value })} /></Champ>
              <Champ label={t('fo.domaine')}><select value={form.domaine} onChange={(e) => setForm({ ...form, domaine: e.target.value })}>{DOMAINES.map((d) => <option key={d} value={d}>{t(`fo.domaines.${d}`)}</option>)}</select></Champ>
              <Champ label={t('fo.modalite')}><select value={form.modalite} onChange={(e) => setForm({ ...form, modalite: e.target.value })}>{['presentiel', 'distanciel', 'mixte'].map((d) => <option key={d} value={d}>{t(`fo.modalites.${d}`)}</option>)}</select></Champ>
              <Champ label={t('fo.lieu')}><input value={form.lieu ?? ''} onChange={(e) => setForm({ ...form, lieu: e.target.value })} /></Champ>
              <Champ label={t('fo.debut')}><input type="date" required value={jour(form.date_debut)} onChange={(e) => setForm({ ...form, date_debut: e.target.value, date_fin: form.date_fin || e.target.value })} /></Champ>
              <Champ label={t('fo.fin')}><input type="date" required value={jour(form.date_fin)} onChange={(e) => setForm({ ...form, date_fin: e.target.value })} /></Champ>
              <Champ label={t('fo.dureeH')}><input type="number" min={0} step={0.5} required value={form.duree_heures} onChange={(e) => setForm({ ...form, duree_heures: Number(e.target.value) })} /></Champ>
              <Champ label={t('fo.places')}><input type="number" min={1} required value={form.places} onChange={(e) => setForm({ ...form, places: Number(e.target.value) })} /></Champ>
              <Champ label={t('fo.cout')}><input type="number" min={0} step={1} required value={form.cout} onChange={(e) => setForm({ ...form, cout: Number(e.target.value) })} /></Champ>
              <Champ label={t('fo.statut')}><select value={form.statut} onChange={(e) => setForm({ ...form, statut: e.target.value })}>{['planifiee', 'terminee', 'annulee'].map((d) => <option key={d} value={d}>{t(`fo.statuts.${d}`)}</option>)}</select></Champ>
              <div className="full"><Champ label={t('fo.description')}><textarea rows={3} value={form.description ?? ''} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Champ></div>
            </div>
            <MessageErreur erreur={enreg.error} />
            <div className="modale-pied"><button type="button" className="sec" onClick={() => setForm(null)}>{t('app.annuler')}</button><button className="btn" disabled={enreg.isPending}>{t('app.enregistrer')}</button></div>
          </form>
        </Modale>
      )}
      {demande && (
        <Modale titre={t('fo.demanderTitre', { intitule: demande.intitule })} onFermer={() => setDemande(null)}>
          <form onSubmit={(ev: FormEvent) => { ev.preventDefault(); demander.mutate(demande); }}>
            <Champ label={t('fo.motivation')}><textarea rows={3} maxLength={500} value={demande.commentaire} onChange={(e) => setDemande({ ...demande, commentaire: e.target.value })} /></Champ>
            <MessageErreur erreur={demander.error} />
            <div className="modale-pied"><button type="button" className="sec" onClick={() => setDemande(null)}>{t('app.annuler')}</button><button className="btn" disabled={demander.isPending}>{t('fo.envoyerDemande')}</button></div>
          </form>
        </Modale>
      )}
      {ouverte && <DetailFormation id={ouverte} ecrire={ecrire} onModifier={(f) => { enreg.reset(); setForm(f); }} onFermer={() => setParams({ annee: String(annee) })} />}
    </>
  );
}

function DetailFormation({ id, ecrire, onModifier, onFermer }: { id: string; ecrire: boolean; onModifier: (f: any) => void; onFermer: () => void }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['formation', id], queryFn: () => get<any>(`/formations/${id}`) });
  const emps = useQuery({ queryKey: ['employes-choix-200'], queryFn: () => get<any>('/employes?statut=actif&par_page=200'), enabled: ecrire });
  const [choix, setChoix] = useState<string[]>([]);
  const maj = (d: any) => { qc.setQueryData(['formation', id], d); void qc.invalidateQueries({ queryKey: ['formations'] }); };
  const inscrire = useMutation({ mutationFn: () => post(`/formations/${id}/inscriptions`, { employe_ids: choix }), onSuccess: (d) => { setChoix([]); maj(d); } });
  const modifier = useMutation({ mutationFn: ({ ins, ...d }: any) => put(`/formations/inscriptions/${ins}`, d), onSuccess: maj });
  const retirer = useMutation({ mutationFn: (ins: string) => del(`/formations/inscriptions/${ins}`), onSuccess: () => { void qc.invalidateQueries({ queryKey: ['formation', id] }); void qc.invalidateQueries({ queryKey: ['formations'] }); } });
  const f = q.data;
  const dejaLa = new Set((f?.inscriptions ?? []).map((i: any) => i.employe_id));
  const dispo = (emps.data?.data ?? []).filter((e: any) => !dejaLa.has(e.id));
  return (
    <Modale titre={f?.intitule ?? '…'} onFermer={onFermer} large>
      {!f ? <MessageErreur erreur={q.error} /> : (
        <>
          <dl className="kv">
            <div><dt>{t('fo.dates')}</dt><dd>{dateLocale(f.date_debut, lang)} → {dateLocale(f.date_fin, lang)} · {Number(f.duree_heures)} h</dd></div>
            <div><dt>{t('fo.organisme')}</dt><dd>{f.organisme ?? '—'} · {t(`fo.modalites.${f.modalite}`)}{f.lieu ? ` · ${f.lieu}` : ''}</dd></div>
            <div><dt>{t('fo.domaine')}</dt><dd>{t(`fo.domaines.${f.domaine}`)}</dd></div>
            <div><dt>{t('fo.cout')}</dt><dd>{argent(f.cout, lang)}</dd></div>
            <div><dt>{t('fo.statut')}</dt><dd><Pastille ton={TON_STATUT[f.statut]}>{t(`fo.statuts.${f.statut}`)}</Pastille></dd></div>
          </dl>
          {f.description && <p className="muted petit" style={{ whiteSpace: 'pre-line' }}>{f.description}</p>}
          {ecrire && <div className="actions-sim"><button className="sec" onClick={() => onModifier({ ...f })}><Icone nom="edit" taille={14} />{t('app.modifier')}</button></div>}
          <h3 style={{ marginTop: 16 }}>{t('fo.participants')} <span className="muted" style={{ fontWeight: 400 }}>({f.inscriptions.filter((i: any) => ['inscrit', 'present', 'absent'].includes(i.statut)).length}/{f.places})</span></h3>
          {f.inscriptions.length === 0 && <p className="muted">{t('fo.aucunParticipant')}</p>}
          {f.inscriptions.map((i: any) => (
            <div className="li" key={i.id}>
              <span className="emp-cell" style={{ flex: 1 }}><Avatar nom={i.employe?.nom} prenoms={i.employe?.prenoms} /><span><b>{i.employe?.prenoms} {i.employe?.nom}</b><small>{i.employe?.matricule}{i.commentaire ? ` · « ${i.commentaire} »` : ''}</small></span></span>
              <span className="actions" style={{ flexWrap: "wrap", alignItems: "center" }}>
                <Pastille ton={TON_STATUT[i.statut]}>{t(`fo.insc.${i.statut}`)}</Pastille>
                {i.satisfaction && <Etoiles n={i.satisfaction} />}
                {ecrire && i.statut === 'demandee' && <><button className="sm btn" onClick={() => modifier.mutate({ ins: i.id, statut: 'inscrit' })}>{t('fo.accepter')}</button><button className="sm sec" onClick={() => modifier.mutate({ ins: i.id, statut: 'refusee' })}>{t('fo.refuser')}</button></>}
                {ecrire && ['inscrit', 'present', 'absent'].includes(i.statut) && (
                  <select aria-label={t('fo.presence')} className="sm" value={i.statut} onChange={(e) => modifier.mutate({ ins: i.id, statut: e.target.value, satisfaction: i.satisfaction })}>
                    {['inscrit', 'present', 'absent'].map((s) => <option key={s} value={s}>{t(`fo.insc.${s}`)}</option>)}
                  </select>
                )}
                {ecrire && i.statut === 'present' && (
                  <select aria-label={t('fo.satisfaction')} className="sm" value={i.satisfaction ?? ''} onChange={(e) => modifier.mutate({ ins: i.id, statut: 'present', satisfaction: e.target.value ? Number(e.target.value) : null })}>
                    <option value="">{t('fo.satisfaction')}</option>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{'★'.repeat(n)}</option>)}
                  </select>
                )}
                {ecrire && <button className="sm sec" title={t('fo.retirer')} aria-label={t('fo.retirer')} onClick={() => retirer.mutate(i.id)}><Icone nom="trash" taille={14} /></button>}
              </span>
            </div>
          ))}
          <MessageErreur erreur={modifier.error ?? retirer.error} />
          {ecrire && f.statut === 'planifiee' && (
            <form className="ligne-form" style={{ marginTop: 12 }} onSubmit={(ev: FormEvent) => { ev.preventDefault(); if (choix.length) inscrire.mutate(); }}>
              <select multiple aria-label={t('fo.inscrireEmployes')} size={Math.min(6, Math.max(3, dispo.length))} value={choix} onChange={(e) => setChoix(Array.from(e.target.selectedOptions).map((o) => o.value))} style={{ minWidth: 260 }}>
                {dispo.map((e: any) => <option key={e.id} value={e.id}>{e.prenoms} {e.nom} · {e.matricule}</option>)}
              </select>
              <button className="btn" disabled={!choix.length || inscrire.isPending}><Icone nom="plus" taille={14} />{t('fo.inscrire', { count: choix.length })}</button>
            </form>
          )}
          <MessageErreur erreur={inscrire.error} />
        </>
      )}
    </Modale>
  );
}
