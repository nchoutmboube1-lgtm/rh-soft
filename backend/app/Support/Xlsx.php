<?php

namespace App\Support;

use RuntimeException;
use ZipArchive;

/**
 * Lecture et écriture minimales de classeurs Excel (.xlsx) et de fichiers CSV, sans dépendance :
 * l'hébergement mutualisé ne permet pas d'installer de paquet Composer facilement.
 * Lecture : première feuille, valeurs brutes (les dates Excel restent des nombres de série).
 */
class Xlsx
{
    /** @return array<int, array<int, string>> lignes de cellules (texte), sans les lignes vides */
    public static function lire(string $chemin, ?string $nomOrigine = null): array
    {
        $ext = strtolower(pathinfo($nomOrigine ?? $chemin, PATHINFO_EXTENSION));
        $lignes = $ext === 'csv' || $ext === 'txt' ? self::lireCsv($chemin) : self::lireXlsx($chemin);
        return array_values(array_filter($lignes, fn ($l) => implode('', array_map('trim', $l)) !== ''));
    }

    private static function lireCsv(string $chemin): array
    {
        $contenu = file_get_contents($chemin);
        $contenu = preg_replace('/^\xEF\xBB\xBF/', '', $contenu);
        if (! mb_check_encoding($contenu, 'UTF-8')) {
            $contenu = mb_convert_encoding($contenu, 'UTF-8', 'Windows-1252');
        }
        $premiere = strtok($contenu, "\n") ?: '';
        $sep = substr_count($premiere, ';') > substr_count($premiere, ',') ? ';' : ',';
        $f = fopen('php://memory', 'r+');
        fwrite($f, $contenu);
        rewind($f);
        $lignes = [];
        while (($l = fgetcsv($f, 0, $sep, '"', '')) !== false) {
            $lignes[] = array_map(fn ($v) => trim((string) $v), $l);
        }
        fclose($f);
        return $lignes;
    }

    private static function lireXlsx(string $chemin): array
    {
        $zip = new ZipArchive();
        if ($zip->open($chemin) !== true) {
            throw new RuntimeException('fichier_illisible');
        }
        $partages = [];
        if (($xml = $zip->getFromName('xl/sharedStrings.xml')) !== false) {
            $sx = simplexml_load_string($xml, 'SimpleXMLElement', LIBXML_NONET);
            foreach ($sx->si as $si) {
                $partages[] = self::texte($si);
            }
        }
        $feuille = self::premiereFeuille($zip);
        $xml = $zip->getFromName($feuille);
        $zip->close();
        if ($xml === false) {
            throw new RuntimeException('fichier_illisible');
        }
        $sx = simplexml_load_string($xml, 'SimpleXMLElement', LIBXML_NONET);
        $lignes = [];
        foreach ($sx->sheetData->row as $row) {
            $l = [];
            foreach ($row->c as $c) {
                $col = self::indexColonne((string) $c['r']);
                $t = (string) $c['t'];
                $v = match ($t) {
                    's' => $partages[(int) $c->v] ?? '',
                    'inlineStr' => self::texte($c->is),
                    'b' => ((string) $c->v) === '1' ? 'VRAI' : 'FAUX',
                    default => (string) $c->v,
                };
                $l[$col] = trim($v);
            }
            if ($l === []) {
                continue;
            }
            $max = max(array_keys($l));
            $lignes[] = array_map(fn ($i) => $l[$i] ?? '', range(0, $max));
        }
        return $lignes;
    }

    private static function premiereFeuille(ZipArchive $zip): string
    {
        $wb = $zip->getFromName('xl/workbook.xml');
        $rels = $zip->getFromName('xl/_rels/workbook.xml.rels');
        if ($wb && $rels) {
            $w = simplexml_load_string($wb, 'SimpleXMLElement', LIBXML_NONET);
            $r = simplexml_load_string($rels, 'SimpleXMLElement', LIBXML_NONET);
            $sheet = $w->sheets->sheet[0] ?? null;
            if ($sheet) {
                $rid = (string) $sheet->attributes('http://schemas.openxmlformats.org/officeDocument/2006/relationships')['id'];
                foreach ($r->Relationship as $rel) {
                    if ((string) $rel['Id'] === $rid) {
                        $cible = ltrim((string) $rel['Target'], '/');
                        return str_starts_with($cible, 'xl/') ? $cible : 'xl/'.$cible;
                    }
                }
            }
        }
        return 'xl/worksheets/sheet1.xml';
    }

