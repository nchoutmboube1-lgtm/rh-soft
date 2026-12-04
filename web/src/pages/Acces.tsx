import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { get, post } from '../api';
import { useAuth } from '../auth';
import { Champ, Entete, MessageErreur, Tableau, libelle } from '../ui';

export default function Acces() {
  const { t, i18n } = useTranslation();
  const { peut } = useAuth();
  const qc = useQueryClient();
  const [onglet, setOnglet] = useState<'roles' | 'users'>('roles');
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => get<any[]>('/acces/roles') });
  const users = useQuery({ queryKey: ['users'], queryFn: () => get('/acces/utilisateurs') });
  const [f, setF] = useState({ email: '', mot_de_passe: '', role: '' });
  const creer = useMutation({
    mutationFn: () => post('/acces/utilisateurs', { email: f.email, mot_de_passe: f.mot_de_passe, langue: i18n.language, roles: [f.role] }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['users'] }); setF({ email: '', mot_de_passe: '', role: f.role }); },
  });
  const assignables = (roles.data ?? []).filter((r) => r.code !== 'super_admin');
  return (
    <>
      <Entete titre={t('acces2.titre')} sous={t('acces2.sous')} />
      <div className="tabs" role="tablist">
        <button role="tab" className={onglet === 'roles' ? 'actif' : ''} onClick={() => setOnglet('roles')}>{t('acces.roles')}</button>
        <button role="tab" className={onglet === 'users' ? 'actif' : ''} onClick={() => setOnglet('users')}>{t('acces.utilisateurs')}</button>
      </div>
      {onglet === 'roles' && (roles.data ?? []).map((r) => (
        <div key={r.id} className="card">
          <h2 style={{ marginTop: 0 }}>{libelle(r.libelle, i18n.language)} <span className="badge">{r.code}</span></h2>
          <div className="card flush"><Tableau>
            <thead><tr><th>{t('acces.module')}</th><th>{t('acces.niveau')}</th><th>{t('acces.perimetre')}</th></tr></thead>
            <tbody>{(r.permissions ?? []).filter((p: any) => p.niveau !== 'aucun').map((p: any) => (
              <tr key={p.id}><td>{t(`acces.modules.${p.module}`)}</td><td>{t(`acces.niveaux.${p.niveau}`)}</td><td>{t(`acces.perimetres.${p.perimetre}`)}</td></tr>
            ))}</tbody>
          </Tableau></div>
        </div>
      ))}
      {onglet === 'users' && (
        <>
          {peut('acces', 'ecriture') && (
            <form className="card" onSubmit={(e: FormEvent) => { e.preventDefault(); creer.mutate(); }}>
              <h2 style={{ marginTop: 0 }}>{t('acces.nouvelUtilisateur')}</h2>
              <div className="row">
                <Champ label={t('connexion.email')}><input type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Champ>
                <Champ label={t('connexion.mdp')}><input type="password" required minLength={12} value={f.mot_de_passe} onChange={(e) => setF({ ...f, mot_de_passe: e.target.value })} autoComplete="new-password" /></Champ>
                <Champ label={t('acces.roleLabel')}>
                  <select required value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>
                    <option value="" />{assignables.map((r) => <option key={r.id} value={r.id}>{libelle(r.libelle, i18n.language)}</option>)}
                  </select>
                </Champ>
              </div>
              <p className="muted">{t('acces.mdpAide')}</p>
              <MessageErreur erreur={creer.error} />
              <p><button className="primary" disabled={creer.isPending}>{t('app.creer')}</button></p>
            </form>
          )}
          <div className="card flush"><Tableau>
            <thead><tr><th>{t('connexion.email')}</th><th>{t('acces.roles')}</th></tr></thead>
            <tbody>{(users.data?.data ?? []).map((u: any) => <tr key={u.id}><td>{u.email}</td><td>{u.roles.map((r: any) => libelle(r.libelle, i18n.language)).join(', ')}</td></tr>)}</tbody>
          </Tableau></div>
        </>
      )}
    </>
  );
}
