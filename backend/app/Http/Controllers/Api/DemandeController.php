<?php

namespace App\Http\Controllers\Api;

use App\Acces\Droits;
use App\Acces\Modules;
use App\Acces\Perimetre;
use App\Http\Controllers\Controller;
use App\Models\Circuit;
use App\Models\Conge;
use App\Models\Demande;
use App\Models\DemandeAction;
use App\Models\Employe;
use App\Models\FeuilleTemps;
use App\Models\Utilisateur;
use App\Services\Soldes;
use App\Services\Workflow;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Demandes à valider, décisions, circuits de validation et historique. */
class DemandeController extends Controller
{
    /** Demandes sur lesquelles l'utilisateur peut décider maintenant. */
    public function aValider(Request $r)
    {
        $u = $r->user();
        $liste = Demande::where('statut', 'en_attente')->orderBy('created_at')->get()->filter(fn ($d) => Workflow::peutAgir($u, $d))->values();
        return $this->presenterListe($liste);
    }

    /** Mes demandes (en tant qu'employé). */
    public function miennes(Request $r)
    {
        $id = $r->user()->employe_id;
        if (! $id) {
            return [];
        }
        return $this->presenterListe(Demande::where('employe_id', $id)->orderByDesc('created_at')->limit(50)->get());
    }

    public function show(Request $r, string $id)
    {
        $d = Demande::findOrFail($id);
        $u = $r->user();
        abort_unless($u->employe_id === $d->employe_id || Workflow::peutAgir($u, $d) || Droits::peut($u, Workflow::MODULE[$d->type], 'lecture'), 404);
        return $this->presenterListe(collect([$d]))[0] + ['historique' => $this->actions(DemandeAction::where('demande_id', $d->id)->orderBy('created_at')->get())];
    }

    public function valider(Request $r, string $id)
    {
        $d = Workflow::decider(Demande::findOrFail($id), $r->user(), true, $r->input('commentaire'));
        return $this->presenterListe(collect([$d->fresh()]))[0];
    }

    public function refuser(Request $r, string $id)
    {
        $r->validate(['commentaire' => 'required|string|max:500']);
        $d = Workflow::decider(Demande::findOrFail($id), $r->user(), false, $r->input('commentaire'));
        return $this->presenterListe(collect([$d->fresh()]))[0];
    }

    public function circuits()
    {
        return collect(Workflow::TYPES)->map(fn ($t) => Workflow::circuit($t))->values();
    }

    public function modifierCircuit(Request $r, string $type)
    {
        abort_unless(in_array($type, Workflow::TYPES, true), 404);
        // Administrateur (paramètres) ou responsable qui valide le module sur toute l'entreprise (RH).
        $droit = Droits::pour($r->user(), Workflow::MODULE[$type]);
        abort_unless(Droits::peut($r->user(), Modules::PARAMETRES, 'ecriture') || ($droit['niveau'] === 'validation' && $droit['perimetre'] === 'entreprise'), 403, 'droit_insuffisant');
        $d = $r->validate([
            'etapes' => 'required|array|min:1|max:6',
            'etapes.*.type' => ['required', Rule::in(['manager', 'n2', 'role'])],
            'etapes.*.role' => 'nullable|required_if:etapes.*.type,role|string|exists:roles,code',
            'etapes.*.jours_min' => 'nullable|integer|min:1|max:60',
            'etapes.*.delai_heures' => 'nullable|integer|min:1|max:720',
            'actif' => 'nullable|boolean',
        ]);
        $c = Workflow::circuit($type);
        $c->update(['etapes' => array_map(fn ($e) => array_filter($e, fn ($v) => $v !== null && $v !== ''), $d['etapes'])] + (isset($d['actif']) ? ['actif' => $d['actif']] : []));
        return $c;
    }

    /** Circuit appliqué à un employé d'après l'organigramme. */
    public function apercu(Request $r, string $type)
    {
        abort_unless(in_array($type, Workflow::TYPES, true), 404);
        $e = Employe::findOrFail($r->input('employe_id'));
        $etapes = Workflow::resoudre($type, $e, ['jours' => (int) $r->input('jours', 99)]);
        $noms = Utilisateur::whereIn('id', collect($etapes)->pluck('valideurs')->flatten())->get(['id', 'email', 'employe_id']);
        return [
            'employe' => $e->only(['id', 'nom', 'prenoms']),
            'etapes' => collect($etapes)->map(fn ($x) => array_diff_key($x, ['valideurs' => 1]) + ['nb_valideurs' => count($x['valideurs'])]),
        ];
    }

