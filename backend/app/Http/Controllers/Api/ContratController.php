<?php

namespace App\Http\Controllers\Api;

use App\Acces\Droits;
use App\Acces\Modules;
use App\Acces\Perimetre;
use App\Http\Controllers\Controller;
use App\Models\Avenant;
use App\Models\Contrat;
use App\Models\Employe;
use App\Support\EntrepriseContext;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/** Contrats et avenants, limités aux employés du périmètre de l'utilisateur. */
class ContratController extends Controller
{
    /** Champs modifiables par avenant. */
    public const MODIFIABLES = ['salaire_base', 'temps_travail_hebdo', 'emploi_id', 'categorie', 'echelon', 'date_fin'];

    /** Liste des contrats (filtres : statut, type, recherche sur l'employé). */
    public function index(Request $r)
    {
        $q = $this->visibles($r)->with('employe:id,matricule,nom,prenoms,emploi_id,unite_org_id')
            ->join('employes', 'employes.id', '=', 'contrats.employe_id')->select('contrats.*')
            ->orderBy('employes.nom')->orderByDesc('contrats.date_debut');
        $q->where('contrats.statut', $r->input('statut', 'actif') ?: 'actif');
        if ($r->filled('type')) {
            $q->where('contrats.type', $r->input('type'));
        }
        if ($r->filled('q')) {
            $t = '%'.str_replace(['%', '_'], ['\\%', '\\_'], $r->input('q')).'%';
            $q->where(fn ($w) => $w->where('employes.nom', 'like', $t)->orWhere('employes.prenoms', 'like', $t)->orWhere('employes.matricule', 'like', $t));
        }
        $page = $q->paginate(min((int) $r->input('par_page', 50), 200));
        $emplois = \App\Models\Emploi::whereIn('id', $page->getCollection()->pluck('emploi_id')->merge($page->getCollection()->pluck('employe.emploi_id'))->filter()->unique())->get(['id', 'code', 'intitule'])->keyBy('id');
        $page->getCollection()->transform(function ($c) use ($r, $emplois) {
            $d = $this->presenter($r, $c);
            $em = $emplois[$c->emploi_id ?? $c->employe?->emploi_id] ?? null;
            $d['employe'] = $c->employe?->only(['id', 'matricule', 'nom', 'prenoms']);
            $d['emploi'] = $em ? ['code' => $em->code, 'intitule' => $em->intitule] : null;
            return $d;
        });
        return $page;
    }

    public function parEmploye(Request $r, string $employeId)
    {
        $this->employeVisible($r, $employeId);
        return $this->visibles($r)->where('employe_id', $employeId)->orderByDesc('date_debut')->get()->map(fn ($c) => $this->presenter($r, $c));
    }

    public function show(Request $r, string $id)
    {
        $c = $this->visibles($r)->with(['avenants' => fn ($q) => $q->orderByDesc('date_effet')->orderByDesc('created_at'), 'employe'])->findOrFail($id);
        $e = $c->employe;
        $em = \App\Models\Emploi::find($c->emploi_id ?? $e?->emploi_id);
        $et = $e?->etablissement_id ? \App\Models\Etablissement::find($e->etablissement_id) : null;
        $precedents = Contrat::where('employe_id', $c->employe_id)->where('id', '!=', $c->id)->where('date_debut', '<', $c->date_debut)->orderBy('date_debut')->get(['id', 'type', 'date_debut', 'date_fin', 'statut']);
        return $this->presenter($r, $c) + [
            'avenants' => $c->avenants->map(fn ($a) => $this->presenterAvenant($r, $c, $a)),
            'employe' => $e?->only(['id', 'matricule', 'nom', 'prenoms', 'date_embauche']),
            'emploi' => $em ? ['id' => $em->id, 'code' => $em->code, 'intitule' => $em->intitule, 'categorie' => $em->categorie, 'echelon' => $em->echelon] : null,
            'etablissement' => $et ? ['nom' => $et->nom, 'ville' => $et->ville] : null,
            'precedents' => $precedents,
        ];
    }

