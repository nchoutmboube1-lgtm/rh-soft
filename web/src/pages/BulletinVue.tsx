import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery } from '@tanstack/react-query';
import { get, ouvrirFichier, post } from '../api';
import { useAuth } from '../auth';
import { Entete, Icone, MessageErreur, libelle } from '../ui';
import { montant, nomMois, tauxAffiche } from '../paie';

export default function BulletinVue() {
  const { id } = useParams();
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { peut } = useAuth();
  const q = useQuery({ queryKey: ['bulletin', id], queryFn: () => get<any>(`/paie/bulletins/${id}`) });
  const [modele, setModele] = useState<string | null>(null);
  const [erreurPdf, setErreurPdf] = useState<unknown>(null);
  const envoi = useMutation({ mutationFn: () => post<any>(`/paie/bulletins/${id}/envoyer`, { modele: modele ?? undefined }) });
  const b = q.data;
  if (!b) return <><Entete titre={t('pa.bulletinTitre')} /><MessageErreur erreur={q.error} /></>;
  const m = modele ?? b.modele ?? 'standard';
  const detaille = m === 'detaille';
  const e = b.employe;
  const [a, mo] = b.periode.split('-').map(Number);
  const fin = new Date(a, mo, 0).getDate();
  const pdf = () => { setErreurPdf(null); ouvrirFichier(`/paie/bulletins/${id}/pdf?langue=${lang}&modele=${m}`).catch(setErreurPdf); };
  const gains = b.lignes.filter((l: any) => l.type === 'gain');
  const autres = b.lignes.filter((l: any) => l.type === 'retenue' || (detaille && l.type === 'patronale'));
  const cat = [libelle(e.emploi, lang), e.categorie ? `${t('pa.cat')} ${e.categorie}` : '', e.echelon ? `${t('pa.ech')} ${e.echelon}` : ''].filter(Boolean).join(', ');
  const ligne = (l: any) => (
    <tr key={l.code}>
      <td>{libelle(l.libelle, lang)}{l.commentaire ? ` (${l.commentaire})` : ''}</td>
      <td className="n">{l.base !== null ? montant(l.base, lang) : ''}</td>
      <td className="n">{tauxAffiche(l, lang, t)}</td>
      <td className="n">{l.type === 'gain' ? montant(l.montant, lang) : ''}</td>
      <td className="n">{l.type === 'retenue' ? montant(l.montant, lang) : ''}</td>
      {detaille && <td className="n">{l.type === 'patronale' ? montant(l.montant, lang) : ''}</td>}
    </tr>
  );
  return (
    <>
      <Entete titre={t('pa.bulletinTitre')} sous={`${nomMois(b.periode, lang)} · ${e.prenoms} ${e.nom}`}>
        <select aria-label={t('pa.modele')} value={m} onChange={(ev) => setModele(ev.target.value)}>
          {['standard', 'detaille'].map((x) => <option key={x} value={x}>{t('pa.modeleChoix', { nom: t(`pa.modeles.${x}`) })}</option>)}
        </select>
        {peut('paie', 'ecriture') && b.statut === 'cloturee' && <button className="sec" disabled={envoi.isPending} onClick={() => envoi.mutate()}>{t('pa.envoyer')}</button>}
        <button className="btn" onClick={pdf}><Icone nom="download" />PDF</button>
      </Entete>
      <MessageErreur erreur={envoi.error ?? erreurPdf} />
      {envoi.isSuccess && <p className="ok-msg">{envoi.data.canal === 'email' ? t('pa.envoyeEmail', { email: envoi.data.email }) : t('pa.envoyeAppli')}</p>}
      {b.statut !== 'cloturee' && <p className="avert">{t('pa.provisoire')}</p>}
      <div className="slip">
        <div className="top">
          <div><h4>{b.entreprise.raison_sociale.toUpperCase()}</h4>{(b.entreprise.adresse || b.entreprise.n_contribuable) && <p>{[b.entreprise.adresse, b.entreprise.n_contribuable ? `NIU ${b.entreprise.n_contribuable}` : ''].filter(Boolean).join(' · ')}</p>}</div>
          <div style={{ textAlign: 'right' }}><h4>{t('pa.bulletinMaj')}</h4><p>{t('pa.periodeDu', { d: `01/${String(mo).padStart(2, '0')}/${a}`, f: `${fin}/${String(mo).padStart(2, '0')}/${a}` })}</p></div>
        </div>
        <div className="ids">
          <div><small>{t('pa.matricule')}</small><span className="mono">{e.matricule}</span></div>
          <div><small>{t('pa.categorie')}</small>{cat || '—'}</div>
          <div><small>{t('pa.anciennete')}</small>{t('pa.ans', { count: e.anciennete_ans })}</div>
          <div><small>{t('pa.modePaiement')}</small>{t(`pa.paiements.${e.mode_paiement}`)}</div>
        </div>
        <div className="tablewrap"><table>
          <thead><tr><th>{t('pa.rubrique')}</th><th className="n">{t('pa.base')}</th><th className="n">{t('pa.taux')}</th><th className="n">{t('pa.gain')}</th><th className="n">{t('pa.retenue')}</th>{detaille && <th className="n">{t('pa.patronal')}</th>}</tr></thead>
          <tbody>
            {gains.map(ligne)}
            <tr className="s"><td>{t('pa.brut')}</td><td /><td /><td className="n">{montant(b.totaux.brut, lang)}</td><td />{detaille && <td />}</tr>
            {autres.map(ligne)}
            <tr className="s"><td>{detaille ? t('pa.totalRetCharges') : t('pa.totalRetenues')}</td><td /><td /><td /><td className="n">{montant(b.totaux.retenues, lang)}</td>{detaille && <td className="n">{montant(b.totaux.patronales, lang)}</td>}</tr>
          </tbody>
        </table></div>
        <div className="ids" style={{ margin: '14px 0 0' }}>
          <div><small>{t('pa.brutFiscalImp')}</small><span className="mono">{montant(b.totaux.brut_fiscal, lang)}</span></div>
          <div><small>{t('pa.brutCotisable')}</small><span className="mono">{montant(b.totaux.brut_cotisable, lang)}</span></div>
          <div><small>{t('pa.cumulBrutFiscal', { annee: a })}</small><span className="mono">{montant(b.cumuls?.brut_fiscal, lang)}</span></div>
          <div><small>{t('pa.chargesPat')}</small><span className="mono">{montant(b.totaux.patronales, lang)}</span></div>
        </div>
        <div className="net"><span>{t('pa.net')}</span><b>{montant(b.totaux.net, lang)} {b.entreprise.devise}</b></div>
        <p className="muted petit" style={{ margin: '10px 0 0' }}>{t('pa.piedBulletin', { version: b.pack })}</p>
      </div>
    </>
  );
}
