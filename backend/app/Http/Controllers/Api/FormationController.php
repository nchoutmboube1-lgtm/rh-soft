<?php

namespace App\Http\Controllers\Api;

use App\Acces\Droits;
use App\Acces\Modules;
use App\Acces\Perimetre;
use App\Http\Controllers\Controller;
use App\Models\Employe;
use App\Models\Formation;
use App\Models\FormationInscription;
use App\Models\Utilisateur;
use App\Services\Notifier;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Livraison 9 : plan de formation (sessions), inscriptions, demandes des employés, présence et satisfaction. */
class FormationController extends Controller
{
    public const DOMAINES = ['metier', 'securite', 'management', 'informatique', 'langues', 'reglementaire'];

    public function index(Request $r)
    {
        $u = $r->user();
        $ids = Perimetre::employeIds($u, Modules::FORMATION);
        $annee = (int) $r->input('annee', now()->year);
        $formations = Formation::whereYear('date_debut', $annee)->orderBy('date_debut')->get();
        $ins = FormationInscription::whereIn('formation_id', $formations->pluck('id'))->get()->groupBy('formation_id');
        $miens = $u->employe_id ? FormationInscription::where('employe_id', $u->employe_id)->pluck('statut', 'formation_id') : collect();
        $visibles = fn ($liste) => $ids === null ? $liste : $liste->whereIn('employe_id', $ids);
        $engage = $formations->where('statut', '!=', 'annulee')->sum('cout');
        $heures = 0;
        foreach ($formations->where('statut', '!=', 'annulee') as $f) {
            $heures += $f->duree_heures * ($ins[$f->id] ?? collect())->whereIn('statut', ['inscrit', 'present'])->count();
        }
        return [
            'annee' => $annee,
            'formations' => $formations->map(fn ($f) => $f->only(['id', 'intitule', 'organisme', 'domaine', 'modalite', 'date_debut', 'date_fin', 'duree_heures', 'lieu', 'cout', 'places', 'statut', 'description']) + [
                'inscrits' => ($ins[$f->id] ?? collect())->whereIn('statut', ['inscrit', 'present', 'absent'])->count(),
                'demandes' => $visibles($ins[$f->id] ?? collect())->where('statut', 'demandee')->count(),
                'satisfaction' => ($s = ($ins[$f->id] ?? collect())->whereNotNull('satisfaction')->avg('satisfaction')) ? round($s, 1) : null,
                'mon_statut' => $miens[$f->id] ?? null,
            ])->values(),
            'stats' => [
                'sessions' => $formations->where('statut', '!=', 'annulee')->count(),
                'budget_engage' => $engage,
                'heures' => $heures,
                'demandes' => $visibles(FormationInscription::whereIn('formation_id', $formations->pluck('id'))->where('statut', 'demandee')->get())->count(),
            ],
            'peut_ecrire' => Droits::peut($u, Modules::FORMATION, 'ecriture'),
        ];
    }

    private function regles(): array
    {
        return [
            'intitule' => 'required|string|max:150', 'organisme' => 'nullable|string|max:150', 'domaine' => ['required', Rule::in(self::DOMAINES)],
            'modalite' => ['required', Rule::in(['presentiel', 'distanciel', 'mixte'])], 'date_debut' => 'required|date', 'date_fin' => 'required|date|after_or_equal:date_debut',
            'duree_heures' => 'required|numeric|min:0|max:2000', 'lieu' => 'nullable|string|max:150', 'cout' => 'required|numeric|min:0|max:1000000000',
            'places' => 'required|integer|min:1|max:1000', 'statut' => ['required', Rule::in(['planifiee', 'terminee', 'annulee'])], 'description' => 'nullable|string|max:3000',
        ];
    }

    public function creer(Request $r)
    {
        return response()->json(Formation::create($r->validate($this->regles())), 201);
    }

    public function modifier(Request $r, string $id)
    {
        $f = Formation::findOrFail($id);
        $f->update($r->validate($this->regles()));
        return $f;
    }

    public function show(Request $r, string $id)
    {
        $f = Formation::findOrFail($id);
        $ids = Perimetre::employeIds($r->user(), Modules::FORMATION);
        $q = FormationInscription::where('formation_id', $f->id);
        if ($ids !== null) $q->whereIn('employe_id', $ids);
        $ins = $q->get();
        $emps = Employe::whereIn('id', $ins->pluck('employe_id'))->get(['id', 'nom', 'prenoms', 'matricule', 'unite_org_id'])->keyBy('id');
        return $f->only(['id', 'intitule', 'organisme', 'domaine', 'modalite', 'date_debut', 'date_fin', 'duree_heures', 'lieu', 'cout', 'places', 'statut', 'description']) + [
            'inscriptions' => $ins->map(fn ($i) => $i->only(['id', 'employe_id', 'statut', 'satisfaction', 'commentaire']) + ['employe' => $emps[$i->employe_id] ?? null])
                ->sortBy(fn ($i) => $i['employe']->nom ?? '')->values(),
        ];
    }

