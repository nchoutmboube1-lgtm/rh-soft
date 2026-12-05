import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { get, telecharger } from '../api';
import { useAuth } from '../auth';
import { Entete, Icone, MessageErreur, libelle } from '../ui';
import { BarresH, Colonnes, type Serie } from '../graph';
import { moisCourant, montant, nomMois } from '../paie';
import { nombre } from '../temps';

const moisCourt = (cle: string, lang: string) => { const [a, m] = cle.split('-').map(Number); return new Intl.DateTimeFormat(({ fr: 'fr-FR', en: 'en-GB', es: 'es-ES' } as any)[lang] ?? 'fr-FR', { month: 'short' }).format(new Date(a, m - 1, 1)).replace('.', ''); };

export default function Rapports() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { peut } = useAuth();
  const [params, setParams] = useSearchParams();
  const onglet = params.get('onglet') ?? 'effectifs';
  const annee = Number(params.get('annee') ?? new Date().getFullYear());
  const paie = peut('paie');
  const onglets: [string, string][] = [['effectifs', t('rp.effectifs')], ['absences', t('rp.absences')], ...(paie ? [['paie', t('rp.paie')] as [string, string]] : []), ['talents', t('rp.talents')], ['exports', t('rp.exports')]];
  return (
    <>
      <Entete titre={t('rp.titre')} sous={t('rp.sous')}>
        {onglet !== 'effectifs' && onglet !== 'exports' && (
          <select aria-label={t('rp.annee')} value={annee} onChange={(e) => setParams({ onglet, annee: e.target.value })}>
            {[0, 1, 2].map((i) => new Date().getFullYear() - i).map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        )}
      </Entete>
      <div className="tabs" role="tablist">
        {onglets.map(([o, l]) => <button key={o} role="tab" aria-selected={onglet === o} className={onglet === o ? 'actif' : ''} onClick={() => setParams({ onglet: o, annee: String(annee) })}>{l}</button>)}
      </div>
      <div style={{ marginTop: 14 }}>
        {onglet === 'effectifs' && <Effectifs />}
        {onglet === 'absences' && <Absences annee={annee} />}
        {onglet === 'paie' && paie && <PaieRapport annee={annee} />}
        {onglet === 'talents' && <Talents annee={annee} />}
        {onglet === 'exports' && <Exports />}
      </div>
    </>
  );
  void lang;
}

function Kpi({ titre, valeur, aide, icone }: { titre: string; valeur: string; aide?: string; icone: string }) {
  return <div className="card kpi"><div className="t">{titre}<i><Icone nom={icone} /></i></div><b>{valeur}</b>{aide && <small>{aide}</small>}</div>;
}

