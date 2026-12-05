import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { get, post, put } from '../api';
import { Avatar, Champ, Entete, Icone, MessageErreur, Modale, Pastille, Vide, dateLocale, libelle } from '../ui';
import { aujourdhui } from '../temps';

const STATUTS = ['auto', 'manager', 'a_signer', 'signee'];
const TON: Record<string, 'gris' | 'ambre' | 'bleu' | 'vert'> = { auto: 'gris', manager: 'ambre', a_signer: 'bleu', signee: 'vert' };
const note = (n: number | null | undefined) => (n === null || n === undefined ? '—' : Number(n).toFixed(1).replace('.0', ''));

export default function Evaluations() {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const q = useQuery({ queryKey: ['campagnes'], queryFn: () => get<any>('/evaluations/campagnes') });
  const camps: any[] = q.data?.campagnes ?? [];
  const choix = params.get('campagne') ?? camps[0]?.id;
  const camp = camps.find((c) => c.id === choix);
  const evals = useQuery({ queryKey: ['evaluations', choix], queryFn: () => get<any>(`/evaluations/campagnes/${choix}`), enabled: !!choix });
  const [form, setForm] = useState<any | null>(null);
  const [filtre, setFiltre] = useState('');
  const creer = useMutation({ mutationFn: (d: any) => post<any>('/evaluations/campagnes', d), onSuccess: (c) => { setForm(null); void qc.invalidateQueries({ queryKey: ['campagnes'] }); setParams({ campagne: c.id }); } });
  const cloturer = useMutation({ mutationFn: () => post(`/evaluations/campagnes/${choix}/cloturer`), onSuccess: () => { void qc.invalidateQueries({ queryKey: ['campagnes'] }); void qc.invalidateQueries({ queryKey: ['evaluations'] }); } });
  const liste: any[] = (evals.data?.evaluations ?? []).filter((e: any) => !filtre || e.statut === filtre);
  const total = camp?.total ?? 0;
  const ps = camp?.par_statut ?? {};
  return (
    <>
      <Entete titre={t('ev.titre')} sous={t('ev.sous')}>
        {camps.length > 1 && <select aria-label={t('ev.campagne')} value={choix} onChange={(e) => setParams({ campagne: e.target.value })}>{camps.map((c) => <option key={c.id} value={c.id}>{c.intitule}</option>)}</select>}
        {q.data?.peut_creer && camp?.statut === 'ouverte' && <button className="sec" onClick={() => cloturer.mutate()} disabled={cloturer.isPending}><Icone nom="lock" />{t('ev.cloturer')}</button>}
        {q.data?.peut_creer && <button className="btn" onClick={() => { creer.reset(); const a = new Date().getFullYear(); setForm({ intitule: t('ev.intituleDefaut', { annee: a }), annee: a, date_debut: aujourdhui(), date_fin: `${a}-12-31` }); }}><Icone nom="plus" />{t('ev.nouvelleCampagne')}</button>}
      </Entete>
      <MessageErreur erreur={q.error ?? cloturer.error} />
      {camps.length === 0 && !q.isLoading && <div className="card"><Vide>{t('ev.aucuneCampagne')}</Vide></div>}
      {camp && (
        <>
          <div className="card">
            <h3 style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-start' }}>{camp.intitule}<Pastille ton={camp.statut === 'ouverte' ? 'vert' : 'gris'}>{t(`ev.campStatut.${camp.statut}`)}</Pastille><span className="muted" style={{ fontWeight: 400, fontSize: 13, marginLeft: 'auto' }}>{`${dateLocale(camp.date_debut, i18n.language)} → ${dateLocale(camp.date_fin, i18n.language)}`}</span></h3>
            <div className="ev-avance" role="img" aria-label={STATUTS.map((s) => `${t(`ev.statuts.${s}`)} ${ps[s] ?? 0}`).join(', ')}>
              {STATUTS.map((s) => (ps[s] ?? 0) > 0 && <span key={s} className={'ev-seg ev-' + s} style={{ flex: ps[s] }} />)}
            </div>
            <div className="ev-legende">
              {STATUTS.map((s) => <button key={s} className={'ev-cle' + (filtre === s ? ' actif' : '')} onClick={() => setFiltre(filtre === s ? '' : s)}><i className={'ev-' + s} />{t(`ev.statuts.${s}`)} <b>{ps[s] ?? 0}</b></button>)}
              <span className="muted petit" style={{ marginLeft: 'auto' }}>{t('ev.signees', { n: ps.signee ?? 0, total })}</span>
            </div>
          </div>
          <div className="card flush" style={{ marginTop: 14 }}>
            {liste.length === 0 ? <Vide>{t('ev.aucuneEvaluation')}</Vide> : (
              <div className="tablewrap"><table>
                <thead><tr><th>{t('ev.employe')}</th><th className="hide-s">{t('ev.evaluateur')}</th><th>{t('ev.statut')}</th><th className="n">{t('ev.note')}</th><th /></tr></thead>
                <tbody>
                  {liste.map((e) => (
                    <tr key={e.id} className="cliquable" onClick={() => navigate(`/evaluations/${e.id}`)}>
                      <td><span className="emp-cell"><Avatar nom={e.employe?.nom} prenoms={e.employe?.prenoms} /><span><b>{e.employe?.prenoms} {e.employe?.nom}</b><small>{e.employe?.matricule}</small></span></span></td>
                      <td className="hide-s">{e.evaluateur ? `${e.evaluateur.prenoms} ${e.evaluateur.nom}` : <span className="muted">{t('ev.rh')}</span>}</td>
                      <td><Pastille ton={TON[e.statut]}>{t(`ev.statuts.${e.statut}`)}</Pastille></td>
                      <td className="n">{e.note_globale !== null ? `${note(e.note_globale)}/5` : '—'}</td>
                      <td style={{ textAlign: 'right' }}>{e.a_moi && <Pastille ton="ambre">{t('ev.aFaire')}</Pastille>}</td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            )}
          </div>
        </>
      )}
      {form && (
        <Modale titre={t('ev.nouvelleCampagne')} onFermer={() => setForm(null)}>
          <form onSubmit={(ev: FormEvent) => { ev.preventDefault(); creer.mutate(form); }}>
            <div className="grille-form">
              <div className="full"><Champ label={t('ev.intitule')}><input required maxLength={150} value={form.intitule} onChange={(e) => setForm({ ...form, intitule: e.target.value })} /></Champ></div>
              <Champ label={t('ev.annee')}><input type="number" min={2000} max={2100} required value={form.annee} onChange={(e) => setForm({ ...form, annee: Number(e.target.value) })} /></Champ>
              <span />
              <Champ label={t('ev.debut')}><input type="date" required value={form.date_debut} onChange={(e) => setForm({ ...form, date_debut: e.target.value })} /></Champ>
              <Champ label={t('ev.fin')}><input type="date" required value={form.date_fin} onChange={(e) => setForm({ ...form, date_fin: e.target.value })} /></Champ>
            </div>
            <p className="muted petit">{t('ev.creationAide')}</p>
            <MessageErreur erreur={creer.error} />
            <div className="modale-pied"><button type="button" className="sec" onClick={() => setForm(null)}>{t('app.annuler')}</button><button className="btn" disabled={creer.isPending}>{t('ev.lancer')}</button></div>
          </form>
        </Modale>
      )}
    </>
  );
}

const NoteSel = ({ valeur, onChange, label, disabled }: { valeur: number | null | undefined; onChange: (n: number | null) => void; label: string; disabled?: boolean }) => (
  <div className="note-sel" role="radiogroup" aria-label={label}>
    {[1, 2, 3, 4, 5].map((n) => (
      <button key={n} type="button" role="radio" aria-checked={valeur === n} disabled={disabled} className={(valeur ?? 0) >= n ? 'on' : ''} onClick={() => onChange(valeur === n ? null : n)} title={`${n}/5`}>★</button>
    ))}
  </div>
);

export function EvaluationForm() {
  const { id } = useParams();
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['evaluation', id], queryFn: () => get<any>(`/evaluations/${id}`) });
  const [f, setF] = useState<any | null>(null);
  const [ok, setOk] = useState('');
  const e = q.data;
  useEffect(() => {
    if (!e) return;
    const auto = e.peut.auto;
    setF({
      objectifs: (e.objectifs ?? []).map((o: any) => ({ ...o })),
      competences: Object.fromEntries((e.campagne.competences ?? []).map((c: any) => [c.code, e.competences?.[c.code]?.[auto ? 'auto' : 'manager'] ?? null])),
      commentaire: ((auto || e.peut.signer) ? e.commentaire_employe : e.commentaire_manager) ?? '',
      souhaits_formation: e.souhaits_formation ?? '',
    });
  }, [e]);
  const maj = (d: any) => { qc.setQueryData(['evaluation', id], d); void qc.invalidateQueries({ queryKey: ['evaluations'] }); void qc.invalidateQueries({ queryKey: ['campagnes'] }); };
  const enreg = useMutation({ mutationFn: () => put(`/evaluations/${id}`, { ...f, objectifs: f.objectifs.filter((o: any) => o.libelle.trim()) }), onSuccess: (d) => { maj(d); setOk(t('ev.enregistre')); } });
  const etape = useMutation({
    mutationFn: async (action: string) => { if (action !== 'reouvrir' && action !== 'signer' && (e.peut.auto || e.peut.manager)) await enreg.mutateAsync(); return post(`/evaluations/${id}/etape`, { action, ...(action === 'signer' ? { commentaire: f.commentaire || null } : {}) }); },
    onSuccess: (d, action) => { maj(d); setOk(t(`ev.ok.${action}`)); },
  });
  if (!e || !f) return <><Entete titre={t('ev.titre')} /><MessageErreur erreur={q.error} /></>;
  const p = e.peut;
  const edit = p.auto || p.manager;
  const setObj = (i: number, k: string, v: any) => setF({ ...f, objectifs: f.objectifs.map((o: any, j: number) => (j === i ? { ...o, [k]: v } : o)) });
  const idx = STATUTS.indexOf(e.statut);
  return (
    <>
      <Entete titre={`${e.employe?.prenoms ?? ''} ${e.employe?.nom ?? ''}`} sous={`${e.campagne.intitule} · ${libelle(e.employe?.emploi?.intitule, lang) || e.employe?.matricule || ''}`}>
        <Link className="btn sec" to={`/evaluations?campagne=${e.campagne_id}`}>{t('ev.retour')}</Link>
      </Entete>
      <ol className="ev-etapes">
        {STATUTS.map((s, i) => <li key={s} className={i < idx ? 'fait' : i === idx ? 'cours' : ''}><span>{i < idx ? <Icone nom="check" taille={12} /> : i + 1}</span>{t(`ev.etapes.${s}`)}</li>)}
      </ol>
      <div className="g2" style={{ gridTemplateColumns: 'minmax(0,2fr) minmax(0,1fr)', alignItems: 'start' }}>
        <div>
          <div className="card">
            <h3>{t('ev.objectifs')}</h3>
            <p className="muted petit">{p.auto ? t('ev.objectifsAideAuto') : p.manager ? t('ev.objectifsAideManager') : ''}</p>
            {f.objectifs.length === 0 && !edit && <p className="muted">{t('ev.aucunObjectif')}</p>}
            {f.objectifs.map((o: any, i: number) => (
              <div className="ev-obj" key={i}>
                <div className="ev-obj-t">
                  <input aria-label={t('ev.objectif')} placeholder={t('ev.objectif')} value={o.libelle} disabled={!edit} onChange={(x) => setObj(i, 'libelle', x.target.value)} />
                  <label className="ev-poids">{t('ev.poids')} <input type="number" min={0} max={100} value={o.poids ?? ''} disabled={!p.manager} onChange={(x) => setObj(i, 'poids', x.target.value === '' ? null : Number(x.target.value))} /> %</label>
                  {edit && <button type="button" className="sm sec" aria-label={t('ev.supprimerObjectif')} title={t('ev.supprimerObjectif')} onClick={() => setF({ ...f, objectifs: f.objectifs.filter((_: any, j: number) => j !== i) })}><Icone nom="trash" taille={14} /></button>}
                </div>
                <textarea rows={2} placeholder={t('ev.resultat')} aria-label={t('ev.resultat')} value={o.resultat ?? ''} disabled={!edit} onChange={(x) => setObj(i, 'resultat', x.target.value)} />
                <div className="ev-obj-note"><span className="muted petit">{t('ev.noteManager')}</span><NoteSel label={t('ev.noteManager')} valeur={o.note} disabled={!p.manager} onChange={(n) => setObj(i, 'note', n)} /></div>
              </div>
            ))}
            {edit && f.objectifs.length < 10 && <button type="button" className="sec sm" onClick={() => setF({ ...f, objectifs: [...f.objectifs, { libelle: '', poids: null, resultat: '', note: null }] })}><Icone nom="plus" taille={14} />{t('ev.ajouterObjectif')}</button>}
          </div>
          <div className="card" style={{ marginTop: 14 }}>
            <h3>{t('ev.competences')}</h3>
            <div className="tablewrap"><table>
              <thead><tr><th>{t('ev.competence')}</th><th>{t('ev.autoEval')}</th><th>{t('ev.evalManager')}</th></tr></thead>
              <tbody>
                {e.campagne.competences.map((c: any) => (
                  <tr key={c.code}>
                    <td>{libelle(c.libelle, lang)}</td>
                    <td>{p.auto ? <NoteSel label={`${libelle(c.libelle, lang)} · ${t('ev.autoEval')}`} valeur={f.competences[c.code]} onChange={(n) => setF({ ...f, competences: { ...f.competences, [c.code]: n } })} /> : <NoteSel label={t('ev.autoEval')} valeur={e.competences?.[c.code]?.auto} disabled onChange={() => {}} />}</td>
                    <td>{p.manager ? <NoteSel label={`${libelle(c.libelle, lang)} · ${t('ev.evalManager')}`} valeur={f.competences[c.code]} onChange={(n) => setF({ ...f, competences: { ...f.competences, [c.code]: n } })} /> : <NoteSel label={t('ev.evalManager')} valeur={e.competences?.[c.code]?.manager} disabled onChange={() => {}} />}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          </div>
        </div>
        <div>
          <div className="card ev-synthese">
            <div className="t">{t('ev.noteGlobale')}</div>
            <b>{e.note_globale !== null ? note(e.note_globale) : '—'}<small>/5</small></b>
            <p className="muted petit">{t('ev.calculNote')}</p>
            <Pastille ton={TON[e.statut]}>{t(`ev.statuts.${e.statut}`)}</Pastille>
            {e.evaluateur && <p className="petit" style={{ marginTop: 10 }}>{t('ev.evaluateur')} : <b>{e.evaluateur.prenoms} {e.evaluateur.nom}</b></p>}
            {e.signee_manager_le && <p className="petit muted">{t('ev.valideLe', { date: dateLocale(e.signee_manager_le, lang) })}</p>}
            {e.signee_employe_le && <p className="petit muted">{t('ev.signeLe', { date: dateLocale(e.signee_employe_le, lang) })}</p>}
          </div>
          <div className="card" style={{ marginTop: 14 }}>
            <h3>{t('ev.commentaires')}</h3>
            {!p.auto && !p.signer && e.commentaire_employe && <><div className="muted petit">{t('ev.commentaireEmploye')}</div><p style={{ whiteSpace: 'pre-line' }}>{e.commentaire_employe}</p></>}
            {!p.manager && e.commentaire_manager && <><div className="muted petit">{t('ev.commentaireManager')}</div><p style={{ whiteSpace: 'pre-line' }}>{e.commentaire_manager}</p></>}
            {(edit || p.signer) && <Champ label={p.manager ? t('ev.commentaireManager') : t('ev.commentaireEmploye')}><textarea rows={4} maxLength={3000} value={f.commentaire} onChange={(x) => setF({ ...f, commentaire: x.target.value })} /></Champ>}
            {p.auto ? <Champ label={t('ev.souhaits')}><textarea rows={2} maxLength={1000} value={f.souhaits_formation} onChange={(x) => setF({ ...f, souhaits_formation: x.target.value })} /></Champ>
              : e.souhaits_formation && <><div className="muted petit">{t('ev.souhaits')}</div><p>{e.souhaits_formation}</p></>}
          </div>
          <div className="actions-sim">
            {edit && <button className="sec" disabled={enreg.isPending} onClick={() => { setOk(''); enreg.mutate(); }}>{t('app.enregistrer')}</button>}
            {p.auto && <button className="btn" disabled={etape.isPending} onClick={() => { setOk(''); etape.mutate('transmettre'); }}>{t('ev.transmettre')}</button>}
            {p.manager && <button className="btn" disabled={etape.isPending} onClick={() => { setOk(''); etape.mutate('valider'); }}>{t('ev.valider')}</button>}
            {p.signer && <button className="btn" disabled={etape.isPending} onClick={() => { setOk(''); etape.mutate('signer'); }}><Icone nom="edit" taille={14} />{t('ev.signer')}</button>}
            {p.reouvrir && <button className="sec" disabled={etape.isPending} onClick={() => { setOk(''); etape.mutate('reouvrir'); }}>{t('ev.reouvrir')}</button>}
          </div>
          {ok && <p className="ok-msg">{ok}</p>}
          <MessageErreur erreur={etape.error ?? enreg.error} />
        </div>
      </div>
    </>
  );
}
