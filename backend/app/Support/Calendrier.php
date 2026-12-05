<?php

namespace App\Support;

use App\Models\Entreprise;
use App\Models\Referentiel;
use Carbon\CarbonImmutable;

/** Jours fériés (pack pays + jours ajoutés par l'entreprise) et décompte des jours de congé. */
class Calendrier
{
    public static function regles(?string $pays = null): array
    {
        $pays ??= Entreprise::find(EntrepriseContext::id())?->pays_code ?? 'CM';
        return config("temps.pays.$pays") ?? config('temps.pays.CM');
    }

    /** @return array<string, string> date => code ou libellé */
    public static function feries(int $annee, ?string $pays = null): array
    {
        $r = self::regles($pays);
        $f = [];
        foreach ($r['feries_fixes'] ?? [] as $md => $code) {
            $f["$annee-$md"] = $code;
        }
        foreach ($r['feries_mobiles'][$annee] ?? [] as $d => $code) {
            $f[$d] = $code;
        }
        // Jours ajoutés par l'entreprise (référentiel « ferie », date_debut = jour).
        if (EntrepriseContext::id()) {
            foreach (Referentiel::where('type', 'ferie')->whereYear('date_debut', $annee)->get() as $x) {
                $f[$x->date_debut->toDateString()] = $x->libelle['fr'] ?? $x->code;
            }
        }
        ksort($f);
        return $f;
    }

    /**
     * Jours décomptés entre deux dates incluses. Ouvrables : lundi à samedi ; ouvrés : lundi à vendredi.
     * Les jours fériés ne sont pas décomptés.
     * @return array{jours: float, feries: array<string,string>}
     */
    public static function decompte(string $debut, string $fin, ?string $decompte = null): array
    {
        $decompte ??= self::regles()['decompte'] ?? 'ouvrables';
        $d = CarbonImmutable::parse($debut);
        $f = CarbonImmutable::parse($fin);
        $feries = [];
        for ($a = $d->year; $a <= $f->year; $a++) {
            $feries += self::feries($a);
        }
        $jours = 0;
        $touches = [];
        for ($j = $d; $j->lte($f); $j = $j->addDay()) {
            $iso = $j->toDateString();
            if ($j->isSunday() || ($decompte === 'ouvres' && $j->isSaturday())) {
                continue;
            }
            if (isset($feries[$iso])) {
                $touches[$iso] = $feries[$iso];
                continue;
            }
            $jours++;
        }
        return ['jours' => (float) $jours, 'feries' => $touches];
    }

    public static function lundi(?string $date = null): CarbonImmutable
    {
        return CarbonImmutable::parse($date ?? 'today')->startOfWeek(CarbonImmutable::MONDAY);
    }
}
