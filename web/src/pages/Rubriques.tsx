import { FormEvent, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { del, get, post, put } from '../api';
import { useAuth } from '../auth';
import { Champ, Confirmation, Entete, Icone, MessageErreur, Modale, Pastille, libelle } from '../ui';
import { TON_TYPE, montant, tauxAffiche } from '../paie';

const VIDE = { code: '', libelle: { fr: '', en: '', es: '' }, type: 'gain', imposable: true, cotisable: true, mode: 'fixe', formule: '', base_formule: '', taux_formule: '', unite: '', ordre: 800, actif: true };

export default function Rubriques() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const qc = useQueryClient();
  const { peut } = useAuth();
  const ecrire = peut('paie', 'ecriture');
  const q = useQuery({ queryKey: ['rubriques'], queryFn: () => get<any>('/paie/rubriques') });
  const [choix, setChoix] = useState<string | null>(null);
  const [formule, setFormule] = useState('');
  const [testee, setTestee] = useState('');
  const [form, setForm] = useState<any | null>(null);
  const [supprimer, setSupprimer] = useState<any | null>(null);
  const champ = useRef<HTMLInputElement>(null);
  const rubs: any[] = q.data?.rubriques ?? [];
  const r = rubs.find((x) => x.id === choix) ?? rubs.find((x) => x.code === '1010') ?? rubs[0];
  useEffect(() => { if (r) { setFormule(r.formule ?? ''); setTestee(r.formule ?? ''); } }, [r?.id, r?.formule]);
  useEffect(() => { const h = setTimeout(() => setTestee(formule), 400); return () => clearTimeout(h); }, [formule]);
  const test = useQuery({
    queryKey: ['rubrique-test', r?.id, testee],
    queryFn: () => post<any>('/paie/rubriques/tester', { formule: testee || null, base_formule: r.base_formule, taux_formule: r.taux_formule }),
    enabled: !!r && (!!testee || !!r.taux_formule), retry: false,
  });
  const enreg = useMutation({
    mutationFn: (d: any) => (d.id ? put(`/paie/rubriques/${d.id}`, d) : post('/paie/rubriques', d)),
    onSuccess: (x: any) => { setForm(null); setChoix(x.id); void qc.invalidateQueries({ queryKey: ['rubriques'] }); },
  });
  const enregFormule = useMutation({
    mutationFn: () => put(`/paie/rubriques/${r.id}`, { ...r, formule }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['rubriques'] }),
  });
  const supp = useMutation({ mutationFn: (id: string) => del(`/paie/rubriques/${id}`), onSuccess: () => { setSupprimer(null); setChoix(null); void qc.invalidateQueries({ queryKey: ['rubriques'] }); } });
  const inserer = (v: string) => {
    if (!r || r.verrouille || !ecrire) return;
    const el = champ.current; const p = el?.selectionStart ?? formule.length;
    setFormule(formule.slice(0, p) + v + formule.slice(p));
    setTimeout(() => { el?.focus(); el?.setSelectionRange(p + v.length, p + v.length); }, 0);
  };
  const oui = (b: boolean) => <span className={b ? 'oui' : 'non'}>{b ? t('app.oui') : t('app.non')}</span>;
  const soumettre = (ev: FormEvent) => { ev.preventDefault(); const d = { ...form }; ['formule', 'base_formule', 'taux_formule', 'unite'].forEach((k) => { if (d[k] === '') d[k] = null; }); enreg.mutate(d); };
  const testLigne = test.data ? { taux: test.data.taux_formule ?? null, unite: r?.unite } : null;

  return (
    <>
      <Entete titre={t('pa.rubTitre')} sous={t('pa.rubSous')}>
        {ecrire && <button className="btn" onClick={() => { enreg.reset(); setForm({ ...VIDE }); }}><Icone nom="plus" />{t('pa.nouvelleRubrique')}</button>}
      </Entete>
      <MessageErreur erreur={q.error} />
      <div className="g2" style={{ gridTemplateColumns: 'minmax(0,1.5fr) minmax(0,1fr)' }}>
        <div className="card flush">
          <div className="tablewrap"><table className="rubs">
            <thead><tr><th>{t('pa.code')}</th><th>{t('pa.libelle')}</th><th>{t('pa.type')}</th><th className="hide-s">{t('pa.imposable')}</th><th className="hide-s">{t('pa.cotisable')}</th><th>{t('pa.origine')}</th></tr></thead>
            <tbody>
              {rubs.map((x) => (
                <tr key={x.id} className={'cliquable' + (x.id === r?.id ? ' choisie' : '') + (x.actif ? '' : ' inactive')} onClick={() => setChoix(x.id)}>
                  <td><span className="code">{x.code}</span></td>
                  <td>{libelle(x.libelle, lang)}</td>
                  <td><Pastille ton={TON_TYPE[x.type]}>{t(`pa.types.${x.type}`)}</Pastille></td>
                  <td className="hide-s">{oui(x.imposable)}</td>
                  <td className="hide-s">{oui(x.cotisable)}</td>
                  <td><Pastille ton={x.origine === 'pack' ? 'bleu' : 'vert'}>{t(`pa.origines.${x.origine}`)}</Pastille></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </div>
        {r && (
          <div className="card rub-detail">
            <h3>{t('pa.formule')} · <span>{libelle(r.libelle, lang)}</span> <Pastille ton="vert">{t('pa.codeUnique')}</Pastille></h3>
            {r.mode === 'fixe' && !r.formule ? <p className="muted">{t('pa.modeFixeAide')}</p> : (
              <>
                <input ref={champ} className="formule" aria-label={t('pa.formule')} value={formule} readOnly={r.verrouille || !ecrire} onChange={(e) => setFormule(e.target.value)} />
                {(r.base_formule || r.taux_formule) && (
                  <p className="aide-formule">{r.base_formule && <>{t('pa.base')} = <code>{r.base_formule}</code> </>}{r.taux_formule && <>· {t('pa.taux')} = <code>{r.taux_formule}</code></>}</p>
                )}
              </>
            )}
            {r.verrouille && <p className="aide-formule"><Icone nom="lock" taille={13} /> {t('pa.verrouilleAide', { version: q.data?.pack?.version })}</p>}
            <p className="lbl-vars">{t('pa.variables')}</p>
            <div className="chips">{(q.data?.variables ?? []).filter((v: string) => !['QUANTITE', 'BASE', 'TAUX'].includes(v)).map((v: string) => <span key={v} onClick={() => inserer(v)}>{v}</span>)}</div>
            <div className="sum" style={{ marginTop: 14, gridTemplateColumns: 'repeat(2,minmax(0,1fr))' }}>
              <div><small>{test.data?.employe ? t('pa.testSur', { nom: `${test.data.employe.prenoms} ${test.data.employe.nom}` }) : t('pa.test')}</small>
                <b>{test.isError ? <span className="neg">{t('pa.formuleInvalide')}</span> : test.data?.valeur !== undefined && test.data?.valeur !== null ? montant(test.data.valeur, lang) : '—'}</b></div>
              <div><small>{t('pa.anciennete')}</small><b>{test.data ? t('pa.ans', { count: test.data.anciennete_ans }) : '—'}{testLigne?.taux != null && r.unite ? ` · ${tauxAffiche(testLigne as any, lang, t)}` : ''}</b></div>
            </div>
            {test.isError && <MessageErreur erreur={test.error} />}
            <div className="actions-rub">
              {ecrire && !r.verrouille && formule !== (r.formule ?? '') && <button className="btn" disabled={enregFormule.isPending} onClick={() => enregFormule.mutate()}>{t('app.enregistrer')}</button>}
              {ecrire && !r.verrouille && <button className="sec" onClick={() => { enreg.reset(); setForm({ ...VIDE, ...r, libelle: { fr: '', en: '', es: '', ...r.libelle }, formule: r.formule ?? '', base_formule: r.base_formule ?? '', taux_formule: r.taux_formule ?? '', unite: r.unite ?? '' }); }}><Icone nom="edit" taille={14} />{t('app.modifier')}</button>}
              {ecrire && r.origine === 'entreprise' && <button className="sec danger" onClick={() => setSupprimer(r)}>{t('app.supprimer')}</button>}
            </div>
            <MessageErreur erreur={enregFormule.error ?? supp.error} />
            <p className="muted petit" style={{ marginTop: 12 }}>{t('pa.uniciteAide')}</p>
          </div>
        )}
      </div>

      {form && (
        <Modale titre={form.id ? t('pa.modifierRubrique') : t('pa.nouvelleRubrique')} onFermer={() => setForm(null)} large>
          <form onSubmit={soumettre}>
            <div className="grille-form">
              <Champ label={t('pa.code')}><input required pattern="[0-9A-Z]{2,10}" disabled={!!form.id} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} /></Champ>
              <Champ label={t('pa.type')}><select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>{['gain', 'retenue', 'patronale'].map((x) => <option key={x} value={x}>{t(`pa.types.${x}`)}</option>)}</select></Champ>
              <Champ label={`${t('pa.libelle')} (FR)`}><input required value={form.libelle.fr} onChange={(e) => setForm({ ...form, libelle: { ...form.libelle, fr: e.target.value } })} /></Champ>
              <Champ label={`${t('pa.libelle')} (EN)`}><input value={form.libelle.en ?? ''} onChange={(e) => setForm({ ...form, libelle: { ...form.libelle, en: e.target.value } })} /></Champ>
              <Champ label={`${t('pa.libelle')} (ES)`}><input value={form.libelle.es ?? ''} onChange={(e) => setForm({ ...form, libelle: { ...form.libelle, es: e.target.value } })} /></Champ>
              <Champ label={t('pa.mode')}><select value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value })}>{['fixe', 'variable', 'formule'].map((x) => <option key={x} value={x}>{t(`pa.modes.${x}`)}</option>)}</select></Champ>
              <label className="case-ligne"><input type="checkbox" checked={form.imposable} onChange={(e) => setForm({ ...form, imposable: e.target.checked })} /> {t('pa.imposable')}</label>
              <label className="case-ligne"><input type="checkbox" checked={form.cotisable} onChange={(e) => setForm({ ...form, cotisable: e.target.checked })} /> {t('pa.cotisable')}</label>
              {form.mode !== 'fixe' && (
                <>
                  <div className="full"><Champ label={t('pa.formule')}><input className="formule" value={form.formule} required={form.mode === 'formule'} placeholder="ARRONDI(SALAIRE_BASE * 0.05)" onChange={(e) => setForm({ ...form, formule: e.target.value })} /></Champ></div>
                  <Champ label={t('pa.baseAffichee')}><input className="mono" value={form.base_formule} onChange={(e) => setForm({ ...form, base_formule: e.target.value })} /></Champ>
                  <Champ label={t('pa.tauxAffiche')}><input className="mono" value={form.taux_formule} onChange={(e) => setForm({ ...form, taux_formule: e.target.value })} /></Champ>
                  <Champ label={t('pa.unite')}><select value={form.unite} onChange={(e) => setForm({ ...form, unite: e.target.value })}><option value="">—</option>{['%', 'j', 'h', 'bareme'].map((x) => <option key={x} value={x}>{t(`pa.unites.${x === '%' ? 'pct' : x}`)}</option>)}</select></Champ>
                </>
              )}
              <Champ label={t('pa.ordre')}><input type="number" min={1} max={9999} value={form.ordre} onChange={(e) => setForm({ ...form, ordre: Number(e.target.value) })} /></Champ>
              {form.id && <label className="case-ligne"><input type="checkbox" checked={form.actif} onChange={(e) => setForm({ ...form, actif: e.target.checked })} /> {t('pa.active')}</label>}
              <p className="full muted petit">{t('pa.formuleAide')}</p>
            </div>
            <MessageErreur erreur={enreg.error} />
            <div className="modale-pied"><button type="button" className="sec" onClick={() => setForm(null)}>{t('app.annuler')}</button><button className="btn" disabled={enreg.isPending}>{t('app.enregistrer')}</button></div>
          </form>
        </Modale>
      )}
      {supprimer && <Confirmation danger message={t('pa.supprimerConfirm', { code: supprimer.code })} libelleOui={t('app.supprimer')} onOui={() => supp.mutate(supprimer.id)} onNon={() => setSupprimer(null)} />}
    </>
  );
}
