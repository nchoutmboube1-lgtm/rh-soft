import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { get, post, put } from '../api';
import { Entete, MessageErreur, Vide } from '../ui';
import { quand, resumeDemande } from '../temps';

const CATEGORIES = ['validations', 'echeances', 'paie', 'reponses', 'systeme'];

/** Texte d'une notification dans la langue de l'utilisateur, à partir de sa clé et de ses paramètres. */
export function texteNotif(n: any, t: (k: string, o?: any) => string, lang: string) {
  const p = n.params ?? {};
  const type = p.type ? t(`wf.types.${p.type}`).toLowerCase() : '';
  const resume = resumeDemande(p.type, p.resume, t, lang);
  const date = p.date ? new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short' }).format(new Date(p.date + 'T00:00:00')) : '';
  return {
    titre: t(`nt.cles.${n.cle}.titre`, { ...p, type, date, defaultValue: n.cle }),
    sous: t(`nt.cles.${n.cle}.sous`, { ...p, type, resume, date, commentaire: p.commentaire ?? '', defaultValue: '' }),
  };
}

export default function Notifications() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [cat, setCat] = useState('');
  const q = useQuery({ queryKey: ['notifs', cat], queryFn: () => get<any>(`/notifications${cat ? `?categorie=${cat}` : ''}`) });
  const prefs = useQuery({ queryKey: ['notif-prefs'], queryFn: () => get<any>('/notifications/preferences') });
  const maj = () => { void qc.invalidateQueries({ queryKey: ['notifs'] }); void qc.invalidateQueries({ queryKey: ['notif-compte'] }); };
  const tout = useMutation({ mutationFn: () => post('/notifications/tout-lire'), onSuccess: maj });
  const lire = useMutation({ mutationFn: (id: string) => post(`/notifications/${id}/lire`), onSuccess: maj });
  const majPrefs = useMutation({ mutationFn: (p: any) => put('/notifications/preferences', p), onSuccess: (d) => qc.setQueryData(['notif-prefs'], d) });
  const d = q.data;
  const ouvrir = (n: any) => { if (!n.lue_le) lire.mutate(n.id); if (n.lien) navigate(n.lien); };
  return (
    <>
      <Entete titre={t('nt.titre')} sous={t('nt.sous')}>
        <button className="sec" disabled={!d?.non_lues || tout.isPending} onClick={() => tout.mutate()}>{t('nt.toutLire')}</button>
      </Entete>
      <div className="g2">
        <div className="card">
          <div className="filtres" role="tablist">
            <button role="tab" aria-selected={!cat} className={!cat ? 'actif' : ''} onClick={() => setCat('')}>{t('nt.tout')}{d ? ` · ${t('nt.nonLues', { count: d.non_lues })}` : ''}</button>
            {CATEGORIES.map((c) => <button key={c} role="tab" aria-selected={cat === c} className={cat === c ? 'actif' : ''} onClick={() => setCat(c)}>{t(`nt.cat.${c}`)}{d?.par_categorie?.[c] ? ` · ${d.par_categorie[c]}` : ''}</button>)}
          </div>
          <MessageErreur erreur={q.error} />
          {d && d.liste.length === 0 && <Vide>{t('nt.aucune')}</Vide>}
          {(d?.liste ?? []).map((n: any) => {
            const x = texteNotif(n, t, lang);
            return (
              <button key={n.id} className="nt" onClick={() => ouvrir(n)}>
                <span className={'u' + (n.lue_le ? ' r' : '')} aria-label={n.lue_le ? undefined : t('nt.nonLue')} />
                <div><b>{x.titre}</b>{x.sous && <span>{x.sous}</span>}</div>
                <small>{quand(n.created_at, lang, t)}</small>
              </button>
            );
          })}
        </div>
        <div className="card"><h3>{t('nt.preferences')}</h3>
          <div className="tablewrap" style={{ border: 0 }}><table className="prefs">
            <thead><tr><th>{t('nt.type')}</th><th>{t('nt.appli')}</th><th>{t('nt.email')}</th><th>{t('nt.sms')}</th></tr></thead>
            <tbody>{CATEGORIES.map((c) => (
              <tr key={c}><td>{t(`nt.cat.${c}`)}</td>
                {['appli', 'email', 'sms'].map((k) => (
                  <td key={k}><input type="checkbox" aria-label={`${t(`nt.cat.${c}`)} · ${t(`nt.${k}`)}`} checked={!!prefs.data?.[c]?.[k]} disabled={majPrefs.isPending}
                    onChange={(e) => majPrefs.mutate({ [c]: { [k]: e.target.checked } })} /></td>
                ))}
              </tr>
            ))}</tbody>
          </table></div>
          <p className="note">{t('nt.noteCanaux')}</p>
        </div>
      </div>
    </>
  );
}
