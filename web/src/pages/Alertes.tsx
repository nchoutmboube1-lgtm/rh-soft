import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { get } from '../api';
import { Avatar, Entete, Pastille, dateLocale } from '../ui';

export default function Alertes() {
  const { t, i18n } = useTranslation();
  const [jours, setJours] = useState(90);
  const { data } = useQuery({ queryKey: ['alertes', jours], queryFn: () => get<any[]>(`/contrats/alertes?jours=${jours}`) });
  return (
    <>
      <Entete titre={t('ct2.titre')} sous={t('ct2.sous')}>
        <select aria-label={t('ct2.jours')} value={jours} onChange={(e) => setJours(Number(e.target.value))}>
          {[30, 60, 90, 180].map((n) => <option key={n} value={n}>{t('ct2.jrs', { n })}</option>)}
        </select>
      </Entete>
      <div className="card flush">
        <table>
          <thead><tr><th>{t('audit.action')}</th><th>{t('emp.nom')}</th><th>{t('ctr.effet')}</th><th>{t('ctr.jours')}</th></tr></thead>
          <tbody>
            {(data ?? []).map((a, i) => (
              <tr key={i}>
                <td><Pastille ton={a.type === 'fin_essai' ? 'vert' : 'ambre'}>{t(`ctr.alertes.${a.type}`)}</Pastille></td>
                <td><Link to={`/employes/${a.employe.id}`} className="personne"><Avatar nom={a.employe.nom} prenoms={a.employe.prenoms} /><span><strong>{a.employe.prenoms} {a.employe.nom}</strong><small>{a.employe.matricule}</small></span></Link></td>
                <td>{dateLocale(a.date, i18n.language)}</td><td>{a.jours_restants}</td>
              </tr>
            ))}
            {data && data.length === 0 && <tr><td colSpan={4} className="muted">{t('ctr.aucuneAlerte')}</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
