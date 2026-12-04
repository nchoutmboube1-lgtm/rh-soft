<?php

namespace App\Http\Controllers\Api;

use App\Acces\Droits;
use App\Acces\Modules;
use App\Acces\Perimetre;
use App\Http\Controllers\Controller;
use App\Models\Contrat;
use App\Models\Employe;
use App\Models\UniteOrg;
use Illuminate\Http\Request;

/** Indicateurs du tableau de bord, limités au périmètre de l'utilisateur. */
class TableauDeBordController extends Controller
{
    public function __invoke(Request $r)
    {
        $moi = $r->user();
        $ids = Perimetre::employeIds($moi, Modules::EMPLOYES);
        $employes = fn () => $ids === null ? Employe::query() : Employe::query()->whereIn('employes.id', $ids);

        $actifs = $employes()->where('statut', 'actif');
        $effectif = (clone $actifs)->count();
        $entrees = (clone $actifs)->where('date_embauche', '>=', now()->subDays(30)->toDateString())->count();

        // Unités ramenées au niveau « direction » (premier niveau sous la racine)
        $unites = UniteOrg::active()->get()->keyBy('id');
        $niveauDirection = function (?string $id) use ($unites) {
            $courant = $id; $garde = 0;
            while ($courant && isset($unites[$courant]) && $garde++ < 20) {
                $u = $unites[$courant];
                $parent = $u->parent_id && isset($unites[$u->parent_id]) ? $unites[$u->parent_id] : null;
                if (! $parent || ! $parent->parent_id) {
                    return $u;
                }
                $courant = $parent->id;
            }
            return null;
        };
        $parDirection = [];
        foreach ((clone $actifs)->get(['id', 'unite_org_id']) as $e) {
            $d = $niveauDirection($e->unite_org_id);
            $cle = $d?->id ?? 'sans';
            $parDirection[$cle] ??= ['id' => $d?->id, 'libelle' => $d?->libelle ?? ['fr' => 'Non affecté', 'en' => 'Unassigned', 'es' => 'Sin asignar'], 'effectif' => 0];
            $parDirection[$cle]['effectif']++;
        }
        usort($parDirection, fn ($a, $b) => $b['effectif'] <=> $a['effectif']);

        $contratsActifs = Contrat::where('statut', 'actif')->whereIn('employe_id', (clone $actifs)->pluck('id'))->with('employe:id,matricule,nom,prenoms')->get();
        $parType = $contratsActifs->groupBy('type')->map->count();

        $peutSalaire = Droits::peut($moi, Modules::REMUNERATION, 'lecture');
        $masse = $peutSalaire ? round($contratsActifs->sum(fn ($c) => (float) $c->salaire_base)) : null;

        $auj = now()->toDateString();
        $dans30 = now()->addDays(30)->toDateString();
        $dans60 = now()->addDays(60)->toDateString();
        $avenir = [];
        foreach ($contratsActifs as $c) {
            $nom = trim($c->employe->prenoms.' '.$c->employe->nom);
            if ($c->fin_essai && $c->fin_essai->toDateString() >= $auj && $c->fin_essai->toDateString() <= $dans60) {
                $avenir[] = ['type' => 'fin_essai', 'date' => $c->fin_essai->toDateString(), 'employe' => $nom, 'employe_id' => $c->employe_id];
            }
            if ($c->date_fin && in_array($c->type, ['CDD', 'essai', 'stage']) && $c->date_fin->toDateString() >= $auj && $c->date_fin->toDateString() <= $dans60) {
                $avenir[] = ['type' => $c->type === 'CDD' ? 'fin_cdd' : 'fin_contrat', 'date' => $c->date_fin->toDateString(), 'employe' => $nom, 'employe_id' => $c->employe_id];
            }
        }
        usort($avenir, fn ($a, $b) => $a['date'] <=> $b['date']);
        $echeances30 = count(array_filter($avenir, fn ($a) => $a['date'] <= $dans30));

        return [
            'effectif_actif' => $effectif,
            'entrees_30j' => $entrees,
            'masse_salariale' => $masse,
            'contrats_echeance_30j' => $echeances30,
            'par_direction' => array_values($parDirection),
            'par_type_contrat' => $parType,
            'a_venir' => array_slice($avenir, 0, 6),
            'perimetre' => Droits::pour($moi, Modules::EMPLOYES)['perimetre'],
        ];
    }
}
