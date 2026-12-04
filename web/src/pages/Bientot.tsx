import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Entete, Icone } from '../ui';
import { BIENTOT } from '../modules';

export default function Bientot({ cle }: { cle: string }) {
  const { t } = useTranslation();
  const e = BIENTOT.find((x) => x.cle === cle)!;
  const points = t(`bt.${cle}`, { returnObjects: true }) as unknown as string[];
  return (
    <>
      <Entete titre={t(`nav.${cle}`)} sous={t('bt.aide', { n: e.bientot })}><span className="pastille ambre">{t('bt.livraison', { n: e.bientot })}</span></Entete>
      <div className="card bientot">
        <div className="bientot-ic"><Icone nom={e.icone} taille={28} /></div>
        <h3>{t('bt.titre')}</h3>
        <p className="muted">{t('bt.prevu')} :</p>
        <ul>{Array.isArray(points) && points.map((p) => <li key={p}>{p}</li>)}</ul>
        <p><Link to="/" className="btn sec">{t('bt.retour')}</Link></p>
      </div>
    </>
  );
}