function Effectifs() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const q = useQuery({ queryKey: ['rp-effectifs'], queryFn: () => get<any>('/rapports/effectifs') });
  const d = q.data;
  if (!d) return <MessageErreur erreur={q.error} />;
  const n = (x: number) => nombre(x, lang, 0);
  const hf: Serie[] = [{ cle: 'h', libelle: t('rp.hommes'), classe: 's1' }, { cle: 'f', libelle: t('rp.femmes'), classe: 's2' }];
  const tranchesAge = ['< 25', '25–34', '35–44', '45–54', '55 +'];
  const tranchesAnc = [t('rp.anc0'), t('rp.anc1'), t('rp.anc2'), t('rp.anc3'), t('rp.anc4')];
  return (
    <>
      <div className="g4">
        <Kpi titre={t('rp.effectif')} valeur={n(d.effectif)} aide={t('rp.dontFemmes', { n: d.effectif ? Math.round((d.femmes / d.effectif) * 100) : 0 })} icone="users" />
        <Kpi titre={t('rp.ageMoyen')} valeur={d.age_moyen !== null ? t('rp.ans', { n: nombre(d.age_moyen, lang) }) : '—'} icone="user" />
        <Kpi titre={t('rp.ancMoyenne')} valeur={d.anciennete_moyenne !== null ? t('rp.ans', { n: nombre(d.anciennete_moyenne, lang) }) : '—'} icone="clock" />
        <Kpi titre={t('rp.turnover')} valeur={`${nombre(d.turnover, lang)} %`} aide={t('rp.turnoverAide')} icone="swap" />
      </div>
      <div className="g2 egal" style={{ marginTop: 14 }}>
        <div className="card"><h3>{t('rp.parDirection')}</h3>
          <BarresH series={hf} format={n} lignes={d.par_direction.map((x: any) => ({ libelle: libelle(x.libelle, lang), valeurs: { h: x.h, f: x.f } }))} />
        </div>
        <div className="card"><h3>{t('rp.pyramide')}</h3>
          <BarresH series={hf} format={n} lignes={d.pyramide.map((x: any, i: number) => ({ libelle: tranchesAge[i], valeurs: x }))} />
        </div>
        <div className="card"><h3>{t('rp.parAnciennete')}</h3>
          <BarresH series={[{ cle: 'v', libelle: t('rp.effectif'), classe: 's1' }]} format={n} lignes={d.anciennete.map((x: number, i: number) => ({ libelle: tranchesAnc[i], valeurs: { v: x } }))} />
          <h3 style={{ marginTop: 18 }}>{t('rp.parContrat')}</h3>
          <BarresH series={[{ cle: 'v', libelle: t('rp.effectif'), classe: 's1' }]} format={n} lignes={Object.entries(d.contrats).map(([k, v]) => ({ libelle: k, valeurs: { v: v as number } }))} />
        </div>
        <div className="card"><h3>{t('rp.mouvements')}</h3>
          <Colonnes entete={t('rp.mois')} libelleTableau={t('rp.voirTableau')} format={n}
            series={[{ cle: 'entrees', libelle: t('rp.entrees'), classe: 's1' }, { cle: 'sorties', libelle: t('rp.sorties'), classe: 's2' }]}
            points={d.mouvements.map((m: any) => ({ cle: m.mois, libelle: moisCourt(m.mois, lang), valeurs: { entrees: m.entrees, sorties: m.sorties } }))} />
        </div>
      </div>
    </>
  );
}

function Absences({ annee }: { annee: number }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const q = useQuery({ queryKey: ['rp-absences', annee], queryFn: () => get<any>(`/rapports/absences?annee=${annee}`) });
  const d = q.data;
  if (!d) return <MessageErreur erreur={q.error} />;
  const n1 = (x: number) => nombre(x, lang, 1);
  return (
    <>
      <div className="g3">
        <Kpi titre={t('rp.joursConge')} valeur={`${n1(d.total_jours)} ${t('cg.j')}`} aide={t('rp.joursCongeAide')} icone="calendar" />
        <Kpi titre={t('rp.absenteisme')} valeur={`${nombre(d.absenteisme, lang, 2)} %`} aide={t('rp.absenteismeAide')} icone="chart" />
        <Kpi titre={t('rp.heuresSup')} valeur={`${n1(d.heures_sup)} h`} aide={t('rp.heuresSupAide')} icone="clock" />
      </div>
      <div className="g2 egal" style={{ marginTop: 14 }}>
        <div className="card"><h3>{t('rp.parTypeConge')}</h3>
          {Object.keys(d.par_type).length === 0 ? <p className="muted">{t('rp.aucuneDonnee')}</p> :
            <BarresH series={[{ cle: 'v', libelle: t('rp.jours'), classe: 's1' }]} format={(x) => `${n1(x)} ${t('cg.j')}`} lignes={Object.entries(d.par_type).map(([k, v]) => ({ libelle: t(`cg.types.${k}`), valeurs: { v: v as number } }))} />}
        </div>
        <div className="card"><h3>{t('rp.congesParMois')}</h3>
          <Colonnes entete={t('rp.mois')} libelleTableau={t('rp.voirTableau')} format={n1} series={[{ cle: 'jours', libelle: t('rp.jours'), classe: 's1' }]}
            points={d.par_mois.map((m: any) => ({ cle: m.mois, libelle: moisCourt(m.mois, lang), valeurs: { jours: m.jours } }))} />
        </div>
        <div className="card"><h3>{t('rp.hsParMois')}</h3>
          <Colonnes entete={t('rp.mois')} libelleTableau={t('rp.voirTableau')} format={n1} series={[{ cle: 'h', libelle: t('rp.heures'), classe: 's1' }]}
            points={d.par_mois.map((m: any) => ({ cle: m.mois, libelle: moisCourt(m.mois, lang), valeurs: { h: m.heures_sup } }))} />
        </div>
      </div>
    </>
  );
}

