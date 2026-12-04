import { useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { get, post } from '../api';
import { useAuth } from '../auth';
import { Champ, Entete, Icone, MessageErreur, Modale, Pastille, Vide, argent, dateLocale, libelle } from '../ui';

const MODIFIABLES = ['salaire_base', 'emploi_id', 'categorie', 'echelon', 'temps_travail_hebdo', 'date_fin'] as const;

function Avenant({ contrat, onFermer }: { contrat: any; onFermer: () => void }) {
  const { t, i18n } = useTranslation();
  const { peut } = useAuth();
  const qc = useQueryClient();
  const emplois = useQuery({ queryKey: ['emplois'], queryFn: () => get<any[]>('/organisation/emplois'), enabled: peut('organisation') });
  const [objet, setObjet] = useState('');
  const [effet, setEffet] = useState(new Date().toISOString().slice(0, 10));
  const [m, setM] = useState<Record<string, string>>(Object.fromEntries(MODIFIABLES.map((k) => [k, contrat[k] === null || contrat[k] === undefined ? '' : String(k === 'salaire_base' ? Math.round(contrat[k]) : contrat[k])])));
  const voitSalaire = contrat.salaire_base !== undefined;
  const changes = Object.fromEntries(MODIFIABLES.filter((k) => (k !== 'salaire_base' || voitSalaire) && String(m[k] ?? '') !== String(contrat[k] === null || contrat[k] === undefined ? '' : (k === 'salaire_base' ? Math.round(contrat[k]) : contrat[k])))
    .map((k) => [k, m[k] === '' ? null : (k === 'salaire_base' || k === 'temps_travail_hebdo' ? Number(m[k]) : m[k])]));
  const envoyer = useMutation({
    mutationFn: () => post(`/contrats/${contrat.id}/avenants`, { objet, date_effet: effet, modifications: changes }),
    onSuccess: () => { void qc.invalidateQueries(); onFermer(); },
  });
  const set = (k: string) => (e: any) => setM({ ...m, [k]: e.target.value });
  const nb = Object.keys(changes).length;
  return (
    <Modale titre={t('ctr3.nouvelAvenant')} onFermer={onFermer} large>
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); envoyer.mutate(); }}>
        <div className="grille-form">
          <Champ label={t('ctr.objet')}>
            <input required list="objets-avenant" value={objet} onChange={(e) => setObjet(e.target.value)} />
            <datalist id="objets-avenant">{['promotion', 'augmentation', 'mutation', 'temps', 'prolongation'].map((o) => <option key={o} value={t(`ctr3.objets.${o}`)} />)}</datalist>
          </Champ>
          <Champ label={t('ctr.effet')}><input type="date" required value={effet} onChange={(e) => setEffet(e.target.value)} /></Champ>
        </div>
        <h4>{t('ctr3.nouvellesValeurs')}</h4>
        <div className="grille-form trois">
          {voitSalaire && <Champ label={t('ctr.salaire')}><input type="number" min={0} value={m.salaire_base} onChange={set('salaire_base')} /></Champ>}
          <Champ label={t('ctr2.emploi')}><select value={m.emploi_id} onChange={set('emploi_id')}><option value="" />{(emplois.data ?? []).map((x) => <option key={x.id} value={x.id}>{libelle(x.intitule, i18n.language)} ({x.code})</option>)}</select></Champ>
          <Champ label={t('ctr.heures')}><input type="number" min={1} max={80} value={m.temps_travail_hebdo} onChange={set('temps_travail_hebdo')} /></Champ>
          <Champ label={t('org.categorie')}><input value={m.categorie} onChange={set('categorie')} /></Champ>
          <Champ label={t('org.echelon')}><input value={m.echelon} onChange={set('echelon')} /></Champ>
          {contrat.type !== 'CDI' && <Champ label={t('ctr.fin')}><input type="date" value={m.date_fin} onChange={set('date_fin')} /></Champ>}
        </div>
        <p className="note">{nb ? t('ctr3.nbChangements', { count: nb }) : t('ctr3.aucunChangement')} {effet > new Date().toISOString().slice(0, 10) ? t('ctr3.differe') : ''}</p>
        <MessageErreur erreur={envoyer.error} />
        <div className="modale-pied"><button type="button" onClick={onFermer}>{t('app.annuler')}</button><button className="btn primary" disabled={!nb || envoyer.isPending}>{t('app.enregistrer')}</button></div>
      </form>
    </Modale>
  );
}