    public function creer(Request $r, string $employeId)
    {
        $e = $this->employeVisible($r, $employeId);
        abort_if($e->statut === 'sorti', 422, 'employe_sorti');
        $d = $this->valider($r);
        $d['statut'] = 'brouillon';
        return response()->json($this->presenter($r, Contrat::create($d + ['employe_id' => $e->id])), 201);
    }

    public function modifier(Request $r, string $id)
    {
        $c = $this->visibles($r)->findOrFail($id);
        abort_unless($c->statut === 'brouillon', 422, 'contrat_non_modifiable'); // un contrat actif ne change que par avenant
        $c->update($this->valider($r));
        return $this->presenter($r, $c->fresh());
    }

    /** Un seul contrat actif par employé. */
    public function activer(Request $r, string $id)
    {
        $c = $this->visibles($r)->findOrFail($id);
        abort_unless($c->statut === 'brouillon', 422, 'contrat_non_brouillon');
        abort_if(Contrat::where('employe_id', $c->employe_id)->where('statut', 'actif')->exists(), 422, 'contrat_actif_existant');
        $c->update(['statut' => 'actif']);
        return $this->presenter($r, $c);
    }

    public function clore(Request $r, string $id)
    {
        $c = $this->visibles($r)->findOrFail($id);
        abort_unless($c->statut === 'actif', 422, 'contrat_non_actif');
        $d = $r->validate(['date_fin' => 'required|date|after_or_equal:'.$c->date_debut->toDateString()]);
        $c->update(['statut' => 'clos', 'date_fin' => $d['date_fin']]);
        return $this->presenter($r, $c);
    }

    public function avenant(Request $r, string $id)
    {
        $c = $this->visibles($r)->findOrFail($id);
        abort_unless($c->statut === 'actif', 422, 'contrat_non_actif');
        $ent = EntrepriseContext::id();
        $d = $r->validate([
            'date_effet' => 'required|date',
            'objet' => 'required|string|max:200',
            'modifications' => 'required|array|min:1',
            'modifications.salaire_base' => 'sometimes|numeric|min:0',
            'modifications.temps_travail_hebdo' => 'sometimes|numeric|min:1|max:80',
            'modifications.emploi_id' => ['sometimes', 'nullable', 'uuid', Rule::exists('emplois', 'id')->where('entreprise_id', $ent)],
            'modifications.categorie' => 'sometimes|nullable|string|max:10',
            'modifications.echelon' => 'sometimes|nullable|string|max:10',
            'modifications.date_fin' => 'sometimes|nullable|date',
        ]);
        $mods = array_intersect_key($d['modifications'], array_flip(self::MODIFIABLES));
        abort_if($mods === [], 422, 'aucune_modification');

        $a = DB::transaction(function () use ($c, $d, $mods) {
            $avant = array_intersect_key($c->only(self::MODIFIABLES), $mods);
            $a = Avenant::create(['contrat_id' => $c->id, 'date_effet' => $d['date_effet'], 'objet' => $d['objet'], 'avant' => $avant, 'apres' => $mods]);
            self::appliquer($a);
            return $a;
        });
        return response()->json($this->presenterAvenant($r, $c, $a->fresh()), 201);
    }

    /** Applique un avenant dont la date d'effet est atteinte (appelé à la création et chaque jour par la planification). */
    public static function appliquer(Avenant $a): void
    {
        if ($a->applique_le || $a->date_effet->isFuture()) {
            return;
        }
        $c = Contrat::withoutGlobalScopes()->findOrFail($a->contrat_id);
        $c->update($a->apres);
        $a->forceFill(['applique_le' => now()])->saveQuietly();
    }