function PaieRapport({ annee }: { annee: number }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { moi } = useAuth();
  const devise = moi?.entreprise?.devise ?? 'XAF';
  const q = useQuery({ queryKey: ['rp-paie', annee], queryFn: () => get<any>(`/rapports/paie?annee=${annee}`) });
  const d = q.data;
  if (!d) return <MessageErreur erreur={q.error} />;
  const m = (x: number) => montant(x, lang);
  return (
    <>
      <div className="g4">
        <Kpi titre={t('rp.masseBrute')} valeur={m(d.totaux.brut)} aide={devise} icone="wallet" />
        <Kpi titre={t('rp.netVerse')} valeur={m(d.totaux.net)} aide={devise} icone="wallet" />
        <Kpi titre={t('rp.charges')} valeur={m(d.totaux.patronales)} aide={devise} icone="chart" />
        <Kpi titre={t('rp.cout')} valeur={m(d.totaux.cout)} aide={devise} icone="chart" />
      </div>
      <div className="g2 egal" style={{ marginTop: 14 }}>
        <div className="card"><h3>{t('rp.masseParMois')}</h3>
          {d.mois.length === 0 ? <p className="muted">{t('rp.aucuneDonnee')}</p> :
            <Colonnes entete={t('rp.mois')} libelleTableau={t('rp.voirTableau')} format={m} series={[{ cle: 'brut', libelle: t('pa.brut'), classe: 's1' }]}
              points={d.mois.map((x: any) => ({ cle: x.mois, libelle: moisCourt(x.mois, lang), valeurs: { brut: x.brut } }))} />}
        </div>
        <div className="card"><h3>{t('rp.cotisations', { annee })}</h3>
          {d.cotisations.length === 0 ? <p className="muted">{t('rp.aucuneDonnee')}</p> :
            <BarresH series={[{ cle: 'v', libelle: t('pa.montant'), classe: 's1' }]} format={m} lignes={d.cotisations.map((c: any) => ({ libelle: `${c.code} ${libelle(c.libelle, lang)}`, valeurs: { v: c.montant } }))} />}
        </div>
      </div>
      <div className="card flush" style={{ marginTop: 14 }}>
        <div className="tablewrap"><table>
          <thead><tr><th>{t('rp.mois')}</th><th>{t('pa.statut')}</th><th className="n">{t('rp.bulletins')}</th><th className="n">{t('pa.brut')}</th><th className="n">{t('pa.net')}</th><th className="n">{t('pa.chargesPat')}</th><th className="n">{t('pa.cout')}</th></tr></thead>
          <tbody>{d.mois.map((x: any) => <tr key={x.mois}><td>{nomMois(x.mois, lang)}</td><td>{x.statut ? t(`pa.statuts.${x.statut}`) : ''}</td><td className="n">{x.effectif}</td><td className="n">{m(x.brut)}</td><td className="n">{m(x.net)}</td><td className="n">{m(x.patronales)}</td><td className="n">{m(x.cout)}</td></tr>)}</tbody>
        </table></div>
      </div>
    </>
  );
}

