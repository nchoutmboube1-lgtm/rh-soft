<?php

namespace App\Paie;

use InvalidArgumentException;

/**
 * Moteur de calcul de paie, indépendant de la base : le même code sert au bulletin réel et à la simulation.
 * Ordre : gains (par « ordre »), puis agrégats (brut, brut fiscal, brut cotisable), puis retenues, puis charges patronales.
 */
class Moteur
{
    public const VARIABLES = [
        'SALAIRE_BASE', 'PRORATA', 'ANCIENNETE_ANS', 'NB_ENFANTS', 'BRUT', 'BRUT_FISCAL', 'BRUT_COTISABLE',
        'TAUX_HORAIRE', 'HEURES_SUP', 'HS_120', 'HS_130', 'HS_140', 'JOURS_CONGE_PRIS', 'SALAIRE_MOYEN_JOUR',
        'QUANTITE', 'BASE', 'TAUX',
    ];

    private const ORDRE_TYPES = ['gain', 'retenue', 'patronale'];

    /**
     * @param array $pack contenu du pack (parametres, baremes)
     * @param array $rubriques liste de rubriques (tableaux : code, libelle, type, imposable, cotisable, mode, formule, base, taux, unite, ordre, actif)
     * @param array $parametres paramètres de l'entreprise qui remplacent ceux du pack (ex. TAUX_AT)
     */
    public function __construct(private array $pack, private array $rubriques, private array $parametres = []) {}

    public static function variablesDisponibles(array $pack): array
    {
        return array_values(array_unique(array_merge(self::VARIABLES, array_keys($pack['parametres'] ?? []))));
    }