    /** Inscrit des employés (gestionnaire) : directement « inscrit ». */
    public function inscrire(Request $r, string $id)
    {
        $f = Formation::findOrFail($id);
        abort_if($f->statut === 'annulee', 422, 'formation_annulee');
        $d = $r->validate(['employe_ids' => 'required|array|min:1', 'employe_ids.*' => 'uuid']);
        $ids = Perimetre::employeIds($r->user(), Modules::FORMATION);
        $deja = FormationInscription::where('formation_id', $f->id)->whereIn('statut', ['inscrit', 'present', 'absent'])->count();
        $nouveaux = 0;
        foreach (Employe::whereIn('id', $d['employe_ids'])->get() as $e) {
            if ($ids !== null && ! in_array($e->id, $ids, true)) continue;
            $i = FormationInscription::firstOrNew(['formation_id' => $f->id, 'employe_id' => $e->id]);
            if ($i->exists && $i->statut !== 'demandee' && $i->statut !== 'refusee') continue;
            abort_if($deja + $nouveaux >= $f->places, 422, 'formation_complete');
            $i->statut = 'inscrit';
            $i->save();
            $nouveaux++;
            $this->prevenir($e->id, 'formation_inscrit', $f);
        }
        return $this->show($r, $id);
    }

    /** Demande d'un employé pour lui-même. */
    public function demander(Request $r, string $id)
    {
        $f = Formation::findOrFail($id);
        $moi = $r->user()->employe_id;
        abort_unless($moi, 422, 'aucun_employe_lie');
        abort_unless($f->statut === 'planifiee' && $f->date_debut->isFuture(), 422, 'formation_close');
        abort_if(FormationInscription::where('formation_id', $f->id)->where('employe_id', $moi)->exists(), 422, 'deja_inscrit');
        FormationInscription::create(['formation_id' => $f->id, 'employe_id' => $moi, 'statut' => 'demandee', 'commentaire' => $r->input('commentaire')]);
        // Prévenir les gestionnaires de formation de toute l'entreprise
        $gestionnaires = Utilisateur::get()->filter(fn ($u) => Droits::pour($u, Modules::FORMATION)['niveau'] === 'validation' && Droits::pour($u, Modules::FORMATION)['perimetre'] === 'entreprise')->pluck('id')->all();
        $e = Employe::find($moi);
        Notifier::envoyer($gestionnaires, 'validations', 'formation_demandee', ['nom' => trim($e->prenoms.' '.$e->nom), 'formation' => $f->intitule], '/formations?id='.$f->id);
        return response()->json(['statut' => 'demandee'], 201);
    }

    /** Statut d'une inscription : accepter/refuser une demande, présence, satisfaction. */
    public function modifierInscription(Request $r, string $id)
    {
        $i = FormationInscription::findOrFail($id);
        $ids = Perimetre::employeIds($r->user(), Modules::FORMATION);
        abort_if($ids !== null && ! in_array($i->employe_id, $ids, true), 404);
        $d = $r->validate(['statut' => ['required', Rule::in(['inscrit', 'refusee', 'present', 'absent'])], 'satisfaction' => 'nullable|integer|min:1|max:5', 'commentaire' => 'nullable|string|max:500']);
        $f = Formation::findOrFail($i->formation_id);
        if ($d['statut'] === 'inscrit' && $i->statut === 'demandee') {
            $pris = FormationInscription::where('formation_id', $f->id)->whereIn('statut', ['inscrit', 'present', 'absent'])->count();
            abort_if($pris >= $f->places, 422, 'formation_complete');
            $this->prevenir($i->employe_id, 'formation_acceptee', $f);
        } elseif ($d['statut'] === 'refusee' && $i->statut === 'demandee') {
            $this->prevenir($i->employe_id, 'formation_refusee', $f);
        }
        $i->update($d);
        return $this->show($r, $f->id);
    }

    public function retirer(Request $r, string $id)
    {
        $i = FormationInscription::findOrFail($id);
        $ids = Perimetre::employeIds($r->user(), Modules::FORMATION);
        abort_if($ids !== null && ! in_array($i->employe_id, $ids, true), 404);
        $i->delete();
        return response()->noContent();
    }

    /** Formations suivies par un employé (fiche, CV, Mon espace). */
    public function parEmploye(Request $r, string $employeId)
    {
        $u = $r->user();
        if ($employeId !== $u->employe_id) {
            $ids = Perimetre::employeIds($u, Modules::FORMATION);
            abort_unless(Droits::peut($u, Modules::FORMATION, 'lecture'), 403, 'droit_insuffisant');
            abort_if($ids !== null && ! in_array($employeId, $ids, true), 404);
        }
        $ins = FormationInscription::where('employe_id', $employeId)->get()->keyBy('formation_id');
        return Formation::whereIn('id', $ins->keys())->orderByDesc('date_debut')->get()->map(fn ($f) => $f->only(['id', 'intitule', 'organisme', 'date_debut', 'date_fin', 'duree_heures', 'statut']) + ['inscription' => $ins[$f->id]->statut]);
    }

    private function prevenir(string $employeId, string $cle, Formation $f): void
    {
        Notifier::envoyer(Utilisateur::where('employe_id', $employeId)->pluck('id')->all(), 'reponses', $cle, ['formation' => $f->intitule, 'date' => $f->date_debut->toDateString()], '/formations');
    }
}
