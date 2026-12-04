<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Emploi;
use App\Models\Etablissement;
use App\Models\Referentiel;
use App\Models\UniteOrg;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Organigramme et données de référence de l'entreprise courante. */
class OrganisationController extends Controller
{
    public const TYPES_REFERENTIEL = ['ferie', 'motif_absence', 'banque', 'type_conge', 'activite', 'categorie'];
    public const TYPES_UNITE = ['direction', 'departement', 'service', 'equipe'];

    // ---- Unités (organigramme) ------------------------------------------------

    public function unites(Request $r)
    {
        $q = UniteOrg::orderBy('code');
        if (! $r->boolean('historique')) {
            $q->active($r->input('date'));
        }
        return $q->get();
    }

    /** Arbre des unités ouvertes à la date demandée (aujourd'hui par défaut). */
    public function arbre(Request $r)
    {
        $unites = UniteOrg::active($r->input('date'))->orderBy('code')->get();
        $parEnfants = $unites->groupBy('parent_id');
        $direct = \App\Models\Employe::where('statut', 'actif')->whereNotNull('unite_org_id')->selectRaw('unite_org_id, count(*) as n')->groupBy('unite_org_id')->pluck('n', 'unite_org_id');
        $resp = \App\Models\Employe::whereIn('id', $unites->pluck('responsable_employe_id')->filter())->get(['id', 'nom', 'prenoms'])->keyBy('id');
        $construire = function ($parentId) use (&$construire, $parEnfants, $direct, $resp) {
            return ($parEnfants[$parentId] ?? collect())->map(function ($u) use (&$construire, $direct, $resp) {
                $enfants = $construire($u->id);
                $effectif = (int) ($direct[$u->id] ?? 0) + collect($enfants)->sum('effectif');
                $r = $resp[$u->responsable_employe_id] ?? null;
                return $u->toArray() + ['enfants' => $enfants, 'effectif' => $effectif,
                    'responsable' => $r ? ['id' => $r->id, 'nom' => trim(mb_substr($r->prenoms, 0, 1).'. '.$r->nom)] : null];
            })->values();
        };
        return $construire(null);
    }

    public function creerUnite(Request $r)
    {
        $d = $this->validerUnite($r);
        return response()->json(UniteOrg::create($d), 201);
    }

    public function modifierUnite(Request $r, string $id)
    {
        $u = UniteOrg::findOrFail($id);
        $d = $this->validerUnite($r, $u);
        $u->update($d);
        return $u;
    }

    /** Une unité n'est jamais effacée : on la ferme à une date d'effet. */
    public function fermerUnite(Request $r, string $id)
    {
        $u = UniteOrg::findOrFail($id);
        $d = $r->validate(['date_fin' => 'nullable|date']);
        $date = $d['date_fin'] ?? now()->toDateString();
        abort_if($date < $u->date_debut->toDateString(), 422, 'date_fin_avant_debut');
        abort_if(UniteOrg::where('parent_id', $u->id)->active($date)->exists(), 422, 'unite_avec_enfants_actifs');
        $u->update(['date_fin' => $date]);
        return $u;
    }

    private function validerUnite(Request $r, ?UniteOrg $existante = null): array
    {
        $d = $r->validate([
            'parent_id' => ['nullable', 'uuid', Rule::exists('unites_org', 'id')->where('entreprise_id', \App\Support\EntrepriseContext::id())->whereNull('deleted_at')],
            'type' => ['required', Rule::in(self::TYPES_UNITE)],
            'code' => ['required', 'string', 'max:30'],
            'libelle' => 'required|array',
            'libelle.fr' => 'required|string',
            'responsable_employe_id' => ['nullable', 'uuid', Rule::exists('employes', 'id')->where('entreprise_id', \App\Support\EntrepriseContext::id())->whereNull('deleted_at')],
            'date_debut' => 'required|date',
            'date_fin' => 'nullable|date|after_or_equal:date_debut',
        ]);

        abort_if(
            UniteOrg::where('code', $d['code'])->whereDate('date_debut', $d['date_debut'])
                ->when($existante, fn ($q) => $q->where('id', '!=', $existante->id))->withTrashed()->exists(),
            422, 'code_unite_deja_utilise'
        );

        if ($existante && ! empty($d['parent_id'])) {
            abort_if($this->estDescendantOuSoi($d['parent_id'], $existante->id), 422, 'boucle_dans_organigramme');
        }
        return $d;
    }

