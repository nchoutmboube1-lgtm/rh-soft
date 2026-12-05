<?php

namespace App\Paie;

use InvalidArgumentException;

/**
 * Évaluateur de formules de paie, sans eval() : nombres, variables (MAJUSCULES), + - * / ( ),
 * comparaisons (< <= > >= = !=) et fonctions : SI, MIN, MAX, ARRONDI, ARRONDI_INF, PLAFOND, BAREME, BAREME_PROGRESSIF.
 * Les barèmes viennent du pack pays. Une variable inconnue lève une erreur (jamais 0 en silence).
 */
class Formule
{
    private array $jetons = [];
    private int $i = 0;

    /** @param array<string,float> $vars @param array<string,array> $baremes */
    public function __construct(private array $vars = [], private array $baremes = []) {}

    public function evaluer(string $expr): float
    {
        $this->jetons = self::decouper($expr);
        $this->i = 0;
        $v = $this->comparaison();
        if ($this->i < count($this->jetons)) {
            throw new InvalidArgumentException('formule_invalide');
        }
        return $v;
    }

    /** Variables utilisées par une formule (pour l'aide à la saisie et la validation). */
    public static function variables(string $expr): array
    {
        $j = self::decouper($expr);
        $out = [];
        foreach ($j as $k => $t) {
            if ($t[0] === 'id' && (($j[$k + 1][1] ?? null) !== '(')) {
                $out[] = $t[1];
            }
        }
        return array_values(array_unique($out));
    }

    public static function valider(string $expr, array $variablesConnues, array $baremes): ?string
    {
        try {
            (new self(array_fill_keys($variablesConnues, 1.0), $baremes))->evaluer($expr);
            return null;
        } catch (InvalidArgumentException $e) {
            return $e->getMessage();
        }
    }

    private static function decouper(string $s): array
    {
        $out = [];
        $n = strlen($s);
        for ($i = 0; $i < $n;) {
            $c = $s[$i];
            if (ctype_space($c)) { $i++; continue; }
            if (ctype_digit($c) || ($c === '.' && $i + 1 < $n && ctype_digit($s[$i + 1]))) {
                $j = $i;
                while ($j < $n && (ctype_digit($s[$j]) || $s[$j] === '.')) $j++;
                $out[] = ['nb', (float) substr($s, $i, $j - $i)];
                $i = $j;
                continue;
            }
            if (ctype_alpha($c) || $c === '_') {
                $j = $i;
                while ($j < $n && (ctype_alnum($s[$j]) || $s[$j] === '_')) $j++;
                $out[] = ['id', strtoupper(substr($s, $i, $j - $i))];
                $i = $j;
                continue;
            }
            if ($c === "'" || $c === '"') {
                $j = strpos($s, $c, $i + 1);
                if ($j === false) throw new InvalidArgumentException('formule_invalide');
                $out[] = ['txt', substr($s, $i + 1, $j - $i - 1)];
                $i = $j + 1;
                continue;
            }
            $deux = substr($s, $i, 2);
            if (in_array($deux, ['<=', '>=', '!='], true)) { $out[] = ['op', $deux]; $i += 2; continue; }
            if (str_contains('+-*/(),<>=', $c)) { $out[] = ['op', $c]; $i++; continue; }
            throw new InvalidArgumentException('formule_invalide');
        }
        return $out;
    }

    private function voir(): ?array { return $this->jetons[$this->i] ?? null; }
    private function prendre(string $op): bool
    {
        $t = $this->voir();
        if ($t && $t[0] === 'op' && $t[1] === $op) { $this->i++; return true; }
        return false;
    }
    private function exiger(string $op): void { if (! $this->prendre($op)) throw new InvalidArgumentException('formule_invalide'); }