    /**
     * @param array $ctx SALAIRE_BASE, PRORATA, ANCIENNETE_ANS, HS_*, JOURS_CONGE_PRIS, SALAIRE_MOYEN_JOUR…,
     *                   'elements' => [code => montant], 'variables' => [code => [montant?, quantite?, commentaire?]]
     */
    public function calculer(array $ctx): array
    {
        $params = array_merge($this->pack['parametres'] ?? [], array_intersect_key($this->parametres, $this->pack['parametres'] ?? []));
        $base = (float) ($ctx['SALAIRE_BASE'] ?? 0);
        $vars = array_merge(array_fill_keys(self::VARIABLES, 0.0), $params, [
            'SALAIRE_BASE' => $base,
            'PRORATA' => 1.0,
        ]);
        foreach (self::VARIABLES as $v) {
            if (isset($ctx[$v]) && is_numeric($ctx[$v])) $vars[$v] = (float) $ctx[$v];
        }
        if (empty($ctx['TAUX_HORAIRE'])) {
            $vars['TAUX_HORAIRE'] = round($base / max(1, (float) ($params['HEURES_MOIS'] ?? 173.33)), 2);
        }
        if (empty($ctx['SALAIRE_MOYEN_JOUR'])) {
            $vars['SALAIRE_MOYEN_JOUR'] = round($base / max(1, (float) ($params['JOURS_OUVRABLES_MOIS'] ?? 26)), 2);
        }
        $vars['HEURES_SUP'] = $vars['HS_120'] + $vars['HS_130'] + $vars['HS_140'];

        $rubriques = array_values(array_filter($this->rubriques, fn ($r) => $r['actif'] ?? true));
        foreach ($rubriques as $r) $vars['R'.$r['code']] = 0.0;
        usort($rubriques, fn ($a, $b) => [array_search($a['type'], self::ORDRE_TYPES), $a['ordre'] ?? 500, $a['code']]
            <=> [array_search($b['type'], self::ORDRE_TYPES), $b['ordre'] ?? 500, $b['code']]);

        $elements = $ctx['elements'] ?? [];
        $variables = $ctx['variables'] ?? [];
        $baremes = $this->pack['baremes'] ?? [];
        $lignes = [];
        $tot = ['brut' => 0.0, 'brut_fiscal' => 0.0, 'brut_cotisable' => 0.0, 'retenues' => 0.0, 'patronales' => 0.0];
        $agregatsFaits = false;

        foreach ($rubriques as $r) {
            if ($r['type'] !== 'gain' && ! $agregatsFaits) {
                $vars['BRUT'] = $tot['brut'];
                $vars['BRUT_FISCAL'] = $tot['brut_fiscal'];
                $vars['BRUT_COTISABLE'] = $tot['brut_cotisable'];
                $agregatsFaits = true;
            }
            $v = $variables[$r['code']] ?? null;
            $vars['QUANTITE'] = (float) ($v['quantite'] ?? 0);
            $vars['BASE'] = 0.0;
            $vars['TAUX'] = 0.0;
            $montant = null;

            if ($r['mode'] === 'fixe') {
                $montant = $v['montant'] ?? $elements[$r['code']] ?? null;
            } elseif ($r['mode'] === 'variable' && $v === null) {
                $montant = null;
            }
            if ($r['mode'] !== 'fixe' && ($r['mode'] === 'formule' || $v !== null)) {
                $vars['BASE'] = $this->eval($r, 'base', $vars, $baremes);
                $vars['TAUX'] = $this->eval($r, 'taux', $vars, $baremes);
                $montant = isset($v['montant']) && $v['montant'] !== '' && $v['montant'] !== null
                    ? (float) $v['montant']
                    : (! empty($r['formule']) ? $this->eval($r, 'formule', $vars, $baremes) : 0.0);
            }
            if ($montant === null) continue;
            $montant = round((float) $montant);
            $vars['R'.$r['code']] = $montant;
            if ($montant == 0.0) continue;

            if ($r['type'] === 'gain') {
                $tot['brut'] += $montant;
                if ($r['imposable'] ?? false) $tot['brut_fiscal'] += $montant;
                if ($r['cotisable'] ?? false) $tot['brut_cotisable'] += $montant;
            } elseif ($r['type'] === 'retenue') {
                $tot['retenues'] += $montant;
            } else {
                $tot['patronales'] += $montant;
            }
            $lignes[] = [
                'code' => $r['code'],
                'libelle' => $r['libelle'],
                'type' => $r['type'],
                'imposable' => (bool) ($r['imposable'] ?? false),
                'base' => ! empty($r['base']) ? round($vars['BASE'], 2) : null,
                'taux' => ! empty($r['taux']) ? round($vars['TAUX'], 4) : null,
                'unite' => $r['unite'] ?? null,
                'montant' => $montant,
                'commentaire' => $v['commentaire'] ?? null,
            ];
        }
        if (! $agregatsFaits) {
            $vars['BRUT_FISCAL'] = $tot['brut_fiscal'];
            $vars['BRUT_COTISABLE'] = $tot['brut_cotisable'];
        }
        $tot['net'] = $tot['brut'] - $tot['retenues'];
        $tot['cout'] = $tot['brut'] + $tot['patronales'];

        return ['lignes' => $lignes, 'totaux' => $tot];
    }

    /** Valeur cible : salaire de base qui donne au moins ce net (recherche par dichotomie, à l'unité près). */
    public function netVersBrut(float $netCible, array $ctx): array
    {
        $bas = 0.0;
        $haut = max(100000.0, $netCible * 4);
        $netDe = function (float $b) use ($ctx) {
            return $this->calculer(array_merge($ctx, ['SALAIRE_BASE' => $b, 'TAUX_HORAIRE' => null, 'SALAIRE_MOYEN_JOUR' => null]))['totaux']['net'];
        };
        if ($netDe(0) >= $netCible) {
            $haut = 0.0;
        }
        while ($haut - $bas > 1) {
            $milieu = floor(($bas + $haut) / 2);
            if ($netDe($milieu) >= $netCible) $haut = $milieu;
            else $bas = $milieu;
        }
        $res = $this->calculer(array_merge($ctx, ['SALAIRE_BASE' => $haut, 'TAUX_HORAIRE' => null, 'SALAIRE_MOYEN_JOUR' => null]));
        return ['salaire_base' => $haut] + $res;
    }

    private function eval(array $r, string $champ, array $vars, array $baremes): float
    {
        $expr = $r[$champ] ?? null;
        if ($expr === null || $expr === '') return 0.0;
        try {
            return (new Formule($vars, $baremes))->evaluer((string) $expr);
        } catch (InvalidArgumentException $e) {
            throw new ErreurFormule($r['code'], $e->getMessage());
        }
    }
}
