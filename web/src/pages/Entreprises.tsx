import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { get, post } from '../api';
import { Champ, Entete, MessageErreur, Pastille, Tableau } from '../ui';
import { THEMES } from '../theme';

export default function Entreprises() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const liste = useQuery({ queryKey: ['entreprises'], queryFn: () => get<any[]>('/plateforme/entreprises') });
  const [f, setF] = useState({ code: '', raison_sociale: '', pays_code: 'CM', devise: 'XAF', langue_defaut: 'fr', theme: 'corporate', admin_email: '', admin_mot_de_passe: '' });
  const creer = useMutation({ mutationFn: () => post('/plateforme/entreprises', f), onSuccess: () => { void qc.invalidateQueries({ queryKey: ['entreprises'] }); setF({ ...f, code: '', raison_sociale: '', admin_email: '', admin_mot_de_passe: '' }); } });
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  return (
    <>
      <Entete titre={t('inst.titre')} sous={t('inst.sous')} />
      <form className="card" onSubmit={(e: FormEvent) => { e.preventDefault(); creer.mutate(); }}>
        <h2 style={{ marginTop: 0 }}>{t('ent.nouvelle')}</h2>
        <div className="row">
          <Champ label={t('ent.code')}><input required value={f.code} onChange={set('code')} /></Champ>
          <Champ label={t('ent.raison')}><input required value={f.raison_sociale} onChange={set('raison_sociale')} /></Champ>
          <Champ label={t('ent.pays')}><input required maxLength={2} value={f.pays_code} onChange={set('pays_code')} /></Champ>
          <Champ label={t('ent.devise')}><input required maxLength={3} value={f.devise} onChange={set('devise')} /></Champ>
          <Champ label={t('ent.langue')}><select value={f.langue_defaut} onChange={set('langue_defaut')}><option value="fr">FR</option><option value="en">EN</option><option value="es">ES</option></select></Champ>
          <Champ label={t('ent.themeDefaut')}><select value={f.theme} onChange={set('theme')}>{THEMES.map((x) => <option key={x} value={x}>{t(`themes.${x}`)}</option>)}</select></Champ>
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          <Champ label={t('ent.adminEmail')}><input type="email" required value={f.admin_email} onChange={set('admin_email')} /></Champ>
          <Champ label={t('ent.adminMdp')}><input type="password" required minLength={12} value={f.admin_mot_de_passe} onChange={set('admin_mot_de_passe')} autoComplete="new-password" /></Champ>
        </div>
        <MessageErreur erreur={creer.error} />
        <p><button className="primary" disabled={creer.isPending}>{t('app.creer')}</button></p>
      </form>
      <h2>{t('inst.liste')}</h2>
      <div className="card flush"><Tableau>
        <thead><tr><th>{t('ent.code')}</th><th>{t('ent.raison')}</th><th>{t('ent.pays')}</th><th>{t('ent.devise')}</th><th>{t('ent.langue')}</th><th>{t('ent.themeDefaut')}</th><th>{t('inst.statut')}</th></tr></thead>
        <tbody>{(liste.data ?? []).map((e) => <tr key={e.id}><td>{e.code}</td><td>{e.raison_sociale}</td><td>{e.pays_code}</td><td>{e.devise}</td><td>{e.langue_defaut?.toUpperCase()}</td><td>{t(`themes.${e.theme}`, { defaultValue: e.theme })}</td><td><Pastille ton={e.statut === 'actif' ? 'vert' : e.statut === 'suspendu' ? 'rouge' : 'bleu'}>{e.statut}</Pastille></td></tr>)}</tbody>
      </Tableau></div>
    </>
  );
}