export default function ContratFiche() {
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const { t, i18n } = useTranslation();
  const { peut } = useAuth();
  const qc = useQueryClient();
  const lang = i18n.language;
  const c = useQuery({ queryKey: ['contrat', id], queryFn: () => get<any>(`/contrats/${id}`) });
  const emplois = useQuery({ queryKey: ['emplois'], queryFn: () => get<any[]>('/organisation/emplois'), enabled: peut('organisation') });
  const moi = useQuery({ queryKey: ['moi-ent'], queryFn: () => get<any>('/auth/moi'), staleTime: 60000 });
  const devise = moi.data?.entreprise?.devise ?? 'XAF';
  const [clore, setClore] = useState<string | null>(null);
  const activer = useMutation({ mutationFn: () => post(`/contrats/${id}/activer`), onSuccess: () => qc.invalidateQueries() });
  const cloture = useMutation({ mutationFn: () => post(`/contrats/${id}/clore`, { date_fin: clore }), onSuccess: () => { setClore(null); void qc.invalidateQueries(); } });
  if (c.isError) return <Vide>{t('app.erreur')}</Vide>;
  const k = c.data;
  if (!k) return <p>{t('app.chargement')}</p>;
  const ecrire = peut('contrats', 'ecriture');
  const avenantOuvert = params.get('avenant') === '1' && k.statut === 'actif' && ecrire;
  const auj = new Date().toISOString().slice(0, 10);
  const nomEmploi = (eid: string | null) => { const em = (emplois.data ?? []).find((x) => x.id === eid); return em ? `${libelle(em.intitule, lang)} · ${em.code}` : eid ? '…' : '∅'; };
  const fmt = (champ: string, v: any) => (v === null || v === undefined || v === '' ? '∅' : champ === 'salaire_base' ? argent(v, lang, devise) : champ === 'emploi_id' ? nomEmploi(v) : champ === 'date_fin' ? dateLocale(v, lang) : champ === 'temps_travail_hebdo' ? `${Number(v)} h` : String(v));
  const premier = (k.precedents ?? [])[0];
  const ton = k.statut === 'actif' ? 'vert' : k.statut === 'brouillon' ? 'bleu' : 'gris';
  return (
    <>
      <p className="fil"><Link to="/contrats">← {t('ct3.titre')}</Link></p>
      <Entete titre={t('ctr3.titre')} sous={<><Link to={`/employes/${k.employe.id}`}>{k.employe.prenoms} {k.employe.nom}</Link> · <span className="mono">{k.employe.matricule}</span></>}>
        <button onClick={() => window.print()}><Icone nom="print" taille={16} />{t('ctr3.imprimer')}</button>
        {ecrire && k.statut === 'brouillon' && <button className="btn primary" onClick={() => activer.mutate()}><Icone nom="check" />{t('ctr.activer')}</button>}
        {ecrire && k.statut === 'actif' && <button onClick={() => setClore(k.date_fin ?? auj)}>{t('ctr.clore')}</button>}
        {ecrire && k.statut === 'actif' && <button className="btn primary" onClick={() => setParams({ avenant: '1' }, { replace: true })}><Icone nom="plus" />{t('fiche.nouvelAvenant')}</button>}
      </Entete>
      <MessageErreur erreur={activer.error} />
      <div className="g2">
        <div className="card">
          <h3>{k.statut === 'actif' ? t('ctr2.enVigueur') : t('ctr3.contrat')}<Pastille ton={ton}>{t(`ctr.types.${k.type}`)} · {t(`ctr.statuts.${k.statut}`)}</Pastille></h3>
          <dl className="infos">
            <div><dt>{t('ctr2.type')}</dt><dd>{t(`ctr3.typesLong.${k.type}`)}</dd></div>
            <div><dt>{t('ctr2.depuis')}</dt><dd>{dateLocale(k.date_debut, lang)}{premier ? ` (${t(`ctr.types.${premier.type}`)} ${t('ctr3.du')} ${dateLocale(premier.date_debut, lang)})` : ''}</dd></div>
            <div><dt>{t('ctr2.emploi')}</dt><dd>{k.emploi ? `${libelle(k.emploi.intitule, lang)} · ${k.emploi.code}` : '—'}</dd></div>
            <div><dt>{t('ctr2.categorie')}</dt><dd>{(k.categorie ?? k.emploi?.categorie) ? t('ctr2.cat', { c: k.categorie ?? k.emploi.categorie, e: k.echelon ?? k.emploi?.echelon ?? '—' }) : '—'}</dd></div>
            {k.salaire_base !== undefined && <div><dt>{t('ctr2.salaire')}</dt><dd className="mono">{argent(k.salaire_base, lang, devise)}</dd></div>}
            <div><dt>{t('ctr2.temps')}</dt><dd>{t('ctr2.tempsVal', { h: Number(k.temps_travail_hebdo ?? 40) })}</dd></div>
            <div><dt>{t('fiche.etab')}</dt><dd>{k.etablissement ? `${k.etablissement.nom}${k.etablissement.ville ? ', ' + k.etablissement.ville : ''}` : '—'}</dd></div>
            <div><dt>{k.type === 'CDI' ? t('ctr3.duree') : t('ctr.fin')}</dt><dd>{k.date_fin ? dateLocale(k.date_fin, lang) : t('ctr3.indeterminee')}</dd></div>
          </dl>
        </div>
        <div className="card">
          <h3>{t('ctr2.echeances')}</h3>
          {k.fin_essai && (
            <div className="evt">
              <Pastille ton={k.fin_essai < auj ? 'vert' : 'ambre'}>{k.fin_essai < auj ? 'OK' : dateLocale(k.fin_essai, lang)}</Pastille>
              <div><strong>{t('ct3.periodeEssai')}</strong><br /><span className="muted">{k.fin_essai < auj ? t('ct3.termineeLe', { d: dateLocale(k.fin_essai, lang) }) : t('ct3.seTermine', { d: dateLocale(k.fin_essai, lang) })}</span></div>
            </div>
          )}
          {k.date_fin && (
            <div className="evt">
              <Pastille ton={k.statut === 'clos' ? 'gris' : 'ambre'}>{dateLocale(k.date_fin, lang)}</Pastille>
              <div><strong>{k.type === 'CDD' ? t('ctr.alertes.fin_cdd') : t('ctr.alertes.fin_contrat')}</strong><br /><span className="muted">{k.statut === 'clos' ? t('ctr3.clos') : t('ct3.renouveler')}</span></div>
            </div>
          )}
          {(k.avenants ?? []).filter((a: any) => !a.applique_le).map((a: any) => (
            <div className="evt" key={a.id}><Pastille ton="bleu">{dateLocale(a.date_effet, lang)}</Pastille><div><strong>{a.objet}</strong><br /><span className="muted">{t('ct3.avenantPrevu')}</span></div></div>
          ))}
          {!k.fin_essai && !k.date_fin && !(k.avenants ?? []).some((a: any) => !a.applique_le) && <p className="muted">{t('ctr2.aucuneEcheance')}</p>}
        </div>
      </div>
      <div className="card flush">
        <h3>{t('ctr2.avenants')}</h3>
        <table>
          <thead><tr><th>{t('ctr2.n')}</th><th>{t('ctr2.date')}</th><th>{t('ctr2.objet')}</th><th>{t('ctr2.changement')}</th><th>{t('ctr.statut')}</th></tr></thead>
          <tbody>
            {(k.avenants ?? []).map((a: any, i: number, tous: any[]) => (
              <tr key={a.id}>
                <td>{tous.length - i}</td><td>{dateLocale(a.date_effet, lang)}</td><td>{a.objet}</td>
                <td className="mono changement">{Object.keys(a.apres ?? {}).map((ch) => (
                  <span key={ch}><del>{fmt(ch, a.avant?.[ch])}</del> → <ins>{fmt(ch, a.apres[ch])}</ins></span>
                ))}</td>
                <td>{a.applique_le ? <Pastille ton="vert">{t('ct3.applique')}</Pastille> : <Pastille ton="bleu">{t('ct3.prevu')}</Pastille>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {(k.avenants ?? []).length === 0 && <Vide>{t('ct3.aucunAvenant')}</Vide>}
      </div>
      {avenantOuvert && <Avenant contrat={k} onFermer={() => setParams({}, { replace: true })} />}
      {clore && (
        <Modale titre={t('ctr3.cloreTitre')} onFermer={() => setClore(null)}>
          <form onSubmit={(e: FormEvent) => { e.preventDefault(); cloture.mutate(); }}>
            <Champ label={t('ctr.fin')}><input type="date" required value={clore} onChange={(e) => setClore(e.target.value)} /></Champ>
            <p className="note">{t('ctr3.cloreAide')}</p>
            <MessageErreur erreur={cloture.error} />
            <div className="modale-pied"><button type="button" onClick={() => setClore(null)}>{t('app.annuler')}</button><button className="btn danger-plein" disabled={cloture.isPending}>{t('ctr.clore')}</button></div>
          </form>
        </Modale>
      )}
    </>
  );
}