function Talents({ annee }: { annee: number }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const q = useQuery({ queryKey: ['rp-talents', annee], queryFn: () => get<any>(`/rapports/talents?annee=${annee}`) });
  const d = q.data;
  if (!d) return <MessageErreur erreur={q.error} />;
  const n = (x: number) => nombre(x, lang, 0);
  const un: Serie[] = [{ cle: 'v', libelle: '', classe: 's1' }];
  return (
    <>
      <div className="g4">
        <Kpi titre={t('rp.offresOuvertes')} valeur={n(d.recrutement.offres_ouvertes)} aide={t('rp.candidatsAnnee', { n: d.recrutement.candidats })} icone="id" />
        <Kpi titre={t('rp.embauches')} valeur={n(d.recrutement.embauches)} icone="users" />
        <Kpi titre={t('rp.heuresFormation')} valeur={`${nombre(d.formation.heures, lang)} h`} aide={t('rp.employesFormes', { n: d.formation.employes_formes })} icone="clock" />
        <Kpi titre={t('rp.evaluations')} valeur={`${d.evaluation.signees} / ${d.evaluation.total}`} aide={d.evaluation.note_moyenne ? t('rp.noteMoyenne', { n: nombre(d.evaluation.note_moyenne, lang, 2) }) : t('rp.signees')} icone="chart" />
      </div>
      <div className="g3" style={{ marginTop: 14 }}>
        <div className="card"><h3>{t('rp.pipeline')}</h3>
          <BarresH series={un} format={n} lignes={['recue', 'preselection', 'entretien', 'offre', 'embauche', 'refuse'].map((e) => ({ libelle: t(`rc.etapes.${e}`), valeurs: { v: d.recrutement.par_etape[e] ?? 0 } }))} /></div>
        <div className="card"><h3>{t('rp.sources')}</h3>
          {Object.keys(d.recrutement.par_source).length === 0 ? <p className="muted">{t('rp.aucuneDonnee')}</p> :
            <BarresH series={un} format={n} lignes={Object.entries(d.recrutement.par_source).map(([k, v]) => ({ libelle: t(`rc.sources.${k}`), valeurs: { v: v as number } }))} />}</div>
        <div className="card"><h3>{t('rp.formationDomaine')}</h3>
          {Object.keys(d.formation.par_domaine).length === 0 ? <p className="muted">{t('rp.aucuneDonnee')}</p> :
            <BarresH series={un} format={n} lignes={Object.entries(d.formation.par_domaine).map(([k, v]) => ({ libelle: t(`fo.domaines.${k}`), valeurs: { v: v as number } }))} />}
          <p className="muted petit" style={{ marginTop: 10 }}>{t('rp.budget', { m: montant(d.formation.budget, lang) })}</p></div>
      </div>
    </>
  );
}

function Exports() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { peut } = useAuth();
  const [periode, setPeriode] = useState(moisCourant());
  const [erreur, setErreur] = useState<unknown>(null);
  const [encours, setEncours] = useState('');
  const lancer = async (type: string, avecPeriode: boolean) => {
    setErreur(null); setEncours(type);
    try { await telecharger(`/rapports/export/${type}?langue=${lang}${avecPeriode ? `&periode=${periode}` : ''}`, `${type}${avecPeriode ? '-' + periode : ''}.xlsx`); }
    catch (e) { setErreur(e); } finally { setEncours(''); }
  };
  const ligne = (type: string, avecPeriode: boolean) => (
    <div className="export-li" key={type}>
      <Icone nom="download" />
      <div className="x"><b>{t(`rp.ex.${type}.titre`)}</b><span>{t(`rp.ex.${type}.aide`)}</span></div>
      <button className="sec" disabled={!!encours} onClick={() => lancer(type, avecPeriode)}>{encours === type ? t('rp.generation') : t('rp.telecharger')}</button>
    </div>
  );
  return (
    <div className="g2 egal">
      <div className="card"><h3>{t('rp.exPersonnel')}</h3>{ligne('personnel', false)}</div>
      {peut('paie') && (
        <div className="card"><h3 style={{ display: 'flex', alignItems: 'center', gap: 10 }}>{t('rp.exPaie')}<input type="month" className="mois" style={{ marginLeft: 'auto' }} aria-label={t('pa.periode')} value={periode} onChange={(e) => e.target.value && setPeriode(e.target.value)} /></h3>
          {['livre-paie', 'cnps', 'virements'].map((x) => ligne(x, true))}
        </div>
      )}
      <MessageErreur erreur={erreur} />
    </div>
  );
}
