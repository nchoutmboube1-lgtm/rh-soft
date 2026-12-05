<?php

namespace App\Services;

use App\Models\CompteurConge;
use App\Models\Conge;
use App\Models\Employe;
use App\Support\Calendrier;
use Carbon\CarbonImmutable;

/**
 * Solde de congé annuel d'un employé pour une année civile :
 * acquis à date (jours par mois de service × mois écoulés, plus ancienneté) + report + ajustement − pris − en attente.
 * Un mois commencé de 15 jours ou plus compte pour un mois entier.
 */
class Soldes
{
    public static function pour(Employe $e, ?int $annee = null, ?string $aLaDate = null): array
    {
        $r = Calendrier::regles();
        $annee ??= (int) now()->year;
        $ref = CarbonImmutable::parse($aLaDate ?? 'today');
        $debut = CarbonImmutable::create($annee, 1, 1);
        $fin = $ref->year > $annee ? CarbonImmutable::create($annee, 12, 31) : $ref;
        $embauche = $e->date_embauche ? CarbonImmutable::parse($e->date_embauche) : $debut;
        $depart = $embauche->gt($debut) ? $embauche : $debut;
        if ($e->date_sortie && CarbonImmutable::parse($e->date_sortie)->lt($fin)) {
            $fin = CarbonImmutable::parse($e->date_sortie);
        }
        $mois = 0;
        if ($fin->gte($depart)) {
            $jours = $depart->diffInDays($fin) + 1;
            $mois = min(12, intdiv((int) $jours, 30) + ((int) $jours % 30 >= 15 ? 1 : 0));
        }
        $acquis = $mois * ($r['jours_par_mois'] ?? 1.5);
        $ans = (int) $embauche->diffInYears($fin);
        $bonus = ($r['anciennete']['tous_les_ans'] ?? 0) > 0 ? intdiv($ans, $r['anciennete']['tous_les_ans']) * ($r['anciennete']['jours'] ?? 0) : 0;
        $c = CompteurConge::where('employe_id', $e->id)->where('annee', $annee)->first();
        $annuels = Conge::where('employe_id', $e->id)->where('type', 'annuel')->whereYear('date_debut', $annee);
        $pris = (float) (clone $annuels)->where('statut', 'valide')->sum('nb_jours');
        $attente = (float) (clone $annuels)->where('statut', 'en_attente')->sum('nb_jours');
        $acquisTotal = round($acquis + $bonus + ($c->report ?? 0) + ($c->ajustement ?? 0), 1);
        return [
            'annee' => $annee, 'mois_service' => $mois, 'acquis' => $acquisTotal, 'dont_anciennete' => (float) $bonus,
            'report' => (float) ($c->report ?? 0), 'ajustement' => (float) ($c->ajustement ?? 0),
            'pris' => $pris, 'en_attente' => $attente, 'solde' => round($acquisTotal - $pris, 1),
            'disponible' => round($acquisTotal - $pris - $attente, 1), 'decompte' => $r['decompte'] ?? 'ouvrables',
        ];
    }
}
