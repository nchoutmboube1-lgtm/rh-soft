import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { get } from '../api';
import { useAuth } from '../auth';
import { Entete, Icone, Pastille, argent, dateCourte, libelle } from '../ui';

type Tdb = {
  effectif_actif: number; entrees_30j: number; masse_salariale: number | null; contrats_echeance_30j: number; perimetre: string;
  par_direction: { id: string | null; libelle: Record<string, string>; effectif: number }[];
  a_venir: { type: string; date: string; employe: string; employe_id: string }[];
};

export default function Accueil({ lie, ent }: { lie: boolean; ent: any }) {
  const { t, i18n } = useTranslation();
  const { moi, peut } = useAuth();
  const lang = i18n.language;
  const d = useQuery({ queryKey: ['tdb'], queryFn: () => get<Tdb>('/tableau-de-bord'), enabled: lie && peut('employes') });
  const emp = useQuery({ queryKey: ['moi-emp', moi?.utilisateur.employe_id], queryFn: () => get<any>(`/employes/${moi!.utilisateur.employe_id}`), enabled: !!moi?.utilisateur.employe_id && lie, retry: false });
  const brut = emp.data?.prenoms ?? (moi?.utilisateur.email.split('@')[0] ?? '').split(/[._-]/)[0];
  const nom = brut.charAt(0).toUpperCase() + brut.slice(1);
  const dateLongue = new Intl.DateTimeFormat(({ fr: 'fr-FR', en: 'en-GB', es: 'es-ES' } as any)[lang] ?? 'fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
  const t2 = d.data;
  const max = Math.max(1, ...(t2?.par_direction ?? []).map((x) => x.effectif));
  const ton = (type: string) => (type === 'fin_essai' ? 'vert' : 'ambre');

  return (
    <>
      <Entete titre={t('dash.bonjour', { nom })} sous={`${dateLongue.charAt(0).toUpperCase() + dateLongue.slice(1)}${ent ? ' · ' + ent.raison_sociale : ''}`}>
        {lie && peut('employes', 'ecriture') && <Link to="/employes?nouveau=1" className="btn"><Icone nom="plus" />{t('dash.nouvel')}</Link>}
      </Entete>
      {!lie && <div className="card"><p className="muted">{t('accueil.aide')}</p></div>}
      {lie && t2 && (
        <>
          <div className="g4">
            <div className="card kpi"><div className="t">{t('dash.effectif')}<i><Icone nom="users" /></i></div><b>{t2.effectif_actif}</b><small><span className="up">{t('dash.entrees', { n: t2.entrees_30j })}</span></small></div>
            <div className="card kpi"><div className="t">{t('dash.masse')}<i><Icone nom="wallet" /></i></div><b>{t2.masse_salariale === null ? '—' : argent(t2.masse_salariale, lang, ent?.devise ?? 'XAF')}</b><small>{t2.masse_salariale === null ? t('dash.paieAide') : t('dash.masseAide', { devise: ent?.devise ?? 'XAF' })}</small></div>
            <div className="card kpi"><div className="t">{t('dash.absents')}<i><Icone nom="calendar" /></i></div><b>—</b><small>{t('dash.absentsAide')}</small></div>
            <div className="card kpi"><div className="t">{t('dash.echeance')}<i className="ambre"><Icone nom="doc" /></i></div><b>{t2.contrats_echeance_30j}</b><small className="warn">{t('dash.echeanceAide')}</small></div>
          </div>
          <div className="g2">
            <div className="card">
              <h3>{t('dash.demandes')}<Pastille ton="ambre">{t('nav.bientot')} · 7</Pastille></h3>
              <p className="muted">{t('dash.demandesAide')}</p>
              <h3 style={{ marginTop: 18 }}>{t('dash.paie')}<Pastille ton="ambre">{t('nav.bientot')} · 8</Pastille></h3>
              <p className="muted">{t('dash.paieAide')}</p>
            </div>
            <div className="card">
              <h3>{t('dash.aVenir')}{peut('contrats') && <Link to="/contrats">{t('dash.toutVoir')}</Link>}</h3>
              {t2.a_venir.length === 0 && <p className="muted">{t('dash.rienAVenir')}</p>}
              {t2.a_venir.map((a, i) => (
                <div className="evt" key={i}>
                  <Pastille ton={ton(a.type)}>{dateCourte(a.date, lang)}</Pastille>
                  <div><strong>{t(`ctr.alertes.${a.type}`)} · {a.employe}</strong></div>
                </div>
              ))}
            </div>
          </div>
          <div className="card">
            <h3>{t('dash.parDirection')}</h3>
            {t2.par_direction.map((x) => (
              <div className="barre" key={x.id ?? 'sans'}>
                <span>{libelle(x.libelle, lang)}</span>
                <div className="piste"><div className="rempli" style={{ width: `${(x.effectif / max) * 100}%` }} /></div>
                <b>{x.effectif}</b>
              </div>
            ))}
            <p className="note">{t('dash.perimetre', { p: t(`dash.p_${t2.perimetre}`) })}</p>
          </div>
        </>
      )}
      {lie && !t2 && !d.isError && peut('employes') && <p className="muted">{t('app.chargement')}</p>}
    </>
  );
}
