import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery } from '@tanstack/react-query';
import { get, post } from '../api';
import { useAuth } from '../auth';
import { Champ, Entete, MessageErreur, Modale, libelle } from '../ui';
import { montant } from '../paie';
import { aujourdhui } from '../temps';

type Scenario = { salaire_base: number; net_cible: number; anciennete_ans: number; elements: Record<string, number>; prime: number };

export default function Simulation() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { moi, peut } = useAuth();
  const devise = moi?.entreprise?.devise ?? 'XAF';
  const [sens, setSens] = useState<'brut_net' | 'net_brut'>('brut_net');
  const [qui, setQui] = useState('');
  const [s, setS] = useState<Scenario>({ salaire_base: 450000, net_cible: 400000, anciennete_ans: 0, elements: { 1200: 60000, 1300: 25000 }, prime: 0 });
  const [envoye, setEnvoye] = useState<Scenario | null>(null);
  const [compare, setCompare] = useState<{ s: Scenario; r: any; sens: string } | null>(null);
  const [appliquer, setAppliquer] = useState(false);
  const [dateEffet, setDateEffet] = useState(aujourdhui().slice(0, 8) + '01');
  const els = useQuery({ queryKey: ['paie-elements'], queryFn: () => get<any>('/paie/elements') });
  const rub = useQuery({ queryKey: ['rubriques-sim'], queryFn: () => get<any>('/paie/rubriques').catch(() => null), retry: false });
  const fixes: any[] = els.data?.rubriques ?? [];
  const employes: any[] = els.data?.employes ?? [];
  const codeDe = (id: string) => fixes.find((f) => f.id === id)?.code;
  useEffect(() => { const h = setTimeout(() => setEnvoye(s), 350); return () => clearTimeout(h); }, [s]);
  const corps = (x: Scenario, sensX: string) => ({
    sens: sensX, salaire_base: x.salaire_base, net_cible: x.net_cible, anciennete_ans: x.anciennete_ans,
    elements: x.elements, variables: x.prime ? { 1400: x.prime } : {}, employe_id: qui || undefined,
  });
  const res = useQuery({ queryKey: ['simulation', sens, envoye, qui], queryFn: () => post<any>('/paie/simulation', corps(envoye!, sens)), enabled: !!envoye, placeholderData: (p) => p, retry: false });
  const choisirEmploye = (id: string) => {
    setQui(id);
    const e = employes.find((x) => x.id === id);
    if (!e) return;
    const elements: Record<string, number> = {};
    Object.entries(e.elements ?? {}).forEach(([rid, m]) => { const c = codeDe(rid); if (c) elements[c] = Number(m); });
    setS({ ...s, salaire_base: e.salaire_base ?? 0, elements });
  };
  const app = useMutation({ mutationFn: () => post('/paie/simulation/appliquer', { employe_id: qui, salaire_base: r.salaire_base, date_effet: dateEffet, elements: s.elements }), onSuccess: () => setAppliquer(false) });
  const r = res.data;
  const tot = r?.totaux;
  const parts = useMemo(() => {
    if (!tot) return null;
    const total = tot.net + tot.retenues + tot.patronales || 1;
    return { net: (tot.net / total) * 100, ret: (tot.retenues / total) * 100, pat: (tot.patronales / total) * 100 };
  }, [tot]);
  const champNum = (label: string, v: number, f: (n: number) => void, pas = 5000) => (
    <Champ key={label} label={label}><input type="number" min={0} step={pas} value={v} onChange={(e) => f(Number(e.target.value || 0))} /></Champ>
  );
  const peutAppliquer = !!qui && peut('remuneration', 'ecriture') && peut('contrats', 'ecriture');
  const ligne = (k: string, v: any, cls = '') => <div className={'r ' + cls}><span>{k}</span><b>{v}</b></div>;
  const resultat = (x: any) => x && (
    <div className="res">
      {sens === 'net_brut' && ligne(t('pa.baseNecessaire'), montant(x.salaire_base, lang))}
      {ligne(t('pa.brut'), montant(x.totaux.brut, lang))}
      {ligne(t('pa.brutFiscal'), montant(x.totaux.brut_fiscal, lang))}
      {ligne(t('pa.retenuesSal'), '− ' + montant(x.totaux.retenues, lang))}
      {ligne(t('pa.chargesPat'), montant(x.totaux.patronales, lang))}
      {ligne(t('pa.coutAnnuel'), montant(x.totaux.cout_annuel, lang))}
      {ligne(t('pa.net'), `${montant(x.totaux.net, lang)} ${devise}`, 'big')}
      <details className="detail-sim"><summary>{t('pa.detailRubriques')}</summary>
        <table><tbody>{x.lignes.map((l: any) => <tr key={l.code}><td><span className="code">{l.code}</span> {libelle(l.libelle, lang)}</td><td className="n">{l.type === 'gain' ? '' : '− '}{montant(l.montant, lang)}{l.type === 'patronale' ? ` (${t('pa.patronal').toLowerCase()})` : ''}</td></tr>)}</tbody></table>
      </details>
    </div>
  );

  return (
    <>
      <Entete titre={t('pa.simTitre')} sous={t('pa.simSous')}>
        <div className="seg" role="tablist">
          <button className={sens === 'brut_net' ? 'on' : ''} onClick={() => setSens('brut_net')}>{t('pa.brutVersNet')}</button>
          <button className={sens === 'net_brut' ? 'on' : ''} onClick={() => setSens('net_brut')}>{t('pa.netVersBrut')}</button>
        </div>
      </Entete>
      <div className="g2 egal">
        <div className="card">
          <div className="grille-form">
            <div className="full"><Champ label={t('pa.scenario')}>
              <select value={qui} onChange={(e) => (e.target.value ? choisirEmploye(e.target.value) : setQui(''))}>
                <option value="">{t('pa.recrutement')}</option>
                {employes.filter((e) => e.salaire_base !== null).map((e) => <option key={e.id} value={e.id}>{t('pa.augmentation', { nom: `${e.prenoms} ${e.nom}`, base: montant(e.salaire_base, lang) })}</option>)}
              </select>
            </Champ></div>
            {sens === 'brut_net'
              ? champNum(t('pa.salaireBase', { devise }), s.salaire_base, (n) => setS({ ...s, salaire_base: n }))
              : champNum(t('pa.netSouhaite', { devise }), s.net_cible, (n) => setS({ ...s, net_cible: n }))}
            {fixes.filter((f) => f.type === 'gain').map((f) => champNum(libelle(f.libelle, lang) + (f.code === '1300' ? ` (${t('pa.nonImposable')})` : ''), s.elements[f.code] ?? 0, (n) => setS({ ...s, elements: { ...s.elements, [f.code]: n } })))}
            {champNum(t('pa.primeFixe'), s.prime, (n) => setS({ ...s, prime: n }))}
            {champNum(t('pa.anciennete'), s.anciennete_ans, (n) => setS({ ...s, anciennete_ans: n }), 1)}
          </div>
          <p className="muted petit" style={{ margin: '12px 0 0' }}>{t('pa.simAide', { pays: rub.data?.pack ? `${rub.data.pack.pays} ${rub.data.pack.version}` : '' })}</p>
        </div>
        <div className="card">
          <h3>{t('pa.resultat')}</h3>
          {parts && <div className="stack"><i style={{ width: `${parts.net}%`, background: 'var(--c-action)' }} /><i style={{ width: `${parts.ret}%`, background: '#7c9cc4' }} /><i style={{ width: `${parts.pat}%`, background: 'var(--c-nav)' }} /></div>}
          <div className="legende"><span><i style={{ background: 'var(--c-action)' }} />{t('pa.legNet')}</span><span><i style={{ background: '#7c9cc4' }} />{t('pa.legRet')}</span><span><i style={{ background: 'var(--c-nav)' }} />{t('pa.legPat')}</span></div>
          <MessageErreur erreur={res.error} />
          {r?.alertes?.includes('sous_smig') && <p className="avert">{t('pa.sousSmig')}</p>}
          {resultat(r)}
          <div className="actions-sim">
            <button className="sec" disabled={!r} onClick={() => setCompare({ s: { ...s }, r, sens })}>{compare ? t('pa.remplacerComparaison') : t('pa.comparer')}</button>
            {peutAppliquer && <button className="btn" disabled={!r} onClick={() => { app.reset(); setAppliquer(true); }}>{t('pa.appliquer')}</button>}
          </div>
          {app.isSuccess && <p className="ok-msg">{t('pa.applique')}</p>}
        </div>
      </div>
      {compare && r && (
        <div className="card flush" style={{ marginTop: 14 }}>
          <h3 style={{ padding: '14px 16px 0', display: 'flex' }}>{t('pa.comparaison')}<button className="sm sec" style={{ marginLeft: 'auto' }} onClick={() => setCompare(null)}>{t('pa.fermer')}</button></h3>
          <div className="tablewrap"><table>
            <thead><tr><th /><th className="n">{t('pa.scenarioA')}</th><th className="n">{t('pa.scenarioB')}</th><th className="n">{t('pa.ecart')}</th></tr></thead>
            <tbody>
              {([['pa.salaireBaseCourt', (x: any) => x.salaire_base], ['pa.brut', (x: any) => x.totaux.brut], ['pa.retenues', (x: any) => x.totaux.retenues], ['pa.net', (x: any) => x.totaux.net], ['pa.chargesPat', (x: any) => x.totaux.patronales], ['pa.coutAnnuel', (x: any) => x.totaux.cout_annuel]] as [string, (x: any) => number][]).map(([k, f]) => {
                const a = f(compare.r); const b = f(r); const d = b - a;
                return <tr key={k}><td>{t(k, { devise })}</td><td className="n">{montant(a, lang)}</td><td className="n">{montant(b, lang)}</td><td className={'n ' + (d > 0 ? 'up' : d < 0 ? 'neg' : '')}>{d > 0 ? '+' : ''}{montant(d, lang)}</td></tr>;
              })}
            </tbody>
          </table></div>
        </div>
      )}
      {appliquer && r && (
        <Modale titre={t('pa.appliquer')} onFermer={() => setAppliquer(false)}>
          <p>{t('pa.appliquerAide', { nom: employes.find((e) => e.id === qui)?.prenoms + ' ' + employes.find((e) => e.id === qui)?.nom, base: montant(r.salaire_base, lang), devise })}</p>
          <Champ label={t('pa.dateEffet')}><input type="date" value={dateEffet} onChange={(e) => setDateEffet(e.target.value)} /></Champ>
          <MessageErreur erreur={app.error} />
          <div className="modale-pied"><button className="sec" onClick={() => setAppliquer(false)}>{t('app.annuler')}</button><button className="btn" disabled={app.isPending} onClick={() => app.mutate()}>{t('pa.confirmerAvenant')}</button></div>
        </Modale>
      )}
    </>
  );
}
