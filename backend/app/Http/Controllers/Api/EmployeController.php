<?php

namespace App\Http\Controllers\Api;

use App\Acces\Droits;
use App\Acces\Modules;
use App\Acces\Perimetre;
use App\Http\Controllers\Controller;
use App\Models\Employe;
use App\Models\Parcours;
use App\Support\EntrepriseContext;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/** Fiche employé, filtrée par le périmètre du droit « employes » de l'utilisateur. */
class EmployeController extends Controller
{
    /** Champs dont un changement est inscrit au parcours. */
    private const SUIVIS = ['unite_org_id', 'emploi_id', 'manager_id', 'etablissement_id'];

    public function index(Request $r)
    {
        $q = $this->visibles($r)->orderBy('nom')->orderBy('prenoms');
        foreach (['statut', 'unite_org_id', 'emploi_id', 'etablissement_id', 'manager_id'] as $f) {
            if ($r->filled($f)) {
                $q->where($f, $r->input($f));
            }
        }
        if ($r->filled('unite_id')) {
            $q->whereIn('unite_org_id', $this->uniteEtDescendants($r->input('unite_id')));
        }
        if ($r->filled('type_contrat')) {
            $q->whereIn('employes.id', \App\Models\Contrat::where('statut', 'actif')->where('type', $r->input('type_contrat'))->select('employe_id'));
        }
        if ($r->filled('q')) {
            $t = '%'.str_replace(['%', '_'], ['\\%', '\\_'], $r->input('q')).'%';
            $q->where(fn ($w) => $w->where('nom', 'like', $t)->orWhere('prenoms', 'like', $t)->orWhere('matricule', 'like', $t));
        }
        $page = $q->paginate(min((int) $r->input('par_page', 50), 200));
        $page->setCollection(collect($this->enrichir($page->getCollection()->map(fn ($e) => $this->presenter($r, $e))->all())));
        return $page;
    }

    public function show(Request $r, string $id)
    {
        return $this->enrichir([$this->presenter($r, $this->visibles($r)->findOrFail($id))])[0];
    }

    /** Ajoute les libellés lisibles (unité, emploi, manager, établissement) et le contrat en cours. */
    private function enrichir(array $lignes): array
    {
        $ids = fn ($champ) => array_values(array_unique(array_filter(array_column($lignes, $champ))));
        $unites = \App\Models\UniteOrg::whereIn('id', $ids('unite_org_id'))->get(['id', 'code', 'libelle'])->keyBy('id');
        $emplois = \App\Models\Emploi::whereIn('id', $ids('emploi_id'))->get(['id', 'code', 'intitule', 'categorie', 'echelon'])->keyBy('id');
        $etabs = \App\Models\Etablissement::whereIn('id', $ids('etablissement_id'))->get(['id', 'nom', 'ville'])->keyBy('id');
        $managers = Employe::whereIn('id', $ids('manager_id'))->get(['id', 'nom', 'prenoms'])->keyBy('id');
        $banques = \App\Models\Referentiel::whereIn('id', $ids('banque_id'))->get(['id', 'libelle'])->keyBy('id');
        $contrats = \App\Models\Contrat::where('statut', 'actif')->whereIn('employe_id', array_column($lignes, 'id'))->get(['employe_id', 'type', 'date_debut', 'date_fin', 'fin_essai'])->keyBy('employe_id');
        $dir = $this->directions();
        foreach ($lignes as &$l) {
            $u = $unites[$l['unite_org_id'] ?? null] ?? null;
            $em = $emplois[$l['emploi_id'] ?? null] ?? null;
            $et = $etabs[$l['etablissement_id'] ?? null] ?? null;
            $m = $managers[$l['manager_id'] ?? null] ?? null;
            $c = $contrats[$l['id']] ?? null;
            $l['unite'] = $u ? ['id' => $u->id, 'code' => $u->code, 'libelle' => $u->libelle] : null;
            $l['direction'] = ($d = $dir($l['unite_org_id'] ?? null)) ? ['id' => $d->id, 'libelle' => $d->libelle] : null;
            $l['emploi'] = $em ? ['id' => $em->id, 'code' => $em->code, 'intitule' => $em->intitule, 'categorie' => $em->categorie, 'echelon' => $em->echelon] : null;
            $l['etablissement'] = $et ? ['nom' => $et->nom, 'ville' => $et->ville] : null;
            $l['manager'] = $m ? ['id' => $m->id, 'nom' => trim($m->prenoms.' '.$m->nom)] : null;
            $l['banque'] = isset($l['banque_id']) && isset($banques[$l['banque_id']]) ? ['id' => $l['banque_id'], 'libelle' => $banques[$l['banque_id']]->libelle] : null;
            $l['contrat'] = $c ? ['type' => $c->type, 'date_debut' => $c->date_debut?->toDateString(), 'date_fin' => $c->date_fin?->toDateString(), 'fin_essai' => $c->fin_essai?->toDateString()] : null;
        }
        return $lignes;
    }