    private static function texte(\SimpleXMLElement $n): string
    {
        if (isset($n->t)) {
            return (string) $n->t;
        }
        $s = '';
        foreach ($n->r as $r) {
            $s .= (string) $r->t;
        }
        return $s;
    }

    private static function indexColonne(string $ref): int
    {
        preg_match('/^[A-Z]+/', $ref, $m);
        $n = 0;
        foreach (str_split($m[0] ?? 'A') as $ch) {
            $n = $n * 26 + (ord($ch) - 64);
        }
        return $n - 1;
    }

    private static function lettre(int $i): string
    {
        $s = '';
        for ($i++; $i > 0; $i = intdiv($i - 1, 26)) {
            $s = chr(65 + ($i - 1) % 26).$s;
        }
        return $s;
    }

    /**
     * Écrit un classeur d'une ou plusieurs feuilles. Chaque feuille : ['nom' => …, 'lignes' => [[…], …]].
     * La première ligne de chaque feuille est mise en gras et figée.
     */
    public static function ecrire(array $feuilles): string
    {
        $tmp = tempnam(sys_get_temp_dir(), 'xlsx');
        $zip = new ZipArchive();
        $zip->open($tmp, ZipArchive::OVERWRITE);
        $e = fn ($s) => htmlspecialchars((string) $s, ENT_XML1 | ENT_QUOTES, 'UTF-8');
        $types = $sheetsXml = $relsXml = '';
        foreach (array_values($feuilles) as $i => $f) {
            $n = $i + 1;
            $types .= '<Override PartName="/xl/worksheets/sheet'.$n.'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>';
            $sheetsXml .= '<sheet name="'.$e(mb_substr($f['nom'], 0, 31)).'" sheetId="'.$n.'" r:id="rId'.$n.'"/>';
            $relsXml .= '<Relationship Id="rId'.$n.'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet'.$n.'.xml"/>';
            $rows = '';
            $largeurs = [];
            foreach ($f['lignes'] as $ri => $ligne) {
                $cells = '';
                foreach (array_values($ligne) as $ci => $v) {
                    $largeurs[$ci] = max($largeurs[$ci] ?? 8, min(60, mb_strlen((string) $v) + 2));
                    $ref = self::lettre($ci).($ri + 1);
                    $style = $ri === 0 ? ' s="1"' : '';
                    if (is_int($v) || is_float($v)) {
                        $cells .= '<c r="'.$ref.'"'.$style.'><v>'.$v.'</v></c>';
                    } elseif ($v !== null && $v !== '') {
                        $cells .= '<c r="'.$ref.'" t="inlineStr"'.$style.'><is><t xml:space="preserve">'.$e($v).'</t></is></c>';
                    }
                }
                $rows .= '<row r="'.($ri + 1).'">'.$cells.'</row>';
            }
            $cols = '';
            foreach ($largeurs as $ci => $w) {
                $cols .= '<col min="'.($ci + 1).'" max="'.($ci + 1).'" width="'.$w.'" customWidth="1"/>';
            }
            $zip->addFromString("xl/worksheets/sheet{$n}.xml",
                '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
                .'<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
                .($cols ? '<cols>'.$cols.'</cols>' : '').'<sheetData>'.$rows.'</sheetData></worksheet>');
        }
        $zip->addFromString('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'.$types.'</Types>');
        $zip->addFromString('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
        $zip->addFromString('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'.$sheetsXml.'</sheets></workbook>');
        $zip->addFromString('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'.$relsXml.'<Relationship Id="rIdS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
        $zip->addFromString('xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>');
        $zip->close();
        $data = file_get_contents($tmp);
        @unlink($tmp);
        return $data;
    }

    /** Convertit une date saisie (JJ/MM/AAAA, AAAA-MM-JJ ou nombre de série Excel) en AAAA-MM-JJ, sinon null. */
    public static function date(?string $v): ?string
    {
        $v = trim((string) $v);
        if ($v === '') {
            return null;
        }
        if (is_numeric($v) && (float) $v > 1000 && (float) $v < 100000) {
            return gmdate('Y-m-d', (int) round(((float) $v - 25569) * 86400));
        }
        if (preg_match('#^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$#', $v, $m) && checkdate((int) $m[2], (int) $m[1], (int) $m[3])) {
            return sprintf('%04d-%02d-%02d', $m[3], $m[2], $m[1]);
        }
        if (preg_match('#^(\d{4})-(\d{2})-(\d{2})#', $v, $m) && checkdate((int) $m[2], (int) $m[3], (int) $m[1])) {
            return "$m[1]-$m[2]-$m[3]";
        }
        return 'invalide';
    }
}
