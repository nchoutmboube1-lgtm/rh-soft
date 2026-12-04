import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { get, post, put } from '../api';
import { useAuth } from '../auth';
import { Champ, MessageErreur, Modale, libelle } from '../ui';

const CHAMPS = ['matricule', 'civilite', 'nom', 'prenoms', 'date_naissance', 'lieu_naissance', 'sexe', 'nationalite', 'situation_familiale', 'nb_enfants',
  'telephone', 'email', 'adresse', 'n_cnps', 'niu', 'rib', 'banque_id', 'unite_org_id', 'etablissement_id', 'emploi_id', 'manager_id', 'date_embauche', 'statut'] as const;

/** Création et modification d'une fiche employé, dans une modale. */
export default function EmployeForm({ employe, onFermer, onEnregistre }: { employe?: any; onFermer: () => void; onEnregistre?: (e: any) => void }) {
  const { t, i18n } = useTranslation();
  const { peut } = useAuth();
  const qc = useQueryClient();
  const lang = i18n.language;
  const init: Record<string, string> = Object.fromEntries(CHAMPS.map((k) => [k, employe?.[k] === null || employe?.[k] === undefined ? '' : String(employe[k])]));
  if (!employe) { init.date_embauche = new Date().toISOString().slice(0, 10); init.nationalite = 'CM'; }
  const [f, setF] = useState(init);
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });

  const orga = peut('organisation');
  const unites = useQuery({ queryKey: ['unites'], queryFn: () => get<any[]>('/organisation/unites'), enabled: orga });
  const emplois = useQuery({ queryKey: ['emplois'], queryFn: () => get<any[]>('/organisation/emplois'), enabled: orga });
  const etabs = useQuery({ queryKey: ['etabs'], queryFn: () => get<any[]>('/organisation/etablissements'), enabled: orga });
  const banques = useQuery({ queryKey: ['ref', 'banque'], queryFn: () => get<any[]>('/organisation/referentiels?type=banque'), enabled: orga });
  const managers = useQuery({ queryKey: ['employes-choix'], queryFn: () => get<any>('/employes?statut=actif&par_page=200') });
  // Les numéros sensibles ne sont renvoyés qu'aux personnes qui peuvent les modifier.
  const sensibles = !employe || employe.n_cnps !== undefined;

  const enregistrer = useMutation({
    mutationFn: () => {
      const corps: Record<string, any> = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v === '' ? null : v]));
      corps.nb_enfants = corps.nb_enfants === null || corps.nb_enfants === undefined ? 0 : Number(corps.nb_enfants);
      if (!sensibles) { delete corps.n_cnps; delete corps.niu; delete corps.rib; delete corps.banque_id; }
      if (!employe) delete corps.statut;
      return employe ? put(`/employes/${employe.id}`, corps) : post('/employes', corps);
    },
    onSuccess: (e) => {
      void qc.invalidateQueries({ queryKey: ['employes'] });
      void qc.invalidateQueries({ queryKey: ['employe'] });
      void qc.invalidateQueries({ queryKey: ['parcours'] });
      void qc.invalidateQueries({ queryKey: ['tdb'] });
      onEnregistre?.(e);
      onFermer();
    },
  });

  return (
    <Modale titre={employe ? t('ef.modifier', { nom: `${employe.prenoms} ${employe.nom}` }) : t('emp.nouveau')} onFermer={onFermer} large>
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); enregistrer.mutate(); }}>
        <h4>{t('ef.identite')}</h4>
        <div className="grille-form trois">
          <Champ label={t('ef.civilite')}><select value={f.civilite} onChange={set('civilite')}><option value="" /><option value="M">{t('ef.m')}</option><option value="Mme">{t('ef.mme')}</option></select></Champ>
          <Champ label={t('emp.nom')}><input required value={f.nom} onChange={set('nom')} /></Champ>
          <Champ label={t('emp.prenoms')}><input required value={f.prenoms} onChange={set('prenoms')} /></Champ>
          <Champ label={t('fiche.naissance')}><input type="date" value={f.date_naissance} onChange={set('date_naissance')} /></Champ>
          <Champ label={t('ef.lieuNaissance')}><input value={f.lieu_naissance} onChange={set('lieu_naissance')} /></Champ>
          <Champ label={t('ef.sexe')}><select value={f.sexe} onChange={set('sexe')}><option value="" /><option value="F">{t('ef.f')}</option><option value="M">{t('ef.h')}</option></select></Champ>
          <Champ label={t('ef.nationalite')}><input maxLength={2} value={f.nationalite} onChange={(e) => setF({ ...f, nationalite: e.target.value.toUpperCase() })} /></Champ>
          <Champ label={t('fiche.famille')}>
            <select value={f.situation_familiale} onChange={set('situation_familiale')}>
              <option value="" />{['celibataire', 'marie', 'divorce', 'veuf'].map((s) => <option key={s} value={s}>{t(`fiche.sit.${s}`)}</option>)}
            </select>
          </Champ>
          <Champ label={t('ef.enfants')}><input type="number" min={0} max={30} value={f.nb_enfants} onChange={set('nb_enfants')} /></Champ>
        </div>
        <h4>{t('ef.contact')}</h4>
        <div className="grille-form trois">
          <Champ label={t('emp.telephone')}><input type="tel" value={f.telephone} onChange={set('telephone')} /></Champ>
          <Champ label={t('emp.email')}><input type="email" value={f.email} onChange={set('email')} /></Champ>
          <Champ label={t('ef.adresse')}><input value={f.adresse} onChange={set('adresse')} /></Champ>
        </div>
        <h4>{t('ef.poste')}</h4>
        <div className="grille-form trois">
          <Champ label={t('emp.matricule')}><input value={f.matricule} placeholder={employe ? '' : t('ef.matriculeAuto')} onChange={set('matricule')} /></Champ>
          <Champ label={t('emp.dateEmbauche')}><input type="date" required value={f.date_embauche} onChange={set('date_embauche')} /></Champ>
          {employe && employe.statut !== 'sorti' && (
            <Champ label={t('emp.statut')}><select value={f.statut} onChange={set('statut')}>{['actif', 'suspendu'].map((s) => <option key={s} value={s}>{t(`emp.statuts.${s}`)}</option>)}</select></Champ>
          )}
          {orga && <Champ label={t('emp.unite')}><select value={f.unite_org_id} onChange={set('unite_org_id')}><option value="" />{(unites.data ?? []).map((u) => <option key={u.id} value={u.id}>{libelle(u.libelle, lang)} ({u.code})</option>)}</select></Champ>}
          {orga && <Champ label={t('emp.emploi')}><select value={f.emploi_id} onChange={set('emploi_id')}><option value="" />{(emplois.data ?? []).map((u) => <option key={u.id} value={u.id}>{libelle(u.intitule, lang)}</option>)}</select></Champ>}
          {orga && <Champ label={t('fiche.etab')}><select value={f.etablissement_id} onChange={set('etablissement_id')}><option value="" />{(etabs.data ?? []).map((u) => <option key={u.id} value={u.id}>{u.nom}{u.ville ? `, ${u.ville}` : ''}</option>)}</select></Champ>}
          <Champ label={t('emp.manager')}>
            <select value={f.manager_id} onChange={set('manager_id')}>
              <option value="" />
              {(managers.data?.data ?? []).filter((m: any) => m.id !== employe?.id).map((m: any) => <option key={m.id} value={m.id}>{m.prenoms} {m.nom} · {m.matricule}</option>)}
            </select>
          </Champ>
        </div>
        {sensibles && (
          <>
            <h4>{t('ef.sensibles')}</h4>
            <div className="grille-form trois">
              <Champ label={t('emp.cnps')}><input value={f.n_cnps} onChange={set('n_cnps')} /></Champ>
              <Champ label={t('emp.niu')}><input value={f.niu} onChange={set('niu')} /></Champ>
              {orga && <Champ label={t('ef.banque')}><select value={f.banque_id} onChange={set('banque_id')}><option value="" />{(banques.data ?? []).map((b) => <option key={b.id} value={b.id}>{libelle(b.libelle, lang)}</option>)}</select></Champ>}
              <Champ label={t('emp.rib')}><input value={f.rib} onChange={set('rib')} /></Champ>
            </div>
            <p className="note">{t('ef.chiffre')}</p>
          </>
        )}
        <MessageErreur erreur={enregistrer.error} />
        <div className="modale-pied">
          <button type="button" onClick={onFermer}>{t('app.annuler')}</button>
          <button className="btn primary" disabled={enregistrer.isPending}>{employe ? t('app.enregistrer') : t('app.creer')}</button>
        </div>
      </form>
    </Modale>
  );
}
