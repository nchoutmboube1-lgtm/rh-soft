import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { get, post } from '../api';
import { useAuth } from '../auth';
import { Champ, MessageErreur, Modale, libelle } from '../ui';

/** Nouveau contrat (brouillon, puis activation) : les CDD, essais et stages exigent une date de fin. */
export default function NouveauContrat({ employeId, onFermer }: { employeId: string; onFermer: () => void }) {
  const { t, i18n } = useTranslation();
  const { peut } = useAuth();
  const qc = useQueryClient();
  const emplois = useQuery({ queryKey: ['emplois'], queryFn: () => get<any[]>('/organisation/emplois'), enabled: peut('organisation') });
  const [f, setF] = useState({ type: 'CDI', date_debut: new Date().toISOString().slice(0, 10), date_fin: '', fin_essai: '', salaire_base: '', temps_travail_hebdo: '40', emploi_id: '', categorie: '', echelon: '', activer: true });
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const choisirEmploi = (id: string) => {
    const em = (emplois.data ?? []).find((x) => x.id === id);
    setF({ ...f, emploi_id: id, categorie: em?.categorie ?? f.categorie, echelon: em?.echelon ?? f.echelon, salaire_base: f.salaire_base || (em?.salaire_minimum ? String(Math.round(em.salaire_minimum)) : '') });
  };
  const creer = useMutation({
    mutationFn: async () => {
      const { activer, ...corps } = f;
      const c = await post(`/employes/${employeId}/contrats`, Object.fromEntries(Object.entries(corps).map(([k, v]) => [k, v === '' ? null : v])));
      if (activer) await post(`/contrats/${c.id}/activer`);
      return c;
    },
    onSuccess: () => { void qc.invalidateQueries(); onFermer(); },
  });
  const finRequise = f.type !== 'CDI';
  return (
    <Modale titre={t('ctr.nouveau')} onFermer={onFermer}>
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); creer.mutate(); }}>
        <div className="grille-form">
          <Champ label={t('ctr.type')}><select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value, date_fin: e.target.value === 'CDI' ? '' : f.date_fin })}>{['CDI', 'CDD', 'essai', 'stage'].map((k) => <option key={k} value={k}>{t(`ctr.types.${k}`)}</option>)}</select></Champ>
          <Champ label={t('ctr2.emploi')}><select value={f.emploi_id} onChange={(e) => choisirEmploi(e.target.value)}><option value="" />{(emplois.data ?? []).map((x) => <option key={x.id} value={x.id}>{libelle(x.intitule, i18n.language)} ({x.code})</option>)}</select></Champ>
          <Champ label={t('ctr.debut')}><input type="date" required value={f.date_debut} onChange={set('date_debut')} /></Champ>
          <Champ label={t('ctr.fin')}><input type="date" required={finRequise} disabled={!finRequise} value={f.date_fin} onChange={set('date_fin')} /></Champ>
          <Champ label={t('ctr.finEssai')}><input type="date" value={f.fin_essai} onChange={set('fin_essai')} /></Champ>
          <Champ label={t('ctr.heures')}><input type="number" min={1} max={80} value={f.temps_travail_hebdo} onChange={set('temps_travail_hebdo')} /></Champ>
          <Champ label={t('ctr.salaire')}><input type="number" min={0} required value={f.salaire_base} onChange={set('salaire_base')} /></Champ>
          <Champ label={t('ctr3.categorieEchelon')}>
            <span className="row" style={{ flexWrap: 'nowrap', gap: 8 }}><input aria-label={t('org.categorie')} value={f.categorie} onChange={set('categorie')} placeholder={t('org.categorie')} /><input aria-label={t('org.echelon')} value={f.echelon} onChange={set('echelon')} placeholder={t('org.echelon')} /></span>
          </Champ>
        </div>
        <label className="case"><input type="checkbox" checked={f.activer} onChange={(e) => setF({ ...f, activer: e.target.checked })} /> {t('ctr3.activerTout')}</label>
        <MessageErreur erreur={creer.error} />
        <div className="modale-pied"><button type="button" onClick={onFermer}>{t('app.annuler')}</button><button className="btn primary" disabled={creer.isPending}>{t('app.creer')}</button></div>
      </form>
    </Modale>
  );
}