    public function historique(Request $r)
    {
        $q = DemandeAction::query()->orderByDesc('created_at')->limit(min((int) $r->input('limite', 50), 200));
        $u = $r->user();
        $ids = Perimetre::employeIds($u, Modules::CONGES);
        $q->whereIn('demande_id', Demande::query()
            ->when($r->filled('type'), fn ($w) => $w->where('type', $r->input('type')))
            ->when($ids !== null, fn ($w) => $w->whereIn('employe_id', $ids))
            ->select('id'));
        return $this->actions($q->get());
    }

    // ---------------------------------------------------------------------

    private function actions($actions): array
    {
        $dem = Demande::whereIn('id', $actions->pluck('demande_id')->unique())->get()->keyBy('id');
        $emps = Employe::withTrashed()->whereIn('id', $dem->pluck('employe_id')->unique())->get(['id', 'nom', 'prenoms'])->keyBy('id');
        $users = Utilisateur::withoutGlobalScopes()->whereIn('id', $actions->pluck('utilisateur_id')->filter()->unique())->get(['id', 'email', 'employe_id']);
        $empsU = Employe::withTrashed()->whereIn('id', $users->pluck('employe_id')->filter())->get(['id', 'nom', 'prenoms'])->keyBy('id');
        $nomU = $users->mapWithKeys(fn ($u) => [$u->id => ($e = $empsU[$u->employe_id] ?? null) ? trim($e->prenoms.' '.$e->nom) : $u->email]);
        return $actions->map(function ($a) use ($dem, $emps, $nomU) {
            $d = $dem[$a->demande_id] ?? null;
            $e = $d ? ($emps[$d->employe_id] ?? null) : null;
            return [
                'id' => $a->id, 'date' => $a->created_at?->toIso8601String(), 'action' => $a->action, 'etape' => $a->etape,
                'type' => $d?->type, 'resume' => $d?->resume, 'demande_id' => $a->demande_id, 'commentaire' => $a->commentaire,
                'employe' => $e ? trim($e->prenoms.' '.$e->nom) : null, 'par' => $a->utilisateur_id ? ($nomU[$a->utilisateur_id] ?? null) : null,
            ];
        })->values()->all();
    }

    private function presenterListe($liste): array
    {
        $emps = Employe::withTrashed()->whereIn('id', $liste->pluck('employe_id')->unique())->get(['id', 'matricule', 'nom', 'prenoms'])->keyBy('id');
        $conges = Conge::whereIn('id', $liste->where('type', 'conge')->pluck('objet_id')->filter())->get()->keyBy('id');
        $feuilles = FeuilleTemps::whereIn('id', $liste->whereIn('type', ['feuille_temps', 'heures_sup'])->pluck('objet_id')->filter())->get()->keyBy('id');
        return $liste->map(function ($d) use ($emps, $conges, $feuilles) {
            $objet = $d->type === 'conge' ? ($conges[$d->objet_id] ?? null) : ($feuilles[$d->objet_id] ?? null);
            $extra = [];
            if ($d->type === 'conge' && $objet && $objet->type === 'annuel' && ($e = Employe::find($d->employe_id))) {
                $s = Soldes::pour($e, $objet->date_debut->year);
                $extra['solde_apres'] = $d->statut === 'en_attente' ? round($s['solde'] - $objet->nb_jours, 1) : $s['solde'];
            }
            return [
                'id' => $d->id, 'type' => $d->type, 'statut' => $d->statut, 'etape' => $d->etape, 'nb_etapes' => count($d->circuit),
                'circuit' => collect($d->circuit)->map(fn ($x) => array_diff_key($x, ['valideurs' => 1])),
                'resume' => $d->resume, 'created_at' => $d->created_at?->toIso8601String(), 'etape_depuis' => $d->etape_depuis?->toIso8601String(),
                'employe' => ($emps[$d->employe_id] ?? null)?->only(['id', 'matricule', 'nom', 'prenoms']),
                'objet' => $objet ? ($d->type === 'conge'
                    ? $objet->only(['id', 'type', 'date_debut', 'date_fin', 'nb_jours', 'commentaire'])
                    : $objet->only(['id', 'semaine', 'total', 'heures_sup'])) : null,
            ] + $extra;
        })->values()->all();
    }
}
