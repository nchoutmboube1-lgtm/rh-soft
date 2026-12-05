<?php

namespace App\Paie;

use App\Models\Bulletin;
use App\Models\Entreprise;
use App\Support\Pdf;
use Carbon\Carbon;

/** Bulletin de paie PDF, modèles « standard » (base, taux, gains, retenues) et « detaille » (avec la colonne des charges patronales). */
class BulletinPdf
{
    public const MODELES = ['standard', 'detaille'];

    public static function generer(Bulletin $b, Entreprise $ent, string $langue = 'fr', ?string $modele = null): string
    {
        $T = self::TEXTES[$langue] ?? self::TEXTES['fr'];
        $modele = in_array($modele, self::MODELES, true) ? $modele : ($b->modele ?: 'standard');
        $d = $b->donnees;
        $e = $d['employe'];
        $tot = $d['totaux'];
        $lib = fn ($v) => is_array($v) ? ($v[$langue] ?? $v['fr'] ?? (reset($v) ?: '')) : (string) $v;
        $nb = fn ($n) => number_format((float) $n, 0, ',', ' ');
        [$debut, $fin] = Paie::bornes($b->periode);
        $date = fn ($x) => Carbon::parse($x)->format('d/m/Y');
        $bleu = [0.07, 0.17, 0.32];
        $gris = [0.4, 0.43, 0.5];

        $pdf = (new Pdf)->page();
        $g = 40; $dr = Pdf::L - 40;
        $pdf->texte($g, 52, mb_strtoupper($ent->raison_sociale), 14, true, 'g', $bleu);
        $pdf->texte($dr, 52, $T['titre'], 14, true, 'd', $bleu);
        $pdf->texte($g, 68, trim(($ent->adresse ?: '').($ent->n_contribuable ? ' · NIU '.$ent->n_contribuable : '')), 8.5, false, 'g', $gris);
        $pdf->texte($dr, 68, strtr($T['periode'], [':d' => $date($debut), ':f' => $date($fin)]), 8.5, false, 'd', $gris);
        $pdf->trait($g, 80, $dr, 80, 1.4, $bleu);

        // Identité
        $emploi = $lib($e['emploi'] ?? '');
        $categorie = trim(($emploi ? $emploi.', ' : '').($e['categorie'] ? $T['cat'].' '.$e['categorie'] : '').($e['echelon'] ? ' '.$T['ech'].' '.$e['echelon'] : ''), ', ');
        $cols = [
            [$T['employe'], trim(($e['prenoms'] ?? '').' '.mb_strtoupper($e['nom'] ?? ''))],
            [$T['matricule'], $e['matricule']],
            [$T['categorie'], $categorie ?: '-'],
            [$T['anciennete'], strtr($T['ans'], [':n' => $e['anciennete_ans'] ?? 0])],
        ];
        $w = ($dr - $g) / 4;
        foreach ($cols as $i => [$k, $v]) {
            $pdf->texte($g + $i * $w, 98, $k, 7.5, false, 'g', $gris);
            $pdf->texte($g + $i * $w, 111, mb_strimwidth((string) $v, 0, 34, '…'), 9, true);
        }
        $pdf->texte($g, 128, $T['cnps'].' '.($e['n_cnps'] ?: '-').'  ·  '.$T['paiement'].' '.($T[$e['mode_paiement'] ?? 'virement'] ?? ''), 7.5, false, 'g', $gris);

        // Tableau
        $compact = $modele !== 'detaille';
        $x = $compact
            ? ['rub' => $g + 8, 'base' => 330, 'taux' => 390, 'gain' => 470, 'ret' => $dr - 8]
            : ['rub' => $g + 8, 'base' => 290, 'taux' => 340, 'gain' => 410, 'ret' => 470, 'pat' => $dr - 8];
        $y = 142;
        $pdf->rect($g, $y, $dr - $g, 20, $bleu);
        $blanc = [1, 1, 1];
        $pdf->texte($x['rub'], $y + 13.5, $T['rubrique'], 8.5, true, 'g', $blanc);
        $pdf->texte($x['base'], $y + 13.5, $T['base'], 8.5, true, 'd', $blanc);
        $pdf->texte($x['taux'], $y + 13.5, $T['taux'], 8.5, true, 'd', $blanc);
        $pdf->texte($x['gain'], $y + 13.5, $T['gain'], 8.5, true, 'd', $blanc);
        $pdf->texte($x['ret'], $y + 13.5, $T['retenue'], 8.5, true, 'd', $blanc);
        if (! $compact) $pdf->texte($x['pat'], $y + 13.5, $T['patronal'], 8.5, true, 'd', $blanc);
        $y += 20;

        $ligne = function (array $l) use ($pdf, $x, &$y, $g, $dr, $lib, $nb, $T, $compact) {
            $libelle = $lib($l['libelle']).(! empty($l['commentaire']) ? ' ('.$l['commentaire'].')' : '');
            $pdf->texte($x['rub'], $y + 13, mb_strimwidth($libelle, 0, $compact ? 58 : 46, '…'), 8.5);
            if ($l['base'] !== null) $pdf->texte($x['base'], $y + 13, $nb($l['base']), 8.5, false, 'd');
            $taux = match ($l['unite']) {
                '%' => $l['taux'] !== null ? rtrim(rtrim(number_format($l['taux'] * 100, 2, ',', ' '), '0'), ',').' %' : '',
                'j' => $l['taux'] !== null ? $nb($l['taux']).' '.$T['j'] : '',
                'h' => $l['taux'] !== null ? rtrim(rtrim(number_format($l['taux'], 2, ',', ' '), '0'), ',').' h' : '',
                'bareme' => $T['bareme'],
                default => '',
            };
            if ($taux !== '') $pdf->texte($x['taux'], $y + 13, $taux, 8.5, false, 'd');
            $col = ['gain' => 'gain', 'retenue' => 'ret', 'patronale' => 'pat'][$l['type']];
            if (isset($x[$col])) $pdf->texte($x[$col], $y + 13, $nb($l['montant']), 8.5, false, 'd');
            $y += 18;
            $pdf->trait($g, $y, $dr, $y, 0.4);
        };
        $total = function (string $libelle, array $valeurs) use ($pdf, $x, &$y, $g, $dr, $nb) {
            $pdf->rect($g, $y, $dr - $g, 18, [0.93, 0.95, 0.97]);
            $pdf->texte($x['rub'], $y + 12.5, $libelle, 8.5, true);
            foreach ($valeurs as $col => $v) if (isset($x[$col])) $pdf->texte($x[$col], $y + 12.5, $nb($v), 8.5, true, 'd');
            $y += 18;
        };

        $lignes = $d['lignes'];
        foreach (array_filter($lignes, fn ($l) => $l['type'] === 'gain') as $l) $ligne($l);
        $total($T['brut'], ['gain' => $tot['brut']]);
        foreach (array_filter($lignes, fn ($l) => $l['type'] === 'retenue' || ($l['type'] === 'patronale' && ! $compact)) as $l) $ligne($l);
        $total($compact ? $T['total_ret'] : $T['totaux'], ['ret' => $tot['retenues'], 'pat' => $tot['patronales']]);

        // Bas de bulletin
        $y += 16;
        $infos = [
            [$T['brut_fiscal'], $tot['brut_fiscal']],
            [$T['brut_cotisable'], $tot['brut_cotisable']],
            [strtr($T['cumul'], [':a' => substr($b->periode, 0, 4)]), $d['cumuls']['brut_fiscal'] ?? 0],
            [$T['charges'], $tot['patronales']],
        ];
        foreach ($infos as $i => [$k, $v]) {
            $pdf->texte($g + $i * $w, $y, $k, 7.5, false, 'g', $gris);
            $pdf->texte($g + $i * $w, $y + 13, $nb($v), 9, true);
        }
        $y += 30;
        $pdf->rect($g, $y, $dr - $g, 40, [0.89, 0.96, 0.92]);
        $pdf->texte($g + 14, $y + 24, $T['net'], 11);
        $pdf->texte($dr - 14, $y + 27, $nb($tot['net']).' '.$ent->devise, 18, true, 'd', [0.02, 0.45, 0.28]);
        $y += 60;
        $pdf->texte($g, $y, strtr($T['pied'], [':v' => $d['pack'] ?? '']), 7.5, false, 'g', $gris);
        $pdf->texte($g, $y + 12, $T['conserver'], 7.5, false, 'g', $gris);

        return $pdf->sortie();
    }

