import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { get } from '../api';
import { Champ, Entete, Tableau } from '../ui';

export default function Audit() {
  const { t, i18n } = useTranslation();
  const [page, setPage] = useState(1);
  const [action, setAction] = useState('');
  const [table, setTable] = useState('');
  const { data } = useQuery({
    queryKey: ['audit', page, action, table],
    queryFn: () => get(`/audit?page=${page}${action ? `&action=${action}` : ''}${table ? `&table_cible=${table}` : ''}`),
  });
  const fmt = new Intl.DateTimeFormat(({ fr: 'fr-FR', en: 'en-GB', es: 'es-ES' } as any)[i18n.language], { dateStyle: 'short', timeStyle: 'medium' });
  return (
    <>
      <Entete titre={t('audit2.titre')} sous={t('audit2.sous')} />
      <div className="row" style={{ marginBottom: 12 }}>
        <Champ label={t('audit.filtreAction')}>
          <select value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }}>
            <option value="">—</option>{['creation', 'modification', 'suppression', 'connexion', 'echec_connexion', 'blocage'].map((a) => <option key={a}>{a}</option>)}
          </select>
        </Champ>
        <Champ label={t('audit.filtreTable')}><input value={table} onChange={(e) => { setTable(e.target.value); setPage(1); }} placeholder="employes" /></Champ>
      </div>
      <div className="card flush"><Tableau>
        <thead><tr><th>{t('audit.quand')}</th><th>{t('audit.action')}</th><th>{t('audit.cible')}</th><th>{t('audit.detail')}</th></tr></thead>
        <tbody>
          {(data?.data ?? []).map((l: any) => (
            <tr key={l.id}>
              <td>{fmt.format(new Date(l.created_at))}</td><td>{l.action}</td><td>{l.table_cible}</td>
              <td className="mono" style={{ fontSize: 12 }}>{l.apres ? JSON.stringify(l.apres).slice(0, 140) : ''}{l.avant ? ` ← ${JSON.stringify(l.avant).slice(0, 80)}` : ''}</td>
            </tr>
          ))}
        </tbody>
      </Tableau></div>
      {data && (
        <div className="pager">
          <button disabled={page <= 1} onClick={() => setPage(page - 1)}>{t('app.precedent')}</button>
          <span className="muted">{data.current_page} / {data.last_page}</span>
          <button disabled={page >= data.last_page} onClick={() => setPage(page + 1)}>{t('app.suivant')}</button>
        </div>
      )}
    </>
  );
}