    /** Fonction ramenant une unité à son niveau « direction » (premier niveau sous la racine). */
    private function directions(): \Closure
    {
        $unites = \App\Models\UniteOrg::active()->get()->keyBy('id');
        return function (?string $id) use ($unites) {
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
    }

    /** Vrai si $managerId est déjà, directement ou non, un subordonné de $employeId. */
    private function creeUneBoucle(string $employeId, string $managerId): bool
    {
        $courant = $managerId; $vus = [];
        while ($courant && ! isset($vus[$courant])) {
            if ($courant === $employeId) {
                return true;
            }
            $vus[$courant] = true;
            $courant = Employe::where('id', $courant)->value('manager_id');
        }
        return false;
    }

    private function uniteEtDescendants(string $id): array
    {
        $tous = [$id]; $front = [$id];
        while ($front) {
            $front = \App\Models\UniteOrg::whereIn('parent_id', $front)->pluck('id')->diff($tous)->all();
            $tous = array_merge($tous, $front);
        }
        return $tous;
    }

    public function creer(Request $r)
    {
        $d = $this->valider($r);
        $d['matricule'] = $d['matricule'] ?? $this->prochainMatricule();
        $d['nb_enfants'] = $d['nb_enfants'] ?? 0;

        $e = DB::transaction(function () use ($d) {
            $e = Employe::create($d);
            Parcours::create(['employe_id' => $e->id, 'date_effet' => $d['date_embauche'], 'evenement' => 'embauche', 'details' => $this->details($e)]);
            return $e;
        });
        return response()->json($this->presenter($r, $e), 201);
    }

    public function modifier(Request $r, string $id)
    {
        $e = $this->visibles($r)->findOrFail($id);
        $d = $this->valider($r, $e);
        if (array_key_exists('nb_enfants', $d) && $d['nb_enfants'] === null) $d['nb_enfants'] = 0;
        abort_if(! empty($d['manager_id']) && $this->creeUneBoucle($e->id, $d['manager_id']), 422, 'boucle_manager');

        DB::transaction(function () use ($e, $d) {
            $avant = $e->only(self::SUIVIS);
            $e->update($d);
            $apres = $e->only(self::SUIVIS);
            if ($avant !== $apres) {
                Parcours::create([
                    'employe_id' => $e->id,
                    'date_effet' => now()->toDateString(),
                    'evenement' => $avant['emploi_id'] !== $apres['emploi_id'] ? 'promotion' : 'mutation',
                    'details' => ['avant' => $avant, 'apres' => $apres],
                ]);
            }
        });
        return $this->presenter($r, $e->fresh());
    }

    /** Sortie de l'employé : ferme le contrat actif et inscrit l'événement au parcours. */
    public function sortie(Request $r, string $id)
    {
        $e = $this->visibles($r)->findOrFail($id);
        $d = $r->validate(['date_sortie' => 'required|date|after_or_equal:'.$e->date_embauche->toDateString(), 'motif_sortie' => 'required|string|max:100']);

        DB::transaction(function () use ($e, $d) {
            $e->update(['date_sortie' => $d['date_sortie'], 'motif_sortie' => $d['motif_sortie'], 'statut' => 'sorti']);
            $e->contrats()->where('statut', 'actif')->get()->each(fn ($c) => $c->update(['statut' => 'clos', 'date_fin' => $d['date_sortie']]));
            Parcours::create(['employe_id' => $e->id, 'date_effet' => $d['date_sortie'], 'evenement' => 'sortie', 'details' => ['motif' => $d['motif_sortie']]]);
        });
        return $this->presenter($r, $e->fresh());
    }

    public function parcours(Request $r, string $id)
    {
        $e = $this->visibles($r)->findOrFail($id);
        return $e->parcours()->get();
    }

    // ---------------------------------------------------------------------------

    private function visibles(Request $r): Builder
    {
        $q = Employe::query();
        $ids = Perimetre::employeIds($r->user(), Modules::EMPLOYES);
        return $ids === null ? $q : $q->whereIn('employes.id', $ids);
    }

    /** Les champs sensibles ne sont montrés qu'à qui peut écrire sur les employés, ou à l'employé lui-même. */
    private function presenter(Request $r, Employe $e): array
    {
        $data = $e->toArray();
        $moi = $r->user();
        $voit = $moi->employe_id === $e->id || Droits::peut($moi, Modules::EMPLOYES, 'ecriture');
        if (! $voit) {
            foreach (Employe::SENSIBLES as $champ) {
                unset($data[$champ]);
            }
            unset($data['banque_id']);
        }
        return $data;
    }

    private function details(Employe $e): array
    {
        return $e->only(self::SUIVIS);
    }

    private function prochainMatricule(): string
    {
        $n = Employe::withTrashed()->count() + 1;
        do {
            $m = 'EMP-'.str_pad((string) $n++, 4, '0', STR_PAD_LEFT);
        } while (Employe::withTrashed()->where('matricule', $m)->exists());
        return $m;
    }

    private function valider(Request $r, ?Employe $existant = null): array
    {
        $ent = EntrepriseContext::id();
        $existe = fn (string $table) => Rule::exists($table, 'id')->where('entreprise_id', $ent)->whereNull('deleted_at');

        return $r->validate([
            'matricule' => ['nullable', 'string', 'max:30', Rule::unique('employes', 'matricule')->where('entreprise_id', $ent)->ignore($existant?->id)],
            'civilite' => 'nullable|in:M,Mme',
            'nom' => 'required|string|max:100',
            'prenoms' => 'required|string|max:150',
            'date_naissance' => 'nullable|date|before:today',
            'lieu_naissance' => 'nullable|string|max:100',
            'sexe' => 'nullable|in:M,F',
            'nationalite' => 'nullable|alpha|size:2',
            'situation_familiale' => 'nullable|in:celibataire,marie,divorce,veuf',
            'nb_enfants' => 'nullable|integer|min:0|max:30',
            'telephone' => 'nullable|string|max:30',
            'email' => 'nullable|email|max:190',
            'adresse' => 'nullable|string',
            'n_cnps' => 'nullable|string|max:50',
            'niu' => 'nullable|string|max:50',
            'rib' => 'nullable|string|max:60',
            'banque_id' => ['nullable', 'uuid', Rule::exists('referentiels', 'id')->where('entreprise_id', $ent)->where('type', 'banque')],
            'unite_org_id' => ['nullable', 'uuid', $existe('unites_org')],
            'etablissement_id' => ['nullable', 'uuid', $existe('etablissements')],
            'emploi_id' => ['nullable', 'uuid', $existe('emplois')],
            'manager_id' => ['nullable', 'uuid', $existe('employes'), Rule::notIn([$existant?->id])],
            'date_embauche' => 'required|date',
            'statut' => 'nullable|in:actif,suspendu',
        ]);
    }
}
