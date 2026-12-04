import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { get } from '../api';
import { Avatar, Entete, Pastille, Vide, argent, dateLocale, libelle } from '../ui';

/** Contrats en cours (avec filtres) et échéances à venir. */
export default function Contrats() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [params, setParams] = useSearchParams();
  const vue = params.get('vue') === 'echeances' ? 'echeances' : 'liste';
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [statut, setStatut] = useState('actif');
  const [page, setPage] = useState(1);
  const [jours, setJours] = useState(90);
  const moi = useQuery({ queryKey: ['moi-ent'], queryFn: () => get<any>('/auth/moi'), staleTime: 60000 });
  const devise = moi.data?.entreprise?.devise ?? 'XAF';
  const liste = useQuery({
    queryKey: ['contrats-liste', q, type, statut, page],
    queryFn: () => get(`/contrats?page=${page}&statut=${statut}&q=${encodeURIComponent(q)}${type ? `&type=${type}` : ''}`),
    enabled: vue === 'liste',
  });
  const alertes = useQuery({ queryKey: ['alertes', jours], queryFn: () => get<any[]>(`/contrats/alertes?jours=${jours}`) });
  const nbAlertes = alertes.data?.length ?? 0;
  const personne = (e: any, sous: string) => (
    <Link to={`/employes/${e.id}`} className="personne"><Avatar nom={e.nom} prenoms={e.prenoms} /><span><strong>{e.prenoms} {e.nom}</strong><small>{sous}</small></span></Link>
  );
  return (
    <>
      <Entete titre={t('ct3.titre')} sous={t('ct3.sous')} />
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={vue === 'liste'} className={vue === 'liste' ? 'actif' : ''} onClick={() => setParams({})}>{t('ct3.enCours')}</button>
        <button role="tab" aria-selected={vue === 'echeances'} className={vue === 'echeances' ? 'actif' : ''} onClick={() => setParams({ vue: 'echeances' })}>
          {t('ct3.echeances')}{nbAlertes > 0 && <span className="compteur">{nbAlertes}</span>}
        </button>
      </div>
      {vue === 'liste' && (
        <>
          <div className="filtres">
            <input type="search" aria-label={t('app.rechercher')} placeholder={t('pers.rechercherPlaceholder')} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
            <select aria-label={t('ctr.type')} value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}>
              <option value="">{t('pers.tousContrats')}</option>
              {['CDI', 'CDD', 'essai', 'stage'].map((k) => <option key={k} value={k}>{t(`ctr.types.${k}`)}</option>)}
            </select>
            <select aria-label={t('ctr.statut')} value={statut} onChange={(e) => { setStatut(e.target.value); setPage(1); }}>
              {['actif', 'brouillon', 'clos'].map((s) => <option key={s} value={s}>{t(`ct3.statuts.${s}`)}</option>)}
            </select>
          </div>
          <div className="card flush">
            <table>
              <thead><tr><th>{t('nav.employes')}</th><th>{t('ctr.type')}</th><th>{t('ctr.debut')}</th><th>{t('ctr.fin')}</th><th className="droite">{t('ctr.salaire')}</th><th /></tr></thead>
              <tbody>
                {(liste.data?.data ?? []).map((c: any) => (
                  <tr key={c.id}>
                    <td>{personne(c.employe, `${c.employe.matricule}${c.emploi ? ' · ' + libelle(c.emploi.intitule, lang) : ''}`)}</td>
                    <td><Pastille ton={c.type === 'CDI' ? 'vert' : 'ambre'}>{t(`ctr.types.${c.type}`)}</Pastille></td>
                    <td>{dateLocale(c.date_debut, lang)}</td>
                    <td>{c.date_fin ? dateLocale(c.date_fin, lang) : '—'}</td>
                    <td className="mono droite">{c.salaire_base !== undefined ? argent(c.salaire_base, lang, devise) : '—'}</td>
                    <td className="droite"><Link to={`/contrats/${c.id}`} className="btn sec mini">{t('ct3.ouvrir')}</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {liste.data && liste.data.data.length === 0 && <Vide>{t('app.aucun')}</Vide>}
          </div>
          {liste.data && liste.data.last_page > 1 && (
            <div className="pager">
              <button disabled={page <= 1} onClick={() => setPage(page - 1)}>{t('app.precedent')}</button>
              <span className="muted">{liste.data.current_page} / {liste.data.last_page}</span>
              <button disabled={page >= liste.data.last_page} onClick={() => setPage(page + 1)}>{t('app.suivant')}</button>
            </div>
          )}
        </>
      )}
      {vue === 'echeances' && (
        <>
          <div className="filtres">
            <select aria-label={t('ct2.jours')} value={jours} onChange={(e) => setJours(Number(e.target.value))}>
              {[30, 60, 90, 180].map((n) => <option key={n} value={n}>{t('ct2.jrs', { n })}</option>)}
            </select>
          </div>
          <div className="card flush">
            <table>
              <thead><tr><th>{t('ct3.echeance')}</th><th>{t('nav.employes')}</th><th>{t('ctr.effet')}</th><th>{t('ct3.dans')}</th><th /></tr></thead>
              <tbody>
                {(alertes.data ?? []).map((a, i) => (
                  <tr key={i}>
                    <td><Pastille ton={a.type === 'fin_essai' ? 'bleu' : 'ambre'}>{t(`ctr.alertes.${a.type}`)}</Pastille></td>
                    <td>{personne(a.employe, a.employe.matricule)}</td>
                    <td>{dateLocale(a.date, lang)}</td>
                    <td><Pastille ton={a.jours_restants <= 15 ? 'rouge' : a.jours_restants <= 30 ? 'ambre' : 'gris'}>{t('ct3.jours', { n: a.jours_restants })}</Pastille></td>
                    <td className="droite"><Link to={`/contrats/${a.contrat_id}`} className="btn sec mini">{t('ct3.ouvrir')}</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {alertes.data && alertes.data.length === 0 && <Vide>{t('ctr.aucuneAlerte')}</Vide>}
          </div>
        </>
      )}
    </>
  );
}
