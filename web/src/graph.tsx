import { useState, type ReactNode } from 'react';

/** Petits graphiques en HTML/CSS (barres horizontales, barres empilées, colonnes mensuelles) avec infobulle au survol. */
export type Serie = { cle: string; libelle: string; classe: 's1' | 's2' };

export function Legende({ series }: { series: Serie[] }) {
  if (series.length < 2) return null;
  return <div className="gx-legende">{series.map((s) => <span key={s.cle}><i className={s.classe} />{s.libelle}</span>)}</div>;
}

/** Barres horizontales : une série (valeur affichée en texte) ou deux séries empilées. */
export function BarresH({ lignes, series, format }: { lignes: { libelle: string; valeurs: Record<string, number> }[]; series: Serie[]; format: (n: number) => string }) {
  const max = Math.max(1, ...lignes.map((l) => series.reduce((s, x) => s + (l.valeurs[x.cle] ?? 0), 0)));
  return (
    <div className="gx-barres">
      <Legende series={series} />
      {lignes.map((l) => {
        const total = series.reduce((s, x) => s + (l.valeurs[x.cle] ?? 0), 0);
        const detail = series.length > 1 ? series.map((s) => `${s.libelle} : ${format(l.valeurs[s.cle] ?? 0)}`).join(' · ') : '';
        return (
          <div key={l.libelle} className="gx-ligne" title={detail ? `${l.libelle} — ${detail}` : undefined}>
            <span className="gx-lib">{l.libelle}</span>
            <span className="gx-piste">{series.map((s) => (l.valeurs[s.cle] ?? 0) > 0 && <i key={s.cle} className={s.classe} style={{ width: `${((l.valeurs[s.cle] ?? 0) / max) * 100}%` }} />)}</span>
            <b className="gx-val">{format(total)}{detail && <small>{series.map((s) => format(l.valeurs[s.cle] ?? 0)).join(' / ')}</small>}</b>
          </div>
        );
      })}
    </div>
  );
}

/** Colonnes (une ou deux séries groupées) avec infobulle et tableau consultable. */
export function Colonnes({ points, series, format, libelleTableau, entete }: { points: { cle: string; libelle: string; valeurs: Record<string, number> }[]; series: Serie[]; format: (n: number) => string; libelleTableau: string; entete: string }) {
  const [survol, setSurvol] = useState<number | null>(null);
  const max = Math.max(1, ...points.flatMap((p) => series.map((s) => p.valeurs[s.cle] ?? 0)));
  const info: ReactNode = survol !== null && (
    <div className="gx-info" style={{ left: `${((survol + 0.5) / points.length) * 100}%` }}>
      <b>{points[survol].libelle}</b>
      {series.map((s) => <span key={s.cle}><i className={s.classe} />{series.length > 1 ? `${s.libelle} : ` : ''}{format(points[survol].valeurs[s.cle] ?? 0)}</span>)}
    </div>
  );
  return (
    <div className="gx-col-bloc">
      <Legende series={series} />
      <div className="gx-colonnes" onMouseLeave={() => setSurvol(null)}>
        {info}
        {points.map((p, i) => (
          <div key={p.cle} className={'gx-col' + (survol === i ? ' survol' : '')} onMouseEnter={() => setSurvol(i)} onFocus={() => setSurvol(i)} tabIndex={0} aria-label={`${p.libelle} ${series.map((s) => format(p.valeurs[s.cle] ?? 0)).join(' ')}`}>
            <div className="gx-col-barres">{series.map((s) => <i key={s.cle} className={s.classe} style={{ height: `${((p.valeurs[s.cle] ?? 0) / max) * 100}%` }} />)}</div>
            <small>{p.libelle}</small>
          </div>
        ))}
      </div>
      <details className="gx-tableau"><summary>{libelleTableau}</summary>
        <table><thead><tr><th>{entete}</th>{series.map((s) => <th key={s.cle} className="n">{s.libelle}</th>)}</tr></thead>
          <tbody>{points.map((p) => <tr key={p.cle}><td>{p.libelle}</td>{series.map((s) => <td key={s.cle} className="n">{format(p.valeurs[s.cle] ?? 0)}</td>)}</tr>)}</tbody></table>
      </details>
    </div>
  );
}
