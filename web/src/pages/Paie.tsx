import { FormEvent, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { del, get, post, put } from '../api';
import { useAuth } from '../auth';
import { Avatar, Champ, Confirmation, Entete, Icone, MessageErreur, Pastille, Vide, libelle } from '../ui';
import { moisCourant, montant, nomMois } from '../paie';
import { jourMois, nombre } from '../temps';

const TON_PERIODE: Record<string, 'gris' | 'ambre' | 'vert'> = { ouverte: 'gris', calculee: 'ambre', cloturee: 'vert' };

export default function Paie() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { moi, peut } = useAuth();
  const devise = moi?.entreprise?.devise ?? 'XAF';
  const [params, setParams] = useSearchParams();
  const periode = params.get('periode') ?? moisCourant();
  const onglet = params.get('onglet') ?? 'bulletins';
  const aller = (o: Record<string, string>) => setParams({ periode, onglet, ...o });
  const [confirmer, setConfirmer] = useState<'cloturer' | 'rouvrir' | null>(null);
  const p = useQuery({ queryKey: ['paie-periode', periode], queryFn: () => get<any>(`/paie/periodes/${periode}`) });
  const rafraichir = () => { void qc.invalidateQueries({ queryKey: ['paie-periode', periode] }); void qc.invalidateQueries({ queryKey: ['paie-variables', periode] }); };
  const calc = useMutation({ mutationFn: () => post<any>(`/paie/periodes/${periode}/calculer`), onSuccess: (d) => { qc.setQueryData(['paie-periode', periode], d); } });
  const action = useMutation({ mutationFn: (a: string) => post<any>(`/paie/periodes/${periode}/${a}`), onSuccess: (d) => { setConfirmer(null); qc.setQueryData(['paie-periode', periode], d); rafraichir(); } });
  const d = p.data;
  const statut = d?.periode?.statut ?? 'ouverte';
  const onglets: [string, string][] = [['bulletins', t('pa.ongBulletins')], ['variables', t('pa.ongVariables')], ...(peut('remuneration') ? [['elements', t('pa.ongElements')] as [string, string]] : []), ['parametres', t('pa.ongParametres')]];

  return (
    <>
      <Entete titre={t('pa.paieTitre')} sous={<>{nomMois(periode, lang)} · <Pastille ton={TON_PERIODE[statut]}>{t(`pa.statuts.${statut}`)}</Pastille></>}>
        <input type="month" className="mois" aria-label={t('pa.periode')} value={periode} onChange={(e) => e.target.value && aller({ periode: e.target.value })} />
        {d?.peut?.calculer && statut !== 'cloturee' && <button className={statut === 'ouverte' ? 'btn' : 'sec'} disabled={calc.isPending} onClick={() => calc.mutate()}><Icone nom="calc" />{calc.isPending ? t('pa.calculEnCours') : statut === 'ouverte' ? t('pa.calculer') : t('pa.recalculer')}</button>}
        {d?.peut?.cloturer && statut === 'calculee' && <button className="btn" onClick={() => setConfirmer('cloturer')}><Icone nom="lock" />{t('pa.cloturer')}</button>}
        {d?.peut?.cloturer && statut === 'cloturee' && <button className="sec" onClick={() => setConfirmer('rouvrir')}>{t('pa.rouvrir')}</button>}
      </Entete>
      <MessageErreur erreur={p.error ?? calc.error ?? action.error} />
      {calc.data?.erreurs?.length > 0 && <div className="avert">{calc.data.erreurs.map((e: any, i: number) => <div key={i}>{String(t('pa.erreurCalcul', { employe: e.employe, rubrique: e.rubrique, detail: e.detail }))}</div>)}</div>}
      {calc.isSuccess && !calc.data?.erreurs?.length && <p className="ok-msg">{t('pa.calcule', { count: calc.data.calcules })}</p>}
      <div className="g4">
        <div className="card kpi"><div className="t">{t('pa.kEmployes')}<i><Icone nom="users" /></i></div><b>{d ? `${d.bulletins.length} / ${d.employes_a_payer}` : '—'}</b><small>{t('pa.kEmployesAide')}</small></div>
        <div className="card kpi"><div className="t">{t('pa.kBrut')}<i><Icone nom="wallet" /></i></div><b>{d ? montant(d.totaux.brut, lang) : '—'}</b><small>{devise}</small></div>
        <div className="card kpi"><div className="t">{t('pa.kNet')}<i><Icone nom="wallet" /></i></div><b>{d ? montant(d.totaux.net, lang) : '—'}</b><small>{t('pa.kNetAide', { ret: d ? montant(d.totaux.retenues, lang) : '' })}</small></div>
        <div className="card kpi"><div className="t">{t('pa.kCout')}<i className="ambre"><Icone nom="chart" /></i></div><b>{d ? montant(d.totaux.cout, lang) : '—'}</b><small>{t('pa.kCoutAide', { pat: d ? montant(d.totaux.patronales, lang) : '' })}</small></div>
      </div>
      <div className="tabs" role="tablist" style={{ marginTop: 16 }}>
        {onglets.map(([o, l]) => <button key={o} role="tab" aria-selected={onglet === o} className={onglet === o ? 'actif' : ''} onClick={() => aller({ onglet: o })}>{l}</button>)}
      </div>
      {onglet === 'bulletins' && d && (
        <div className="card flush" style={{ marginTop: 12 }}>
          {d.bulletins.length === 0 ? <Vide>{statut === 'ouverte' ? t('pa.aucunBulletinOuverte') : t('pa.aucunBulletin')}</Vide> : (
            <div className="tablewrap"><table>
              <thead><tr><th>{t('pa.employe')}</th><th className="n">{t('pa.brut')}</th><th className="n hide-s">{t('pa.retenues')}</th><th className="n">{t('pa.net')}</th><th className="n hide-s">{t('pa.cout')}</th><th /></tr></thead>
              <tbody>
                {d.bulletins.map((b: any) => (
                  <tr key={b.id} className="cliquable" onClick={() => navigate(`/bulletins/${b.id}`)}>
                    <td><div className="emp-cell"><Avatar nom={b.employe?.nom} prenoms={b.employe?.prenoms} /><span><b>{b.employe?.prenoms} {b.employe?.nom}</b><small className="mono">{b.employe?.matricule}</small></span></div></td>
                    <td className="n">{montant(b.brut, lang)}</td><td className="n hide-s">{montant(b.retenues, lang)}</td><td className="n"><b>{montant(b.net, lang)}</b></td><td className="n hide-s">{montant(b.cout, lang)}</td>
                    <td><button className="sm sec">{t('pa.voir')}</button></td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
        </div>
      )}
      {onglet === 'variables' && <Variables periode={periode} cloturee={statut === 'cloturee'} />}
      {onglet === 'elements' && <Elements />}
      {onglet === 'parametres' && <Parametres />}
      {confirmer && (
        <Confirmation message={t(confirmer === 'cloturer' ? 'pa.cloturerConfirm' : 'pa.rouvrirConfirm', { mois: nomMois(periode, lang) })}
          libelleOui={t(confirmer === 'cloturer' ? 'pa.cloturer' : 'pa.rouvrir')} onOui={() => action.mutate(confirmer)} onNon={() => setConfirmer(null)} />
      )}
    </>
  );
}

function Variables({ periode, cloturee }: { periode: string; cloturee: boolean }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const qc = useQueryClient();
  const { peut } = useAuth();
  const ecrire = peut('paie', 'ecriture') && !cloturee;
  const q = useQuery({ queryKey: ['paie-variables', periode], queryFn: () => get<any>(`/paie/periodes/${periode}/variables`) });
  const conges = useQuery({ queryKey: ['paie-conges', periode], queryFn: () => get<any[]>(`/paie/periodes/${periode}/conges`) });
  const [f, setF] = useState({ employe_id: '', rubrique_id: '', montant: '', quantite: '', commentaire: '' });
  const d = q.data;
  const rub = (id: string) => d?.rubriques.find((r: any) => r.id === id);
  const emp = (id: string) => d?.employes.find((e: any) => e.id === id);
  useEffect(() => { if (d && !f.rubrique_id) setF((x) => ({ ...x, rubrique_id: d.rubriques.find((r: any) => r.code === '1400')?.id ?? d.rubriques[0]?.id ?? '', employe_id: d.employes[0]?.id ?? '' })); }, [d]);
  const ok = () => { void qc.invalidateQueries({ queryKey: ['paie-variables', periode] }); };
  const ajout = useMutation({ mutationFn: () => post(`/paie/periodes/${periode}/variables`, { ...f, montant: f.montant === '' ? null : Number(f.montant), quantite: f.quantite === '' ? null : Number(f.quantite) }), onSuccess: () => { setF({ ...f, montant: '', quantite: '', commentaire: '' }); ok(); } });
  const supp = useMutation({ mutationFn: (id: string) => del(`/paie/variables/${id}`), onSuccess: ok });
  const avance = useMutation({ mutationFn: (id: string) => post(`/paie/periodes/${periode}/avance-conge`, { conge_id: id }), onSuccess: ok });
  const r = rub(f.rubrique_id);
  const avecQuantite = r?.unite === 'j' || r?.unite === 'h' || (r?.formule ?? '').includes('QUANTITE');
  const dejaAvance = (c: any) => (d?.variables ?? []).some((v: any) => v.employe_id === c.employe_id && rub(v.rubrique_id)?.code === '1500');
  return (
    <div className="g2" style={{ marginTop: 12, gridTemplateColumns: 'minmax(0,1.5fr) minmax(0,1fr)' }}>
      <div className="card flush">
        <h3 style={{ padding: '14px 16px 0' }}>{t('pa.variablesMois', { mois: nomMois(periode, lang) })}</h3>
        {d && d.variables.length === 0 ? <Vide>{t('pa.aucuneVariable')}</Vide> : (
          <div className="tablewrap"><table>
            <thead><tr><th>{t('pa.employe')}</th><th>{t('pa.rubrique')}</th><th className="n">{t('pa.quantite')}</th><th className="n">{t('pa.montant')}</th><th className="hide-s">{t('pa.commentaire')}</th><th /></tr></thead>
            <tbody>
              {(d?.variables ?? []).map((v: any) => (
                <tr key={v.id}>
                  <td>{emp(v.employe_id) ? `${emp(v.employe_id).prenoms} ${emp(v.employe_id).nom}` : '—'}</td>
                  <td><span className="code">{rub(v.rubrique_id)?.code}</span> {libelle(rub(v.rubrique_id)?.libelle, lang)}</td>
                  <td className="n">{v.quantite !== null ? nombre(v.quantite, lang, 2) : ''}</td>
                  <td className="n">{v.montant !== null ? montant(v.montant, lang) : <span className="muted">{t('pa.calculeAuto')}</span>}</td>
                  <td className="hide-s muted">{v.commentaire}</td>
                  <td>{ecrire && <button className="sm sec danger" aria-label={t('app.supprimer')} onClick={() => supp.mutate(v.id)}><Icone nom="trash" taille={14} /></button>}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
        {ecrire && d && (
          <form className="grille-form ajout-var" onSubmit={(ev: FormEvent) => { ev.preventDefault(); ajout.mutate(); }}>
            <Champ label={t('pa.employe')}><select required value={f.employe_id} onChange={(e) => setF({ ...f, employe_id: e.target.value })}>{d.employes.map((e: any) => <option key={e.id} value={e.id}>{e.prenoms} {e.nom}</option>)}</select></Champ>
            <Champ label={t('pa.rubrique')}><select required value={f.rubrique_id} onChange={(e) => setF({ ...f, rubrique_id: e.target.value })}>{d.rubriques.map((x: any) => <option key={x.id} value={x.id}>{x.code} · {libelle(x.libelle, lang)}</option>)}</select></Champ>
            {avecQuantite && <Champ label={t('pa.quantite') + (r?.unite === 'j' ? ` (${t('cg.j')})` : r?.unite === 'h' ? ' (h)' : '')}><input type="number" min={0} step="0.5" value={f.quantite} onChange={(e) => setF({ ...f, quantite: e.target.value })} /></Champ>}
            <Champ label={t('pa.montant') + (avecQuantite ? ` (${t('pa.facultatif')})` : '')}><input type="number" min={0} step={1} required={!avecQuantite} value={f.montant} onChange={(e) => setF({ ...f, montant: e.target.value })} /></Champ>
            <div className="full"><Champ label={t('pa.commentaire')}><input value={f.commentaire} maxLength={255} onChange={(e) => setF({ ...f, commentaire: e.target.value })} /></Champ></div>
            <div className="full"><button className="btn" disabled={ajout.isPending}><Icone nom="plus" />{t('pa.ajouterVariable')}</button></div>
          </form>
        )}
        <div style={{ padding: '0 16px' }}><MessageErreur erreur={ajout.error ?? supp.error} /></div>
      </div>
      <div className="card">
        <h3>{t('pa.avanceTitre')}</h3>
        <p className="muted petit">{t('pa.avanceAide')}</p>
        {(conges.data ?? []).length === 0 ? <p className="muted">{t('pa.aucunConge')}</p> : (
          <div>
            {(conges.data ?? []).map((c: any) => (
              <div key={c.id} className="li">
                <div className="x"><b>{c.employe?.prenoms} {c.employe?.nom}</b><span>{jourMois(c.date_debut, lang)} → {jourMois(c.date_fin, lang, true)} · {nombre(c.nb_jours, lang)} {t('cg.j')}</span></div>
                {dejaAvance(c) ? <Pastille ton="vert">{t('pa.avancePrete')}</Pastille> : ecrire && <button className="sm sec" disabled={avance.isPending} onClick={() => avance.mutate(c.id)}>{t('pa.preparerAvance')}</button>}
              </div>
            ))}
          </div>
        )}
        <MessageErreur erreur={avance.error} />
      </div>
    </div>
  );
}

function Elements() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const qc = useQueryClient();
  const { peut } = useAuth();
  const ecrire = peut('remuneration', 'ecriture');
  const q = useQuery({ queryKey: ['paie-elements'], queryFn: () => get<any>('/paie/elements') });
  const [modifs, setModifs] = useState<Record<string, Record<string, string>>>({});
  const enreg = useMutation({
    mutationFn: (id: string) => put(`/paie/elements/${id}`, { elements: Object.fromEntries(Object.entries(modifs[id]).map(([k, v]) => [k, v === '' ? null : Number(v)])) }),
    onSuccess: (_: any, id: string) => { setModifs((m) => { const n = { ...m }; delete n[id]; return n; }); void qc.invalidateQueries({ queryKey: ['paie-elements'] }); },
  });
  const d = q.data;
  if (!d) return <MessageErreur erreur={q.error} />;
  return (
    <div className="card flush" style={{ marginTop: 12 }}>
      <p className="muted petit" style={{ padding: '12px 16px 0', margin: 0 }}>{t('pa.elementsAide')}</p>
      <div className="tablewrap"><table className="elements">
        <thead><tr><th>{t('pa.employe')}</th><th className="n">{t('pa.salaireBaseCourt')}</th>{d.rubriques.map((r: any) => <th key={r.id} className="n"><span className="code">{r.code}</span> {libelle(r.libelle, lang)}</th>)}<th /></tr></thead>
        <tbody>
          {d.employes.map((e: any) => (
            <tr key={e.id}>
              <td><b>{e.prenoms} {e.nom}</b><small className="mono muted" style={{ display: 'block' }}>{e.matricule}</small></td>
              <td className="n">{e.salaire_base !== null ? montant(e.salaire_base, lang) : <span className="muted">{t('pa.sansContrat')}</span>}</td>
              {d.rubriques.map((r: any) => {
                const v = modifs[e.id]?.[r.id] ?? (e.elements[r.id] !== undefined ? String(e.elements[r.id]) : '');
                return <td key={r.id} className="n"><input type="number" min={0} step={1} disabled={!ecrire} aria-label={libelle(r.libelle, lang)} value={v}
                  onChange={(ev) => setModifs({ ...modifs, [e.id]: { ...(modifs[e.id] ?? {}), [r.id]: ev.target.value } })} /></td>;
              })}
              <td>{modifs[e.id] && <button className="sm btn" disabled={enreg.isPending} onClick={() => enreg.mutate(e.id)}>{t('app.enregistrer')}</button>}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
      <div style={{ padding: '0 16px' }}><MessageErreur erreur={enreg.error} /></div>
    </div>
  );
}

function Parametres() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const qc = useQueryClient();
  const { peut } = useAuth();
  const valider = peut('paie', 'validation');
  const q = useQuery({ queryKey: ['paie-parametres'], queryFn: () => get<any>('/paie/parametres') });
  const [f, setF] = useState<any>(null);
  useEffect(() => { if (q.data) setF({ valeurs: { ...q.data.valeurs }, modele_bulletin: q.data.modele_bulletin }); }, [q.data]);
  const enreg = useMutation({ mutationFn: () => put('/paie/parametres', f), onSuccess: (d) => qc.setQueryData(['paie-parametres'], d) });
  const d = q.data;
  if (!d || !f) return <MessageErreur erreur={q.error} />;
  const pct = (n: number) => `${nombre(n * 100, lang, 2)} %`;
  return (
    <div className="g2 egal" style={{ marginTop: 12 }}>
      <div className="card">
        <h3>{t('pa.paramEntreprise')}</h3>
        <div className="grille-form">
          <Champ label={t('pa.tauxAT')}><select disabled={!valider} value={f.valeurs.TAUX_AT} onChange={(e) => setF({ ...f, valeurs: { ...f.valeurs, TAUX_AT: Number(e.target.value) } })}>{[0.0175, 0.025, 0.05].map((x) => <option key={x} value={x}>{pct(x)} · {t(`pa.groupesAT.${x}`)}</option>)}</select></Champ>
          <Champ label={t('pa.tauxAF')}><select disabled={!valider} value={f.valeurs.TAUX_AF} onChange={(e) => setF({ ...f, valeurs: { ...f.valeurs, TAUX_AF: Number(e.target.value) } })}>{[0.07, 0.0565, 0.037].map((x) => <option key={x} value={x}>{pct(x)} · {t(`pa.secteursAF.${x}`)}</option>)}</select></Champ>
          <Champ label={t('pa.modele')}><select disabled={!valider} value={f.modele_bulletin} onChange={(e) => setF({ ...f, modele_bulletin: e.target.value })}>{d.modeles.map((m: string) => <option key={m} value={m}>{t(`pa.modeles.${m}`)}</option>)}</select></Champ>
        </div>
        {valider && <div style={{ marginTop: 12 }}><button className="btn" disabled={enreg.isPending} onClick={() => enreg.mutate()}>{t('app.enregistrer')}</button>{enreg.isSuccess && <span className="ok-msg" style={{ marginLeft: 10 }}>{t('pa.enregistre')}</span>}</div>}
        <MessageErreur erreur={enreg.error} />
      </div>
      <div className="card">
        <h3>{t('pa.packTitre', { version: d.pack.version })}</h3>
        <dl className="kv">
          <div><dt>{t('pa.dateEffet')}</dt><dd>{jourMois(d.pack.date_effet, lang, true)}</dd></div>
          <div><dt>{t('pa.plafondCnps')}</dt><dd>{montant(d.pack.parametres.PLAFOND_CNPS, lang)} {d.pack.devise}</dd></div>
          <div><dt>{t('pa.smig')}</dt><dd>{montant(d.pack.parametres.SMIG, lang)} {d.pack.devise}</dd></div>
          <div><dt>{t('pa.baremeIrpp')}</dt><dd>{d.pack.baremes.irpp.map((b: any, i: number) => `${pct(b[1])} ${b[0] ? t('pa.jusqua', { n: montant(b[0], lang) }) : t('pa.auDela')}`).join(' · ')}</dd></div>
        </dl>
        <p className="muted petit">{t('pa.packAide')}</p>
      </div>
    </div>
  );
}