    /** Fins de CDD, d'essai et de contrats à réviser dans les N prochains jours. */
    public function alertes(Request $r)
    {
        $jours = max(1, min((int) $r->input('jours', 60), 365));
        $limite = now()->addDays($jours)->toDateString();
        $aujourdhui = now()->toDateString();

        $contrats = $this->visibles($r)->where('statut', 'actif')
            ->where(fn ($w) => $w
                ->whereBetween('fin_essai', [$aujourdhui, $limite])
                ->orWhere(fn ($x) => $x->whereIn('type', ['CDD', 'essai', 'stage'])->whereBetween('date_fin', [$aujourdhui, $limite])))
            ->with('employe:id,matricule,nom,prenoms')->get();

        $alertes = [];
        foreach ($contrats as $c) {
            if ($c->fin_essai && $c->fin_essai->between($aujourdhui, $limite)) {
                $alertes[] = $this->alerte('fin_essai', $c, $c->fin_essai);
            }
            if ($c->date_fin && in_array($c->type, ['CDD', 'essai', 'stage']) && $c->date_fin->between($aujourdhui, $limite)) {
                $alertes[] = $this->alerte($c->type === 'CDD' ? 'fin_cdd' : 'fin_contrat', $c, $c->date_fin);
            }
        }
        usort($alertes, fn ($a, $b) => $a['date'] <=> $b['date']);
        return $alertes;
    }

    private function alerte(string $type, Contrat $c, $date): array
    {
        return [
            'type' => $type, 'date' => $date->toDateString(), 'jours_restants' => (int) now()->startOfDay()->diffInDays($date, false),
            'contrat_id' => $c->id, 'employe' => $c->employe->only(['id', 'matricule', 'nom', 'prenoms']),
        ];
    }

    // ---------------------------------------------------------------------------

    private function visibles(Request $r): Builder
    {
        $q = Contrat::query();
        $ids = Perimetre::employeIds($r->user(), Modules::CONTRATS);
        return $ids === null ? $q : $q->whereIn('contrats.employe_id', $ids);
    }

    private function employeVisible(Request $r, string $employeId): Employe
    {
        $ids = Perimetre::employeIds($r->user(), Modules::CONTRATS);
        abort_if($ids !== null && ! in_array($employeId, $ids, true), 404);
        return Employe::findOrFail($employeId);
    }

    private function voitSalaire(Request $r, Contrat $c): bool
    {
        $u = $r->user();
        return $u->employe_id === $c->employe_id || Droits::peut($u, Modules::REMUNERATION, 'lecture');
    }

    private function presenter(Request $r, Contrat $c): array
    {
        $data = $c->toArray();
        if (! $this->voitSalaire($r, $c)) {
            unset($data['salaire_base']);
        }
        unset($data['avenants']);
        return $data;
    }

    private function presenterAvenant(Request $r, Contrat $c, Avenant $a): array
    {
        $data = $a->toArray();
        if (! $this->voitSalaire($r, $c)) {
            unset($data['avant']['salaire_base'], $data['apres']['salaire_base']);
        }
        return $data;
    }

    private function valider(Request $r): array
    {
        $ent = EntrepriseContext::id();
        $d = $r->validate([
            'type' => ['required', Rule::in(['CDI', 'CDD', 'essai', 'stage'])],
            'date_debut' => 'required|date',
            'date_fin' => 'nullable|date|after_or_equal:date_debut',
            'fin_essai' => 'nullable|date|after_or_equal:date_debut',
            'salaire_base' => 'required|numeric|min:0',
            'temps_travail_hebdo' => 'nullable|numeric|min:1|max:80',
            'emploi_id' => ['nullable', 'uuid', Rule::exists('emplois', 'id')->where('entreprise_id', $ent)->whereNull('deleted_at')],
            'categorie' => 'nullable|string|max:10',
            'echelon' => 'nullable|string|max:10',
        ]);
        abort_if(in_array($d['type'], ['CDD', 'essai', 'stage']) && empty($d['date_fin']), 422, 'date_fin_requise');
        abort_if($d['type'] === 'CDI' && ! empty($d['date_fin']), 422, 'cdi_sans_date_fin');
        return $d;
    }
}