    private function comparaison(): float
    {
        $a = $this->somme();
        foreach (['<=', '>=', '!=', '<', '>', '='] as $op) {
            if ($this->prendre($op)) {
                $b = $this->somme();
                return (float) match ($op) { '<=' => $a <= $b, '>=' => $a >= $b, '!=' => abs($a - $b) > 1e-9, '<' => $a < $b, '>' => $a > $b, '=' => abs($a - $b) < 1e-9 };
            }
        }
        return $a;
    }

    private function somme(): float
    {
        $v = $this->produit();
        while (true) {
            if ($this->prendre('+')) $v += $this->produit();
            elseif ($this->prendre('-')) $v -= $this->produit();
            else return $v;
        }
    }

    private function produit(): float
    {
        $v = $this->unaire();
        while (true) {
            if ($this->prendre('*')) $v *= $this->unaire();
            elseif ($this->prendre('/')) { $d = $this->unaire(); $v = $d == 0.0 ? 0.0 : $v / $d; }
            else return $v;
        }
    }

    private function unaire(): float
    {
        if ($this->prendre('-')) return -$this->unaire();
        if ($this->prendre('+')) return $this->unaire();
        return $this->atome();
    }

    private function atome(): float
    {
        $t = $this->voir();
        if (! $t) throw new InvalidArgumentException('formule_invalide');
        if ($t[0] === 'nb') { $this->i++; return $t[1]; }
        if ($this->prendre('(')) { $v = $this->comparaison(); $this->exiger(')'); return $v; }
        if ($t[0] !== 'id') throw new InvalidArgumentException('formule_invalide');
        $this->i++;
        $nom = $t[1];
        if (! $this->prendre('(')) {
            if (! array_key_exists($nom, $this->vars)) throw new InvalidArgumentException("variable_inconnue:$nom");
            return (float) $this->vars[$nom];
        }
        // Appel de fonction
        if ($nom === 'BAREME' || $nom === 'BAREME_PROGRESSIF') {
            $b = $this->voir();
            if (! $b || $b[0] !== 'txt') throw new InvalidArgumentException('formule_invalide');
            $this->i++;
            $this->exiger(',');
            $x = $this->comparaison();
            $this->exiger(')');
            $table = $this->baremes[$b[1]] ?? throw new InvalidArgumentException("bareme_inconnu:{$b[1]}");
            return $nom === 'BAREME' ? self::bareme($table, $x) : self::progressif($table, $x);
        }
        $args = [];
        if (! $this->prendre(')')) {
            do { $args[] = $this->comparaison(); } while ($this->prendre(','));
            $this->exiger(')');
        }
        return match ($nom) {
            'SI' => count($args) === 3 ? ($args[0] != 0.0 ? $args[1] : $args[2]) : throw new InvalidArgumentException('formule_invalide'),
            'MIN' => $args ? min($args) : 0.0,
            'MAX' => $args ? max($args) : 0.0,
            'ARRONDI' => round($args[0] ?? 0, (int) ($args[1] ?? 0)),
            'ARRONDI_INF' => ($p = ($args[1] ?? 1)) > 0 ? floor(($args[0] ?? 0) / $p) * $p : floor($args[0] ?? 0),
            'PLAFOND' => min($args[0] ?? 0, $args[1] ?? 0),
            default => throw new InvalidArgumentException("fonction_inconnue:$nom"),
        };
    }

    /** Barème à montants fixes : [[seuil_max|null, montant], …] (le premier seuil qui contient x). */
    public static function bareme(array $table, float $x): float
    {
        foreach ($table as [$max, $montant]) {
            if ($max === null || $x <= $max) return (float) $montant;
        }
        return 0.0;
    }

    /** Barème progressif par tranches : [[seuil_max|null, taux], …]. */
    public static function progressif(array $table, float $x): float
    {
        $impot = 0.0;
        $bas = 0.0;
        foreach ($table as [$max, $taux]) {
            if ($x <= $bas) break;
            $haut = $max === null ? $x : min($x, $max);
            $impot += ($haut - $bas) * $taux;
            if ($max === null) break;
            $bas = $max;
        }
        return $impot;
    }
}