    private const TEXTES = [
        'fr' => [
            'titre' => 'BULLETIN DE PAIE', 'periode' => 'Période du :d au :f', 'employe' => 'Employé', 'matricule' => 'Matricule',
            'categorie' => 'Emploi et catégorie', 'anciennete' => 'Ancienneté', 'ans' => ':n an(s)', 'cat' => 'cat.', 'ech' => 'éch.',
            'cnps' => 'N° CNPS', 'paiement' => 'Mode de paiement', 'virement' => 'Virement', 'especes' => 'Espèces',
            'rubrique' => 'Rubrique', 'base' => 'Base', 'taux' => 'Taux', 'gain' => 'Gain', 'retenue' => 'Retenue', 'patronal' => 'Patronal',
            'j' => 'j', 'bareme' => 'barème', 'brut' => 'Salaire brut', 'totaux' => 'Total des retenues et charges', 'total_ret' => 'Total des retenues',
            'brut_fiscal' => 'Brut fiscal (imposable)', 'brut_cotisable' => 'Brut cotisable CNPS', 'cumul' => 'Cumul brut fiscal :a',
            'charges' => 'Charges patronales', 'net' => 'Net à payer',
            'pied' => 'Calculé par RH Soft, pack de paie Cameroun :v.', 'conserver' => 'Conservez ce bulletin sans limitation de durée.',
        ],
        'en' => [
            'titre' => 'PAYSLIP', 'periode' => 'Period from :d to :f', 'employe' => 'Employee', 'matricule' => 'Employee ID',
            'categorie' => 'Job and category', 'anciennete' => 'Seniority', 'ans' => ':n year(s)', 'cat' => 'cat.', 'ech' => 'step',
            'cnps' => 'CNPS no.', 'paiement' => 'Payment method', 'virement' => 'Bank transfer', 'especes' => 'Cash',
            'rubrique' => 'Item', 'base' => 'Base', 'taux' => 'Rate', 'gain' => 'Earnings', 'retenue' => 'Deductions', 'patronal' => 'Employer',
            'j' => 'd', 'bareme' => 'scale', 'brut' => 'Gross salary', 'totaux' => 'Total deductions and charges', 'total_ret' => 'Total deductions',
            'brut_fiscal' => 'Taxable gross', 'brut_cotisable' => 'CNPS contributory gross', 'cumul' => 'Taxable gross :a to date',
            'charges' => 'Employer charges', 'net' => 'Net pay',
            'pied' => 'Calculated by RH Soft, Cameroon payroll pack :v.', 'conserver' => 'Keep this payslip with no time limit.',
        ],
        'es' => [
            'titre' => 'NÓMINA', 'periode' => 'Periodo del :d al :f', 'employe' => 'Empleado', 'matricule' => 'Matrícula',
            'categorie' => 'Puesto y categoría', 'anciennete' => 'Antigüedad', 'ans' => ':n año(s)', 'cat' => 'cat.', 'ech' => 'esc.',
            'cnps' => 'N.º CNPS', 'paiement' => 'Forma de pago', 'virement' => 'Transferencia', 'especes' => 'Efectivo',
            'rubrique' => 'Concepto', 'base' => 'Base', 'taux' => 'Tipo', 'gain' => 'Devengo', 'retenue' => 'Deducción', 'patronal' => 'Empresa',
            'j' => 'd', 'bareme' => 'baremo', 'brut' => 'Salario bruto', 'totaux' => 'Total deducciones y cargas', 'total_ret' => 'Total deducciones',
            'brut_fiscal' => 'Bruto imponible', 'brut_cotisable' => 'Bruto cotizable CNPS', 'cumul' => 'Bruto imponible acumulado :a',
            'charges' => 'Cargas patronales', 'net' => 'Neto a pagar',
            'pied' => 'Calculado por RH Soft, paquete de nómina Camerún :v.', 'conserver' => 'Conserve esta nómina sin límite de tiempo.',
        ],
    ];
}
