import { useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { get, post, put } from '../api';
import { useAuth } from '../auth';
import { Avatar, Entete, Icone, MessageErreur, Pastille, Vide } from '../ui';
import { ajouterJours, jourCourt, jourMois, lundiDe, nombre } from '../temps';
import { TON_STATUT } from './Conges';

type Ligne = { activite: string; sous?: string; auto?: boolean; heures: (number | string)[] };
const COULEURS = ['#1f3a66', '#1b7a4f', '#7d93b5', '#d9a45b', '#8a6cc7', '#c2553f', '#3d8ea0'];
const h = (v: number | string) => Number(String(v).replace(',', '.')) || 0;

/** Nom affiché d'une ligne : activité saisie, ou congé / jour férié pré-rempli. */
function nomLigne(l: Ligne, t: (k: string) => string) {
  if (l.activite === 'ferie') return t('ft.ferie');
  if (l.activite.startsWith('conge:')) return t(`cg.types.${l.activite.slice(6)}`);
  return l.activite;
}

export function FeuilleSemaine({ employeId, semaine, onSemaine, selecteur }: { employeId: string; semaine: string; onSemaine: (s: string) => void; selecteur?: ReactNode }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const qc = useQueryClient();
  const { moi, peut } = useAuth();
  const q = useQuery({ queryKey: ['feuille', employeId, semaine], queryFn: () => get<any>(`/temps/feuille?employe_id=${employeId}&semaine=${semaine}`) });
  const [lignes, setLignes] = useState<Ligne[]>([]);
  const [modifie, setModifie] = useState(false);
  useEffect(() => { if (q.data) { setLignes(q.data.lignes); setModifie(false); } }, [q.data]);
  const f = q.data;
  const peutSaisir = f?.modifiable && (employeId === moi?.utilisateur.employe_id || peut('temps', 'ecriture'));
  const corps = () => ({ employe_id: employeId, semaine, lignes: lignes.filter((l) => l.auto || l.activite.trim()).map((l) => ({ ...l, heures: l.heures.map(h) })) });
  const rafraichir = () => { void qc.invalidateQueries({ queryKey: ['feuille'] }); void qc.invalidateQueries({ queryKey: ['feuilles'] }); };
  const enreg = useMutation({ mutationFn: () => put<any>('/temps/feuille', corps()), onSuccess: rafraichir });
  const soum = useMutation({
    mutationFn: async () => { const s = await put<any>('/temps/feuille', corps()); return post(`/temps/feuilles/${s.id}/soumettre`); },
    onSuccess: rafraichir,
  });
  const copier = useMutation({
    mutationFn: () => get<any>(`/temps/feuille?employe_id=${employeId}&semaine=${ajouterJours(semaine, -7)}`),
    onSuccess: (p) => {
      const manuelles = (p.lignes as Ligne[]).filter((l) => !l.auto && l.activite);
      setLignes([...lignes.filter((l) => l.auto), ...manuelles.map((l) => ({ ...l, heures: [...l.heures] }))]);
      setModifie(true);
    },
  });

  if (!f) return <div className="card"><MessageErreur erreur={q.error} /></div>;
  const totJour = f.jours.map((_: string, j: number) => lignes.reduce((a, l) => a + h(l.heures[j]), 0));
  const total = totJour.reduce((a: number, b: number) => a + b, 0);
  const sup = Math.max(0, total - f.heures_semaine);
  const absences = lignes.filter((l) => l.auto).reduce((a, l) => a + l.heures.reduce((x: number, y) => x + h(y), 0), 0);
  const nomsAbs = [...new Set(lignes.filter((l) => l.auto).map((l) => nomLigne(l, t).toLowerCase()))].join(', ');
  const changer = (i: number, k: 'activite' | 'sous', v: string) => { setLignes(lignes.map((l, x) => (x === i ? { ...l, [k]: v } : l))); setModifie(true); };
  const changerH = (i: number, j: number, v: string) => { setLignes(lignes.map((l, x) => (x === i ? { ...l, heures: l.heures.map((y, z) => (z === j ? v : y)) } : l))); setModifie(true); };
  const statut = f.statut;
  const nom = `${f.employe.prenoms} ${f.employe.nom}`;

  return (
    <>
      <Entete titre={t('ft.titre')} sous={`${nom} · ${t('ft.semaineDu', { du: jourMois(f.jours[0], lang), au: jourMois(f.jours[6], lang, true) })}`}>
        {selecteur}
        <button className="sec" onClick={() => onSemaine(ajouterJours(semaine, -7))}>{t('ft.precedente')}</button>
        <button className="sec" aria-label={t('ft.suivante')} title={t('ft.suivante')} onClick={() => onSemaine(ajouterJours(semaine, 7))}>›</button>
        {peutSaisir && <button className="sec" disabled={copier.isPending} onClick={() => copier.mutate()}>{t('ft.copier')}</button>}
        {peutSaisir && modifie && <button className="sec" disabled={enreg.isPending} onClick={() => enreg.mutate()}>{t('app.enregistrer')}</button>}
        {peutSaisir && <button className="btn" disabled={soum.isPending || total <= 0} onClick={() => soum.mutate()}>{t('ft.soumettre')}</button>}
      </Entete>
      <div className="g4">
        <div className="card kpi"><div className="t">{t('ft.heuresSaisies')}</div><b>{nombre(total, lang, 2)} h</b><small>{t('ft.surPrevues', { n: f.heures_semaine })}</small></div>
        <div className="card kpi"><div className="t">{t('ft.heuresSup')}</div><b className={sup > 0 ? 'over' : ''}>{nombre(sup, lang, 2)} h</b><small>{t('ft.payeesSiValidees')}</small></div>
        <div className="card kpi"><div className="t">{t('ft.absences')}</div><b>{nombre(absences, lang)} h</b><small>{nomsAbs || t('ft.aucuneAbsence')}</small></div>
        <div className="card kpi"><div className="t">{t('cg.statut')}</div><b style={{ fontSize: 18 }}><Pastille ton={TON_STATUT[statut]}>{t(`ft.statuts.${statut}`)}</Pastille></b><small>{statut === 'soumise' ? t('ft.enValidation') : statut === 'validee' ? t('ft.partiePaie') : t('ft.aSoumettre')}</small></div>
      </div>
      <div className="card flush"><div className="tablewrap" style={{ border: 0 }}>
        <table className="ts">
          <thead><tr><th>{t('ft.activite')}</th>{f.jours.map((j: string, i: number) => <th key={j} className={(i > 4 ? 'we' : '') + (f.feries[j] ? ' fe' : '')} title={f.feries[j] ? t('ft.ferie') : undefined}>{jourCourt(j, lang)}</th>)}<th>{t('ft.total')}</th>{peutSaisir && <th />}</tr></thead>
          <tbody>
            {lignes.map((l, i) => (
              <tr key={i}>
                <td>{l.auto || !peutSaisir ? <><b>{nomLigne(l, t)}</b><span>{l.auto ? t('ft.absenceValidee') : l.sous}</span></> : <>
                  <input className="act" aria-label={t('ft.activite')} placeholder={t('ft.activite')} value={l.activite} onChange={(e) => changer(i, 'activite', e.target.value)} />
                  <input className="act sous" aria-label={t('ft.sousActivite')} placeholder={t('ft.sousActivite')} value={l.sous ?? ''} onChange={(e) => changer(i, 'sous', e.target.value)} />
                </>}</td>
                {l.heures.map((v, j) => (
                  <td key={j} className={(j > 4 ? 'we' : '') + (f.feries[f.jours[j]] ? ' fe' : '')}>
                    <input className="h" inputMode="decimal" aria-label={`${nomLigne(l, t)} ${jourCourt(f.jours[j], lang)}`} disabled={!peutSaisir || l.auto}
                      value={v === 0 ? '' : String(v)} onChange={(e) => changerH(i, j, e.target.value.replace(/[^0-9.,]/g, ''))} />
                  </td>
                ))}
                <td className="rt">{nombre(l.heures.reduce((a: number, b) => a + h(b), 0), lang, 2)} h</td>
                {peutSaisir && <td>{!l.auto && <button className="suppr" aria-label={t('app.supprimer')} onClick={() => { setLignes(lignes.filter((_, x) => x !== i)); setModifie(true); }}>×</button>}</td>}
              </tr>
            ))}
            {peutSaisir && <tr><td colSpan={10}><button className="sm sec" onClick={() => { setLignes([...lignes, { activite: '', sous: '', heures: [0, 0, 0, 0, 0, 0, 0] }]); setModifie(true); }}><Icone nom="plus" taille={14} />{t('ft.ajouterActivite')}</button></td></tr>}
            <tr className="tot"><td>{t('ft.totalJour')}</td>{totJour.map((v: number, j: number) => <td key={j} className={v > f.heures_jour ? 'over' : ''}>{v ? `${nombre(v, lang, 2)} h` : ''}</td>)}<td className={sup > 0 ? 'over' : ''}>{nombre(total, lang, 2)} h</td>{peutSaisir && <td />}</tr>
          </tbody>
        </table>
      </div></div>
      <MessageErreur erreur={enreg.error ?? soum.error} />
      <div className="g2 egal">
        <div className="card"><h3>{t('ft.repartition')}</h3>
          <div className="meter">{lignes.map((l, i) => { const v = l.heures.reduce((a: number, b) => a + h(b), 0); return v > 0 ? <i key={i} style={{ width: `${(v / Math.max(total, 1)) * 100}%`, background: COULEURS[i % COULEURS.length] }} /> : null; })}</div>
          <div className="legende">{lignes.filter((l) => l.activite).map((l, i) => <span key={i}><i style={{ background: COULEURS[i % COULEURS.length] }} />{nomLigne(l, t)} {nombre(l.heures.reduce((a: number, b) => a + h(b), 0), lang, 2)} h</span>)}</div>
        </div>
        <div className="card"><h3>{t('ft.regles')}</h3><p className="muted" style={{ margin: 0, fontSize: 13 }}>{t('ft.reglesTexte', { s: f.heures_semaine, j: f.heures_jour })}</p></div>
      </div>
    </>
  );
}

/** Feuilles de la semaine pour un manager ou les RH. */
function FeuillesEquipe({ semaine, actif, onChoix }: { semaine: string; actif: string; onChoix: (id: string) => void }) {
  const { t, i18n } = useTranslation();
  const q = useQuery({ queryKey: ['feuilles', semaine], queryFn: () => get<any[]>(`/temps/feuilles?semaine=${semaine}`) });
  return (
    <div className="card flush"><h3>{t('ft.equipe')}</h3>
      {(q.data ?? []).length === 0 ? <div style={{ padding: 16 }}><Vide>{t('ft.aucuneFeuille')}</Vide></div> : (
        <div className="tablewrap" style={{ border: 0 }}><table>
          <thead><tr><th>{t('doc.employe')}</th><th>{t('ft.total')}</th><th>{t('ft.heuresSup')}</th><th>{t('cg.statut')}</th></tr></thead>
          <tbody>{(q.data ?? []).map((x) => (
            <tr key={x.id} className={x.employe.id === actif ? 'selection' : ''} style={{ cursor: 'pointer' }} onClick={() => onChoix(x.employe.id)}>
              <td><span className="personne"><Avatar nom={x.employe.nom} prenoms={x.employe.prenoms} /><span><strong>{x.employe.prenoms} {x.employe.nom}</strong><small>{x.employe.matricule}</small></span></span></td>
              <td>{nombre(x.total, i18n.language, 2)} h</td><td>{nombre(x.heures_sup, i18n.language, 2)} h</td>
              <td><Pastille ton={TON_STATUT[x.statut]}>{t(`ft.statuts.${x.statut}`)}</Pastille></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </div>
  );
}

export default function FeuillesTemps() {
  const { t } = useTranslation();
  const { moi } = useAuth();
  const [params, setParams] = useSearchParams();
  const equipe = moi?.droits?.temps?.perimetre !== 'soi';
  const employe = params.get('employe') ?? moi?.utilisateur.employe_id ?? '';
  const semaine = lundiDe(params.get('semaine') ?? undefined);
  const emps = useQuery({ queryKey: ['employes-choix-200'], queryFn: () => get<any>('/employes?statut=actif&par_page=200'), enabled: equipe });
  const aller = (p: Record<string, string>) => setParams({ ...(employe ? { employe } : {}), semaine, ...p });
  const selecteur = equipe ? (
    <select aria-label={t('doc.employe')} value={employe} onChange={(e) => aller({ employe: e.target.value })}>
      <option value="">{t('doc.choisirEmploye')}</option>
      {(emps.data?.data ?? []).map((e: any) => <option key={e.id} value={e.id}>{e.prenoms} {e.nom}</option>)}
    </select>
  ) : undefined;
  return (
    <>
      {employe ? <FeuilleSemaine employeId={employe} semaine={semaine} selecteur={selecteur} onSemaine={(s) => aller({ semaine: s })} />
        : equipe ? <Entete titre={t('ft.titre')}>{selecteur}</Entete> : <Vide>{t('erreurs.aucun_employe_lie')}</Vide>}
      {equipe && <FeuillesEquipe semaine={semaine} actif={employe} onChoix={(id) => aller({ employe: id })} />}
    </>
  );
}
