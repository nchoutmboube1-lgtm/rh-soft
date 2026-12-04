import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { get } from '../api';
import EmployeForm from './EmployeForm';
import { useAuth } from '../auth';
import { Avatar, Entete, Icone, Pastille, dateCourte, libelle, moisAnnee } from '../ui';

export default function Employes() {
  const { t, i18n } = useTranslation();
  const { peut } = useAuth();
  const lang = i18n.language;
  const [params] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [page, setPage] = useState(1);
  const [statut, setStatut] = useState('actif');
  const [direction, setDirection] = useState('');
  const [typeContrat, setTypeContrat] = useState('');
  const liste = useQuery({
    queryKey: ['employes', q, page, statut, direction, typeContrat],
    queryFn: () => get(`/employes?page=${page}&q=${encodeURIComponent(q)}${statut ? `&statut=${statut}` : ''}${direction ? `&unite_id=${direction}` : ''}${typeContrat ? `&type_contrat=${typeContrat}` : ''}`),
  });
  const unites = useQuery({ queryKey: ['unites'], queryFn: () => get<any[]>('/organisation/unites'), enabled: peut('organisation') });
  const toutes = unites.data ?? [];
  const racines = new Set(toutes.filter((u) => !u.parent_id).map((u) => u.id));
  const sous = toutes.filter((u) => u.parent_id && racines.has(u.parent_id));
  const directions = sous.length ? sous : toutes.filter((u) => !u.parent_id);

  const [ouvert, setOuvert] = useState(params.get('nouveau') === '1');
  const navigate = useNavigate();
  const ecrire = peut('employes', 'ecriture');
  const total = liste.data?.total ?? 0;

  const pastilleStatut = (e: any) => {
    if (e.statut === 'sorti') return <Pastille ton="gris">{t('emp.statuts.sorti')}</Pastille>;
    if (e.statut === 'suspendu') return <Pastille ton="bleu">{t('emp.statuts.suspendu')}</Pastille>;
    const c = e.contrat;
    if (c?.type === 'essai') return <Pastille ton="ambre">{t('pers.essai')}</Pastille>;
    if (c?.date_fin) {
      const jours = (new Date(c.date_fin).getTime() - Date.now()) / 86400000;
      if (jours >= 0 && jours <= 30) return <Pastille ton="ambre">{t('pers.finLe', { d: dateCourte(c.date_fin, lang) })}</Pastille>;
    }
    return <Pastille ton="vert">{t('emp.statuts.actif')}</Pastille>;
  };

  return (
    <>
      <Entete titre={t('emp.titre')} sous={t('pers.sous', { n: total, d: directions.length })}>
        {ecrire && <button className="btn primary" onClick={() => setOuvert(true)}><Icone nom="plus" />{t('emp.nouveau')}</button>}
      </Entete>
      {ouvert && <EmployeForm onFermer={() => setOuvert(false)} onEnregistre={(e) => navigate(`/employes/${e.id}`)} />}
      <div className="filtres">
        <input type="search" aria-label={t('app.rechercher')} placeholder={t('pers.rechercherPlaceholder')} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        {peut('organisation') && (
          <select aria-label={t('pers.direction')} value={direction} onChange={(e) => { setDirection(e.target.value); setPage(1); }}>
            <option value="">{t('pers.toutesDirections')}</option>
            {directions.map((u) => <option key={u.id} value={u.id}>{libelle(u.libelle, lang)}</option>)}
          </select>
        )}
        <select aria-label={t('pers.contrat')} value={typeContrat} onChange={(e) => { setTypeContrat(e.target.value); setPage(1); }}>
          <option value="">{t('pers.tousContrats')}</option>
          {['CDI', 'CDD', 'essai', 'stage'].map((k) => <option key={k} value={k}>{t(`ctr.types.${k}`)}</option>)}
        </select>
        <select aria-label={t('emp.statut')} value={statut} onChange={(e) => { setStatut(e.target.value); setPage(1); }}>
          <option value="">{t('pers.tousStatuts')}</option>
          {['actif', 'suspendu', 'sorti'].map((s) => <option key={s} value={s}>{t(`emp.statuts.${s}`)}</option>)}
        </select>
        <span className="pill">{t('pers.trie')}</span>
      </div>
      <div className="card flush">
        <table>
          <thead><tr><th>{t('nav.employes')}</th><th>{t('emp.matricule')}</th><th>{t('pers.direction')}</th><th>{t('pers.contrat')}</th><th>{t('pers.entree')}</th><th>{t('emp.statut')}</th></tr></thead>
          <tbody>
            {(liste.data?.data ?? []).map((e: any) => (
              <tr key={e.id}>
                <td><Link to={`/employes/${e.id}`} className="personne"><Avatar nom={e.nom} prenoms={e.prenoms} /><span><strong>{e.prenoms} {e.nom}</strong><small>{libelle(e.emploi?.intitule, lang)}</small></span></Link></td>
                <td className="mono">{e.matricule}</td>
                <td>{libelle(e.direction?.libelle ?? e.unite?.libelle, lang)}</td>
                <td>{e.contrat ? <Pastille ton={e.contrat.type === 'CDI' ? 'vert' : 'ambre'}>{t(`ctr.types.${e.contrat.type}`)}</Pastille> : '—'}</td>
                <td>{moisAnnee(e.date_embauche, lang)}</td>
                <td>{pastilleStatut(e)}</td>
              </tr>
            ))}
            {liste.data && liste.data.data.length === 0 && <tr><td colSpan={6} className="muted">{t('app.aucun')}</td></tr>}
          </tbody>
        </table>
      </div>
      {liste.data && (
        <div className="pager">
          <button disabled={page <= 1} onClick={() => setPage(page - 1)}>{t('app.precedent')}</button>
          <span className="muted">{liste.data.current_page} / {liste.data.last_page}</span>
          <button disabled={page >= liste.data.last_page} onClick={() => setPage(page + 1)}>{t('app.suivant')}</button>
        </div>
      )}
    </>
  );
}
