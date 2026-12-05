import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { get, put } from '../api';
import { useAuth } from '../auth';
import { Champ, Entete, Icone, MessageErreur, Pastille, Vide } from '../ui';
import { libelleEtape } from './Conges';
import { resumeDemande } from '../temps';

const MODULE: Record<string, string> = { conge: 'conges', feuille_temps: 'temps', heures_sup: 'temps' };
const ROLES = ['rh', 'paie', 'administrateur'];

export default function Circuits() {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const { moi, peut } = useAuth();
  const [type, setType] = useState('conge');
  const [etapes, setEtapes] = useState<any[]>([]);
  const [modifie, setModifie] = useState(false);
  const [edition, setEdition] = useState(false);
  const [employe, setEmploye] = useState('');
  const liste = useQuery({ queryKey: ['circuits'], queryFn: () => get<any[]>('/circuits') });
  const circuit = (liste.data ?? []).find((c) => c.type_demande === type);
  useEffect(() => { if (circuit) { setEtapes(circuit.etapes.map((e: any) => ({ ...e }))); setModifie(false); } }, [circuit]);
  const emps = useQuery({ queryKey: ['employes-choix-200'], queryFn: () => get<any>('/employes?statut=actif&par_page=200') });
  useEffect(() => { if (!employe && emps.data?.data?.length) setEmploye((emps.data.data.find((e: any) => e.manager_id) ?? emps.data.data[0]).id); }, [emps.data, employe]);
  const apercu = useQuery({ queryKey: ['circuit-apercu', type, employe, circuit?.updated_at], queryFn: () => get<any>(`/circuits/${type}/apercu?employe_id=${employe}`), enabled: !!employe });
  const hist = useQuery({ queryKey: ['demandes-historique'], queryFn: () => get<any[]>('/demandes/historique?limite=30') });
  const droit = moi?.droits?.[MODULE[type]];
  const modifiable = peut('parametres', 'ecriture') || (droit?.niveau === 'validation' && droit?.perimetre === 'entreprise');
  const enreg = useMutation({ mutationFn: () => put(`/circuits/${type}`, { etapes }), onSuccess: () => { setEdition(false); void qc.invalidateQueries({ queryKey: ['circuits'] }); } });
  const changer = (i: number, k: string, v: any) => { setEtapes(etapes.map((e, x) => (x === i ? { ...e, [k]: v } : e))); setModifie(true); };
  const nomEmp = (emps.data?.data ?? []).find((e: any) => e.id === employe);

  return (
    <>
      <Entete titre={t('wf.titre')} sous={t('wf.sous')} />
      <div className="g2" style={{ gridTemplateColumns: 'minmax(0,.8fr) minmax(0,1.4fr)' }}>
        <div className="card" style={{ padding: 8 }}>
          {(liste.data ?? []).map((c) => (
            <button key={c.type_demande} className={'wl' + (c.type_demande === type ? ' actif' : '')} onClick={() => { setType(c.type_demande); setEdition(false); }}>
              <span><b>{t(`wf.types.${c.type_demande}`)}</b><small>{t(`wf.portee.${c.type_demande}`)}</small></span>
              <small>{t('wf.nbEtapes', { count: c.etapes.length })}</small>
            </button>
          ))}
        </div>
        <div className="card">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>{t(`wf.types.${type}`)} <span style={{ marginLeft: 'auto' }} />{circuit && <Pastille ton={circuit.actif ? 'vert' : 'gris'}>{circuit.actif ? t('wf.actif') : t('wf.inactif')}</Pastille>}
            {modifiable && !edition && <button className="sm sec" onClick={() => setEdition(true)}><Icone nom="edit" taille={14} />{t('app.modifier')}</button>}</h3>
          {!edition && (
            <div className="wf">
              {etapes.map((e, i) => (
                <div key={i} className="wst">
                  <span className="dot plein">{i + 1}</span>
                  <div className="etape"><b>{e.type === 'role' ? t(`roleNoms.${e.role}`) : t(`wf.etapes.${e.type}`)}</b>
                    <div className="tags">
                      {e.delai_heures && <span>{t('wf.tagDelai', { n: e.delai_heures })}</span>}
                      {e.jours_min && <span>{t('wf.tagJoursMin', { n: e.jours_min - 1 })}</span>}
                      {e.type !== 'role' && <span>{t('wf.tagOrganigramme')}</span>}
                      <span>{t('wf.tagAppli')}</span>
                    </div>
                  </div>
                </div>
              ))}
              <div className="wst"><span className="dot plein">{etapes.length + 1}</span><div className="etape"><b>{t('wf.priseEnCompte')}</b><div className="tags"><span>{t(`wf.final.${type}`)}</span><span>{t('wf.tagNotifEmploye')}</span></div></div></div>
            </div>
          )}
          {edition && <>
          <div className="wf">
            {etapes.map((e, i) => (
              <div key={i} className="wst">
                <span className="dot">{i + 1}</span>
                <div className="bx">
                  <Champ label={t('wf.qui')}>
                    <select value={e.type} onChange={(x) => changer(i, 'type', x.target.value)}>
                      {['manager', 'n2', 'role'].map((k) => <option key={k} value={k}>{t(`wf.etapes.${k}`)}</option>)}
                    </select>
                  </Champ>
                  {e.type === 'role' && <Champ label={t('wf.role')}>
                    <select value={e.role ?? 'rh'} onChange={(x) => changer(i, 'role', x.target.value)}>
                      {ROLES.map((r) => <option key={r} value={r}>{t(`roleNoms.${r}`)}</option>)}
                    </select>
                  </Champ>}
                  {type === 'conge' && <Champ label={t('wf.siPlusDe')}>
                    <input type="number" min={1} max={60} placeholder={t('wf.toujours')} value={e.jours_min ?? ''} onChange={(x) => changer(i, 'jours_min', x.target.value ? Number(x.target.value) : null)} />
                  </Champ>}
                  <Champ label={t('wf.delai')}>
                    <input type="number" min={1} max={720} value={e.delai_heures ?? ''} onChange={(x) => changer(i, 'delai_heures', x.target.value ? Number(x.target.value) : null)} />
                  </Champ>
                  {etapes.length > 1 && <button type="button" className="sm danger" onClick={() => { setEtapes(etapes.filter((_, x) => x !== i)); setModifie(true); }}><Icone nom="trash" taille={14} />{t('app.supprimer')}</button>}
                </div>
              </div>
            ))}
          </div>
          {etapes.length < 6 && <button type="button" className="addst" onClick={() => { setEtapes([...etapes, { type: 'role', role: 'rh', delai_heures: 24 }]); setModifie(true); }}>+ {t('wf.ajouterEtape')}</button>}
          <MessageErreur erreur={enreg.error} />
          <div className="modale-pied"><button onClick={() => { setEtapes(circuit.etapes); setModifie(false); setEdition(false); }}>{t('app.annuler')}</button><button className="btn" disabled={!modifie || enreg.isPending} onClick={() => enreg.mutate()}>{t('app.enregistrer')}</button></div>
          </>}
        </div>
      </div>
      <div className="card">
        <h3 style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          {t('wf.appliqueA', { nom: nomEmp ? `${nomEmp.prenoms} ${nomEmp.nom}` : '…' })}
          <select aria-label={t('doc.employe')} value={employe} onChange={(e) => setEmploye(e.target.value)} style={{ fontWeight: 400, marginLeft: 'auto' }}>
            {(emps.data?.data ?? []).map((e: any) => <option key={e.id} value={e.id}>{e.prenoms} {e.nom}</option>)}
          </select>
        </h3>
        {apercu.data && (
          <div className="org">
            <div className="n me"><b>{apercu.data.employe.prenoms} {apercu.data.employe.nom}</b><span>{t('wf.demande')}</span></div>
            {apercu.data.etapes.map((e: any, i: number) => {
              const l = libelleEtape(e, t);
              return <span key={i} style={{ display: 'contents' }}><i>→</i><div className="n"><b>{e.nom ?? l.qui}</b><span>{e.type === 'role' ? t('wf.titreEtape.role') : t(`wf.etapes.${e.type}`)}{e.jours_min ? ` · ${t('wf.siPlusDeN', { n: e.jours_min - 1 })}` : ''}</span></div></span>;
            })}
            <i>→</i><div className="n"><b>{t('wf.paie')}</b><span>{t('wf.priseEnCompteCourt')}</span></div>
          </div>
        )}
        <p className="note">{t('wf.noteApercu')}</p>
      </div>
      <div className="card flush"><h3>{t('wf.historique')}</h3>
        {(hist.data ?? []).length === 0 ? <div style={{ padding: 16 }}><Vide>{t('wf.aucunHistorique')}</Vide></div> : (
          <div className="tablewrap" style={{ border: 0 }}><table>
            <thead><tr><th>{t('wf.date')}</th><th>{t('wf.demandeCol')}</th><th>{t('wf.action')}</th><th>{t('wf.par')}</th><th>{t('wf.detail')}</th></tr></thead>
            <tbody>{(hist.data ?? []).map((h) => (
              <tr key={h.id}>
                <td style={{ whiteSpace: 'nowrap' }}>{new Intl.DateTimeFormat(i18n.language, { dateStyle: 'short', timeStyle: 'short' }).format(new Date(h.date))}</td>
                <td><strong>{h.employe}</strong> · {t(`wf.types.${h.type}`)}</td>
                <td><Pastille ton={h.action === 'refusee' ? 'rouge' : h.action === 'validee' ? 'vert' : h.action === 'relance' ? 'ambre' : 'bleu'}>{t(`wf.actions.${h.action}`)}</Pastille></td>
                <td><span className="ellipse auteur" title={h.par ?? ''}>{h.par ?? t('wf.systeme')}</span></td>
                <td className="muted">{h.commentaire ?? resumeDemande(h.type, h.resume, t, i18n.language)}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </div>
    </>
  );
}
