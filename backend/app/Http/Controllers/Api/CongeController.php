<?php

namespace App\Http\Controllers\Api;

use App\Acces\Droits;
use App\Acces\Modules;
use App\Acces\Perimetre;
use App\Http\Controllers\Controller;
use App\Models\Conge;
use App\Models\Demande;
use App\Models\Employe;
use App\Services\Soldes;
use App\Services\Workflow;
use App\Support\Calendrier;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Congés et absences : demande avec décompte automatique, solde, circuit de validation. */
class CongeController extends Controller
{
    public function types()
    {
        return collect(config('temps.types_conge'))->map(fn ($v, $k) => ['code' => $k] + $v)->values();
    }

    public function solde(Request $r)
    {
        $e = $this->employeVisible($r, $r->input('employe_id') ?: $r->user()->employe_id);
        return Soldes::pour($e, $r->integer('annee') ?: null);
    }

    public function feries(Request $r)
    {
        $a = $r->integer('annee') ?: (int) now()->year;
        return collect(Calendrier::feries($a))->map(fn ($code, $d) => ['date' => $d, 'code' => $code])->values();
    }

    /** Décompte, solde après et circuit prévu, sans rien enregistrer. */
    public function simuler(Request $r)
    {
        $d = $this->valider($r);
        $e = $this->employeVisible($r, $d['employe_id']);
        $dec = Calendrier::decompte($d['date_debut'], $d['date_fin']);
        $solde = Soldes::pour($e, (int) substr($d['date_debut'], 0, 4));
        $avecSolde = config("temps.types_conge.{$d['type']}.solde", false);
        return [
            'jours' => $dec['jours'], 'feries' => $dec['feries'], 'decompte' => $solde['decompte'],
            'solde_actuel' => $solde['disponible'], 'solde_apres' => $avecSolde ? round($solde['disponible'] - $dec['jours'], 1) : null,
            'chevauchement' => $this->chevauche($e->id, $d['date_debut'], $d['date_fin']),
            'circuit' => collect(Workflow::resoudre('conge', $e, ['jours' => $dec['jours']]))->map(fn ($x) => array_diff_key($x, ['valideurs' => 1])),
        ];
    }

    public function index(Request $r)
    {
        $ids = Perimetre::employeIds($r->user(), Modules::CONGES);
        $q = Conge::query()->with('employe:id,matricule,nom,prenoms')
            ->when($ids !== null, fn ($q) => $q->whereIn('employe_id', $ids))
            ->when($r->filled('employe_id'), fn ($q) => $q->where('employe_id', $r->input('employe_id')))
            ->when($r->filled('statut'), fn ($q) => $q->where('statut', $r->input('statut')))
            ->when($r->filled('du'), fn ($q) => $q->where('date_fin', '>=', $r->input('du')))
            ->when($r->filled('au'), fn ($q) => $q->where('date_debut', '<=', $r->input('au')))
            ->orderByDesc('date_debut');
        return $q->limit(300)->get();
    }

    public function creer(Request $r)
    {
        $d = $this->valider($r);
        $e = $this->employeVisible($r, $d['employe_id']);
        abort_if($e->statut === 'sorti', 422, 'employe_sorti');
        $u = $r->user();
        abort_unless($u->employe_id === $e->id || Droits::peut($u, Modules::CONGES, 'ecriture'), 403, 'droit_insuffisant');
        $dec = Calendrier::decompte($d['date_debut'], $d['date_fin']);
        abort_if($dec['jours'] <= 0, 422, 'aucun_jour_decompte');
        abort_if($this->chevauche($e->id, $d['date_debut'], $d['date_fin']), 422, 'conge_chevauchement');
        $type = config("temps.types_conge.{$d['type']}");
        if (! empty($type['max_jours'])) {
            abort_if($dec['jours'] > $type['max_jours'], 422, 'conge_trop_long');
        }
        if (! empty($type['solde'])) {
            $s = Soldes::pour($e, (int) substr($d['date_debut'], 0, 4));
            // Une avance sur droits n'est possible que si un gestionnaire (niveau validation) saisit la demande.
            abort_if($dec['jours'] > $s['disponible'] && ! Droits::peut($u, Modules::CONGES, 'validation'), 422, 'solde_insuffisant');
        }
        $c = Conge::create([
            'employe_id' => $e->id, 'type' => $d['type'], 'date_debut' => $d['date_debut'], 'date_fin' => $d['date_fin'],
            'nb_jours' => $dec['jours'], 'commentaire' => $d['commentaire'] ?? null, 'statut' => 'en_attente',
        ]);
        // Résumé structuré (type|début|fin|jours) : l'interface le met en forme dans la langue de chacun.
        $resume = implode('|', [$d['type'], $d['date_debut'], $d['date_fin'], (float) $dec['jours']]);
        $dem = Workflow::creer('conge', $e, $c->id, $resume, ['jours' => $dec['jours']]);
        $c->update(['demande_id' => $dem->id]);
        return response()->json($c->fresh()->toArray() + ['demande' => $dem], 201);
    }

    /** Annulation : le demandeur tant que la demande attend ; un gestionnaire pour un congé validé à venir. */
    public function annuler(Request $r, string $id)
    {
        $c = Conge::findOrFail($id);
        $this->employeVisible($r, $c->employe_id);
        $u = $r->user();
        $gestion = Droits::peut($u, Modules::CONGES, 'validation');
        if ($c->statut === 'en_attente' && ($u->employe_id === $c->employe_id || $gestion)) {
            Workflow::annuler(Demande::findOrFail($c->demande_id));
        } elseif ($c->statut === 'valide' && $gestion && $c->date_debut->isFuture()) {
            $c->update(['statut' => 'annule']);
        } else {
            abort(422, 'annulation_impossible');
        }
        return $c->fresh();
    }

    // ---------------------------------------------------------------------

    private function chevauche(string $employeId, string $du, string $au): bool
    {
        return Conge::where('employe_id', $employeId)->whereIn('statut', ['en_attente', 'valide'])
            ->where('date_debut', '<=', $au)->where('date_fin', '>=', $du)->exists();
    }

    private function valider(Request $r): array
    {
        $d = $r->validate([
            'employe_id' => 'nullable|uuid',
            'type' => ['required', Rule::in(array_keys(config('temps.types_conge')))],
            'date_debut' => 'required|date',
            'date_fin' => 'required|date|after_or_equal:date_debut',
            'commentaire' => 'nullable|string|max:500',
        ]);
        $d['employe_id'] = $d['employe_id'] ?? $r->user()->employe_id;
        abort_unless($d['employe_id'], 422, 'aucun_employe_lie');
        return $d;
    }

    private function employeVisible(Request $r, ?string $employeId): Employe
    {
        abort_unless($employeId, 422, 'aucun_employe_lie');
        $ids = Perimetre::employeIds($r->user(), Modules::CONGES);
        abort_if($ids !== null && ! in_array($employeId, $ids, true), 404);
        return Employe::findOrFail($employeId);
    }
}
