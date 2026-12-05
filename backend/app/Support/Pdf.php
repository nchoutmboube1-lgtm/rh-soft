<?php

namespace App\Support;

/**
 * Générateur PDF minimal sans dépendance (A4, Helvetica, texte, traits, rectangles).
 * Suffisant pour les attestations et bulletins ; le texte est encodé en WinAnsi (accents français/espagnols).
 */
class Pdf
{
    public const L = 595.28;
    public const H = 841.89;

    private array $pages = [];
    private string $courant = '';

    public function page(): static
    {
        if ($this->courant !== '') {
            $this->pages[] = $this->courant;
        }
        $this->courant = ' ';
        return $this;
    }

    /** Texte à (x, y) mesurés depuis le haut gauche. $align : g, c, d. */
    public function texte(float $x, float $y, string $t, float $taille = 10, bool $gras = false, string $align = 'g', array $rgb = [0.1, 0.12, 0.16]): static
    {
        $w = $this->largeur($t, $taille, $gras);
        $x = $align === 'c' ? $x - $w / 2 : ($align === 'd' ? $x - $w : $x);
        $this->courant .= sprintf("BT %s rg /F%d %.2F Tf %.2F %.2F Td (%s) Tj ET\n", $this->couleur($rgb), $gras ? 2 : 1, $taille, $x, self::H - $y, $this->echapper($t));
        return $this;
    }

    /** Paragraphe avec retour à la ligne automatique ; retourne le y suivant. */
    public function paragraphe(float $x, float $y, float $largeur, string $t, float $taille = 10, float $interligne = 1.5, bool $gras = false): float
    {
        foreach (preg_split("/\n/", $t) as $bloc) {
            $ligne = '';
            foreach (preg_split('/\s+/', trim($bloc)) as $mot) {
                $essai = $ligne === '' ? $mot : "$ligne $mot";
                if ($this->largeur($essai, $taille, $gras) > $largeur && $ligne !== '') {
                    $this->texte($x, $y, $ligne, $taille, $gras);
                    $y += $taille * $interligne;
                    $ligne = $mot;
                } else {
                    $ligne = $essai;
                }
            }
            if ($ligne !== '') {
                $this->texte($x, $y, $ligne, $taille, $gras);
            }
            $y += $taille * $interligne;
        }
        return $y;
    }

    public function trait(float $x1, float $y1, float $x2, float $y2, float $epaisseur = 0.6, array $rgb = [0.8, 0.82, 0.86]): static
    {
        $this->courant .= sprintf("%s RG %.2F w %.2F %.2F m %.2F %.2F l S\n", $this->couleur($rgb), $epaisseur, $x1, self::H - $y1, $x2, self::H - $y2);
        return $this;
    }

    public function rect(float $x, float $y, float $l, float $h, array $rgb = [0.95, 0.96, 0.97]): static
    {
        $this->courant .= sprintf("%s rg %.2F %.2F %.2F %.2F re f\n", $this->couleur($rgb), $x, self::H - $y - $h, $l, $h);
        return $this;
    }

    public function largeur(string $t, float $taille, bool $gras = false): float
    {
        // Approximation des chasses Helvetica (moyenne par classe de caractères).
        $w = 0;
        foreach (mb_str_split($t) as $c) {
            $w += match (true) {
                str_contains('il.,;:\'!|', $c) => 0.25,
                str_contains('fjrt()[] -', $c) => 0.32,
                str_contains('mwMW', $c) => 0.85,
                ctype_upper($c) || str_contains('ÉÈÀÇ', $c) => 0.68,
                ctype_digit($c) => 0.556,
                default => 0.53,
            };
        }
        return $w * $taille * ($gras ? 1.05 : 1);
    }

    public function sortie(): string
    {
        $pages = $this->pages;
        if ($this->courant !== '') {
            $pages[] = $this->courant;
        }
        $objs = [];
        $objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
        $objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
        $objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
        $kids = [];
        $n = 5;
        foreach ($pages as $contenu) {
            $objs[$n] = "<< /Length ".strlen($contenu)." >>\nstream\n$contenu\nendstream";
            $objs[$n + 1] = sprintf('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 %.2F %.2F] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents %d 0 R >>', self::L, self::H, $n);
            $kids[] = ($n + 1).' 0 R';
            $n += 2;
        }
        $objs[2] = '<< /Type /Pages /Kids ['.implode(' ', $kids).'] /Count '.count($kids).' >>';
        ksort($objs);
        $out = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
        $offsets = [];
        foreach ($objs as $i => $o) {
            $offsets[$i] = strlen($out);
            $out .= "$i 0 obj\n$o\nendobj\n";
        }
        $xref = strlen($out);
        $out .= "xref\n0 ".(count($objs) + 1)."\n0000000000 65535 f \n";
        foreach ($offsets as $off) {
            $out .= sprintf("%010d 00000 n \n", $off);
        }
        return $out."trailer\n<< /Size ".(count($objs) + 1)." /Root 1 0 R >>\nstartxref\n$xref\n%%EOF";
    }

    private function echapper(string $t): string
    {
        $t = strtr($t, ["\u{202F}" => ' ', "\u{00A0}" => ' ', '’' => "'", '–' => '-', '—' => '-', '…' => '...']);
        $t = @iconv('UTF-8', 'Windows-1252//TRANSLIT', $t) ?: $t;
        return strtr($t, ['\\' => '\\\\', '(' => '\\(', ')' => '\\)']);
    }

    private function couleur(array $rgb): string
    {
        return sprintf('%.3F %.3F %.3F', ...$rgb);
    }
}
