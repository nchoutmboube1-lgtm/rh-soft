import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ErreurApi, envoyerFichier, get, telecharger } from '../api';
import { useAuth } from '../auth';
import { Entete, Icone, MessageErreur, Pastille, Vide, dateLocale } from '../ui';
import { ZoneDepot } from './Documents';

type Analyse = { nb_lignes: number; a_creer: number; a_modifier: number; nb_erreurs: number; erreurs: { ligne: number; champ: string; code: string; valeur: string }[]; colonnes_ignorees: string[]; apercu: any[]; nb_crees?: number; nb_modifies?: number };

/** Imports et exports : import des employés en trois étapes, export Excel, échanges de paie annoncés. */
export default function Imports() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const qc = useQueryClient();
  const { peut } = useAuth();
  const importer = peut('employes', 'ecriture');
  const [fichier, setFichier] = useState<File | null>(null);
  const [analyse, setAnalyse] = useState<Analyse | null>(null);
  const [fini, setFini] = useState<Analyse | null>(null);
  const historique = useQuery({ queryKey: ['imports'], queryFn: () => get<any[]>('/imports'), enabled: importer });

  const analyser = useMutation({
    mutationFn: (f: File) => envoyerFichier<Analyse>('/imports/employes', 'fichier', f, { simulation: '1' }),
    onSuccess: (a) => setAnalyse(a),
  });
  const appliquer = useMutation({
    mutationFn: () => envoyerFichier<Analyse>('/imports/employes', 'fichier', fichier!, { simulation: '0' }),
    onSuccess: (a) => { setFini(a); setAnalyse(null); setFichier(null); void qc.invalidateQueries(); },
    onError: (e) => { if (e instanceof ErreurApi && e.donnees?.erreurs) setAnalyse(e.donnees); void qc.invalidateQueries({ queryKey: ['imports'] }); },
  });
  const exporter = useMutation({ mutationFn: () => telecharger(`/exports/employes?langue=${lang}`, `${t('nav.employes').toLowerCase()}-${new Date().toISOString().slice(0, 10)}.xlsx`) });
  const modele = useMutation({ mutationFn: () => telecharger(`/imports/modele/employes?langue=${lang}`, 'modele-import-employes.xlsx') });
  const choisir = (f: File) => { setFichier(f); setAnalyse(null); setFini(null); analyser.mutate(f); };
  const recommencer = () => { setFichier(null); setAnalyse(null); analyser.reset(); appliquer.reset(); };

  const carte = (titre: string, texte: string, action: React.ReactNode, pied?: React.ReactNode) => (
    <div className="card echange">
      <h3>{titre}</h3>
      <p className="muted">{texte}</p>
      <div className="echange-pied"><div>{pied}</div>{action}</div>
    </div>
  );

  return (
    <>
      <Entete titre={t('imp.titre')} sous={t('imp.sous')} />
      <div className="echanges">
        {carte(t('imp.exportEmployes'), t('imp.exportEmployesTxt'),
          <button className="btn primary" onClick={() => exporter.mutate()} disabled={exporter.isPending}><Icone nom="download" taille={15} />{t('imp.exporter')}</button>)}
        {carte(t('imp.virement'), t('imp.virementTxt'), null, <Pastille ton="gris">{t('imp.avecPaie')}</Pastille>)}
        {carte(t('imp.ecritures'), t('imp.ecrituresTxt'), null, <Pastille ton="gris">{t('imp.avecPaie')}</Pastille>)}
        {carte(t('imp.declarations'), t('imp.declarationsTxt'), null, <Pastille ton="gris">{t('imp.avecPaie')}</Pastille>)}
      </div>
      <MessageErreur erreur={exporter.error ?? modele.error} />

      {importer && (
        <div className="grille-imports">
          <div className="card">
            <h3>{t('imp.importEmployes')}</h3>
            <p className="muted">{t('imp.importTxt')}</p>
            <div className="etape-import">
              <strong>{t('imp.etape1')}</strong>
              <button onClick={() => modele.mutate()} disabled={modele.isPending}><Icone nom="download" taille={15} />{t('imp.modele')}</button>
            </div>
            <div className="etape-import colonne">
              <strong>{t('imp.etape2')}</strong>
              <ZoneDepot texte={fichier ? fichier.name : t('imp.deposer')} accept=".xlsx,.csv" onFichier={choisir} desactive={analyser.isPending || appliquer.isPending} />
            </div>
            {analyser.isPending && <p className="muted">{t('imp.analyse')}</p>}
            <MessageErreur erreur={analyser.error ?? (appliquer.error instanceof ErreurApi && appliquer.error.donnees?.erreurs ? null : appliquer.error)} />
            {fini && <div className="succes" role="status"><Icone nom="check" taille={16} /> {t('imp.termine', { c: fini.nb_crees, m: fini.nb_modifies })}</div>}
            {analyse && (
              <div className="etape-import colonne">
                <strong>{t('imp.etape3')}</strong>
                <p>{t('imp.resume', { n: analyse.nb_lignes, c: analyse.a_creer, m: analyse.a_modifier })}</p>
                {analyse.colonnes_ignorees.length > 0 && <p className="muted">{t('imp.colonnesIgnorees', { c: analyse.colonnes_ignorees.join(', ') })}</p>}
                {analyse.nb_erreurs === 0 ? (
                  <>
                    <p className="muted">{t('imp.sansErreur')}</p>
                    <div className="tablewrap">
                      <table>
                        <thead><tr><th>{t('imp.ligne')}</th><th>{t('imp.champs.matricule')}</th><th>{t('imp.champs.nom')}</th><th>{t('imp.champs.prenoms')}</th><th /></tr></thead>
                        <tbody>{analyse.apercu.map((l) => (
                          <tr key={l.ligne}><td>{l.ligne}</td><td className="mono">{l.matricule ?? '—'}</td><td>{l.nom ?? '—'}</td><td>{l.prenoms ?? '—'}</td>
                            <td><Pastille ton={l.existant ? 'bleu' : 'vert'}>{l.existant ? t('imp.miseAJour') : t('imp.nouveau')}</Pastille></td></tr>
                        ))}</tbody>
                      </table>
                    </div>
                    <div className="row" style={{ marginTop: 12 }}>
                      <button onClick={recommencer}>{t('imp.recommencer')}</button>
                      <button className="btn primary" onClick={() => appliquer.mutate()} disabled={appliquer.isPending}>{t('imp.importer', { n: analyse.nb_lignes })}</button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="erreur" role="alert">{t('imp.avecErreurs', { n: analyse.nb_erreurs })}</div>
                    <div className="tablewrap">
                      <table className="erreurs-import">
                        <thead><tr><th>{t('imp.ligne')}</th><th>{t('imp.colonne')}</th><th>{t('imp.probleme')}</th><th>{t('imp.valeur')}</th></tr></thead>
                        <tbody>{analyse.erreurs.map((x, i) => (
                          <tr key={i}><td>{x.ligne}</td><td>{t(`imp.champs.${x.champ}`)}</td><td>{t(`imp.codes.${x.code}`)}</td><td className="mono">{x.valeur || '—'}</td></tr>
                        ))}</tbody>
                      </table>
                    </div>
                    <div className="row" style={{ marginTop: 12 }}><button onClick={recommencer}>{t('imp.recommencer')}</button></div>
                  </>
                )}
              </div>
            )}
          </div>
          <div className="card">
            <h3>{t('imp.historique')}</h3>
            {(historique.data ?? []).map((i) => (
              <div className="evt" key={i.id}>
                {i.statut === 'applique' ? <Pastille ton="vert">{t('imp.ok')}</Pastille> : <Pastille ton="ambre">{t('imp.nErreurs', { n: i.erreurs?.length ?? 0 })}</Pastille>}
                <div>
                  <strong>{i.nom_fichier}</strong><br />
                  <span className="muted">{t('imp.detailImport', { l: i.nb_lignes, c: i.nb_crees, m: i.nb_modifies })} · {dateLocale(i.created_at?.slice(0, 10), lang)}{i.utilisateur ? ` · ${i.utilisateur}` : ''}</span>
                </div>
              </div>
            ))}
            {historique.data?.length === 0 && <Vide>{t('imp.aucunImport')}</Vide>}
          </div>
        </div>
      )}
    </>
  );
}