    private function estDescendantOuSoi(string $candidatId, string $uniteId): bool
    {
        $courant = $candidatId;
        $vus = [];
        while ($courant && ! isset($vus[$courant])) {
            if ($courant === $uniteId) {
                return true;
            }
            $vus[$courant] = true;
            $courant = UniteOrg::withTrashed()->where('id', $courant)->value('parent_id');
        }
        return false;
    }

    // ---- Établissements -------------------------------------------------------

    public function etablissements()
    {
        $n = \App\Models\Employe::where('statut', 'actif')->selectRaw('etablissement_id, count(*) n')->groupBy('etablissement_id')->pluck('n', 'etablissement_id');
        return Etablissement::orderBy('nom')->get()->map(fn ($e) => $e->toArray() + ['effectif' => (int) ($n[$e->id] ?? 0)]);
    }

    public function creerEtablissement(Request $r)
    {
        return response()->json(Etablissement::create($this->validerEtablissement($r)), 201);
    }

    public function modifierEtablissement(Request $r, string $id)
    {
        $e = Etablissement::findOrFail($id);
        $e->update($this->validerEtablissement($r));
        return $e;
    }

    public function supprimerEtablissement(string $id)
    {
        Etablissement::findOrFail($id)->delete();
        return response()->noContent();
    }

    private function validerEtablissement(Request $r): array
    {
        return $r->validate([
            'nom' => 'required|string|max:150',
            'ville' => 'nullable|string|max:100',
            'adresse' => 'nullable|string',
            'n_employeur_cnps' => 'nullable|string|max:50',
        ]);
    }

    // ---- Emplois --------------------------------------------------------------

    public function emplois()
    {
        $n = \App\Models\Employe::where('statut', 'actif')->selectRaw('emploi_id, count(*) n')->groupBy('emploi_id')->pluck('n', 'emploi_id');
        return Emploi::orderBy('code')->get()->map(fn ($e) => $e->toArray() + ['postes' => (int) ($n[$e->id] ?? 0)]);
    }

    public function creerEmploi(Request $r)
    {
        return response()->json(Emploi::create($this->validerEmploi($r)), 201);
    }

    public function modifierEmploi(Request $r, string $id)
    {
        $e = Emploi::findOrFail($id);
        $e->update($this->validerEmploi($r, $e));
        return $e;
    }

    public function supprimerEmploi(string $id)
    {
        Emploi::findOrFail($id)->delete();
        return response()->noContent();
    }

    private function validerEmploi(Request $r, ?Emploi $existant = null): array
    {
        $entreprise = \App\Support\EntrepriseContext::id();
        return $r->validate([
            'code' => ['required', 'string', 'max:30', Rule::unique('emplois', 'code')->where('entreprise_id', $entreprise)->whereNull('deleted_at')->ignore($existant?->id)],
            'intitule' => 'required|array',
            'intitule.fr' => 'required|string',
            'categorie' => 'nullable|string|max:10',
            'echelon' => 'nullable|string|max:10',
            'salaire_minimum' => 'nullable|numeric|min:0',
        ]);
    }

    // ---- Référentiels ---------------------------------------------------------

    public function referentiels(Request $r)
    {
        $q = Referentiel::orderBy('type')->orderBy('code');
        if ($r->filled('type')) {
            $q->where('type', $r->input('type'));
        }
        return $q->get();
    }

    public function creerReferentiel(Request $r)
    {
        return response()->json(Referentiel::create($this->validerReferentiel($r)), 201);
    }

    public function modifierReferentiel(Request $r, string $id)
    {
        $ref = Referentiel::findOrFail($id);
        $ref->update($this->validerReferentiel($r, $ref));
        return $ref;
    }

    public function supprimerReferentiel(string $id)
    {
        Referentiel::findOrFail($id)->delete();
        return response()->noContent();
    }

    private function validerReferentiel(Request $r, ?Referentiel $existant = null): array
    {
        $entreprise = \App\Support\EntrepriseContext::id();
        return $r->validate([
            'type' => ['required', Rule::in(self::TYPES_REFERENTIEL)],
            'code' => ['required', 'string', 'max:40', Rule::unique('referentiels', 'code')->where('entreprise_id', $entreprise)->where('type', $r->input('type'))->ignore($existant?->id)],
            'libelle' => 'required|array',
            'libelle.fr' => 'required|string',
            'valeur' => 'nullable|array',
            'date_debut' => 'nullable|date',
            'date_fin' => 'nullable|date|after_or_equal:date_debut',
            'actif' => 'boolean',
        ]);
    }
}
