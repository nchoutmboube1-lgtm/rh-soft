import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { get, ouvrirFichier, post } from '../api';
import { useAuth } from '../auth';
import { Entete, Icone, MessageErreur, Pastille, Vide, libelle } from '../ui';
import { jourCourt, jourMois, nombre } from '../temps';
import { TON_STATUT } from './Conges';
import { montant, nomMois } from '../paie';

export default function Espace() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const qc = useQueryClient();
  const { peut } = useAuth();
  const q = useQuery({ queryKey: ['espace'], queryFn: () => get<any>('/espace') });
  const bul = useQuery({ queryKey: ['mes-bulletins'], queryFn: () => get<any[]>('/paie/mes-bulletins') });
  const dernier = bul.data?.[0];
  const [erreurPdf, setErreurPdf] = useState<unknown>(null);
  const pdf = (id: string) => { setErreurPdf(null); ouvrirFichier(`/paie/bulletins/${id}/pdf?langue=${lang}`).catch(setErreurPdf); };
  const pointer = useMutation({ mutationFn: (m: 'arrivee' | 'depart') => post('/temps/pointages', { maintenant: m }), onSuccess: () => void qc.invalidateQueries({ queryKey: ['espace'] }) });
  const [erreurAttest, setErreurAttest] = useState<unknown>(null);
  // Appel direct dans le clic : le nouvel onglet doit s'ouvrir pendant le geste de l'utilisateur.
  const attestation = () => { setErreurAttest(null); ouvrirFichier(`/espace/attestation?langue=${lang}`).catch(setErreurAttest); };
  const d = q.data;
  if (!d) return <><Entete titre={t('es.titre', { prenom: '' })} /><MessageErreur erreur={q.error} /></>;
  const e = d.employe;
  const enAttente = d.prochains_conges.filter((c: any) => c.statut === 'en_attente');
  return (
    <>
      <Entete titre={t('es.titre', { prenom: e.prenoms?.split(' ')[0] ?? '' })} sous={t('es.sous')}>
        {peut('temps', 'ecriture') && (
          <div className="pointage">
            {d.pointage?.arrivee ? <Pastille ton="vert">{t('es.arriveeA', { h: d.pointage.arrivee.slice(0, 5) })}</Pastille>
              : <button className="btn" disabled={pointer.isPending} onClick={() => pointer.mutate('arrivee')}><Icone nom="clock" />{t('es.pointerArrivee')}</button>}
            {d.pointage?.arrivee && (d.pointage?.depart ? <Pastille ton="gris">{t('es.departA', { h: d.pointage.depart.slice(0, 5) })}</Pastille>
              : <button className="sec" disabled={pointer.isPending} onClick={() => pointer.mutate('depart')}>{t('es.pointerDepart')}</button>)}
          </div>
        )}
      </Entete>
      <MessageErreur erreur={pointer.error ?? erreurAttest ?? erreurPdf} />
      <div className="g4">
        <div className="card kpi"><div className="t">{t('es.solde')}<i><Icone nom="calendar" /></i></div><b>{nombre(d.solde.disponible, lang)} {t('cg.j')}</b><small>{d.solde.en_attente > 0 ? t('es.dontDemandes', { n: nombre(d.solde.en_attente, lang) }) : t('es.acquisAnnee', { n: nombre(d.solde.acquis, lang), a: d.solde.annee })}</small></div>
        <div className="card kpi"><div className="t">{t('es.bulletin')}<i><Icone nom="wallet" /></i></div><b>{dernier ? nomMois(dernier.periode, lang).split(' ')[0] : '—'}</b><small>{dernier ? <><button className="lien" onClick={() => pdf(dernier.id)}>{t('es.telechargerPdf')}</button> · {t('es.netMontant', { n: montant(dernier.net, lang) })}</> : t('es.aucunBulletin')}</small></div>
        <div className="card kpi"><div className="t">{t('es.semaine')}<i><Icone nom="clock" /></i></div><b>{nombre(d.feuille.total, lang, 2)} h</b><small><Link to="/feuilles-de-temps">{t(`es.feuille.${d.feuille.statut}`)}</Link></small></div>
        <div className="card kpi"><div className="t">{t('es.demandes')}<i><Icone nom="flow" /></i></div><b>{d.demandes_en_cours}</b><small>{d.demandes_en_cours ? t('es.enAttente') : t('es.aucuneDemande')}</small></div>
      </div>
      <div className="qa-grille">
        {peut('conges', 'ecriture') && <Link className="qa" to="/conges"><i><Icone nom="calendar" /></i><b>{t('es.demanderConge')}</b><span>{t('es.demanderCongeSous')}</span></Link>}
        <button className="qa" onClick={attestation}><i><Icone nom="doc" /></i><b>{t('es.attestation')}</b><span>{t('es.attestationSous')}</span></button>
        {dernier && <Link className="qa" to={`/bulletins/${dernier.id}`}><i><Icone nom="wallet" /></i><b>{t('es.monBulletin')}</b><span>{t('es.monBulletinSous', { mois: nomMois(dernier.periode, lang) })}</span></Link>}
        {peut('cv', 'ecriture') && <Link className="qa" to={`/cv/${e.id}`}><i><Icone nom="id" /></i><b>{t('es.cv')}</b><span>{t('es.cvSous')}</span></Link>}
      </div>
      <div className="g2 egal">
        <div className="card"><h3>{t('es.planning')}</h3>
          {d.planning.length === 0 ? <Vide>{t('es.aucunPlanning')}</Vide> : d.planning.map((p: any, i: number) => (
            <div className="li" key={i}>
              <Pastille ton={p.conge ? 'ambre' : p.horaire === 'formation' ? 'vert' : 'bleu'}>{jourCourt(p.jour, lang)}</Pastille>
              <div className="x">{p.conge
                ? <><b>{t(`cg.types.${p.conge}`)}</b><span>{t('eq.jusquau', { date: jourMois(p.jusqu_au, lang) })}</span></>
                : <><b>{t(`pr.horaires.${p.horaire}`)}{p.debut ? ` · ${p.debut} – ${p.fin}` : ''}</b><span>{libelle(e.unite, lang)}</span></>}</div>
            </div>
          ))}
          {enAttente.map((c: any) => <div className="li" key={c.id}><Pastille ton={TON_STATUT[c.statut]}>{jourMois(c.date_debut, lang)}</Pastille><div className="x"><b>{t(`cg.types.${c.type}`)} · {t('cg.statuts.en_attente').toLowerCase()}</b><span>{t('eq.jusquau', { date: jourMois(c.date_fin, lang) })}</span></div></div>)}
        </div>
        <div className="card"><h3>{t('es.infos')} {peut('employes', 'ecriture') && <Link to={`/employes/${e.id}`} style={{ fontSize: 13, fontWeight: 400 }}>{t('app.modifier')}</Link>}</h3>
          <dl className="kv">
            <div><dt>{t('es.matricule')}</dt><dd>{e.matricule}</dd></div>
            <div><dt>{t('es.emploi')}</dt><dd>{libelle(e.emploi, lang) || '—'}</dd></div>
            <div><dt>{t('es.manager')}</dt><dd>{e.manager ?? '—'}</dd></div>
            <div><dt>{t('es.unite')}</dt><dd>{libelle(e.unite, lang) || '—'}</dd></div>
            <div><dt>{t('es.telephone')}</dt><dd>{e.telephone ?? '—'}</dd></div>
            <div><dt>{t('es.embauche')}</dt><dd>{e.date_embauche ? jourMois(e.date_embauche, lang, true) : '—'}</dd></div>
          </dl>
          {d.documents.length > 0 && <>
            <h3 style={{ marginTop: 16 }}>{t('es.documents')}</h3>
            {d.documents.map((x: any) => <div className="li" key={x.id}><Icone nom="doc" /><div className="x"><b>{x.nom}</b><span>{t(`doc.dossiers.${x.dossier}`)}</span></div></div>)}
          </>}
        </div>
      </div>
    </>
  );
}
