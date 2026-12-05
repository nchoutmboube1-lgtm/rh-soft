<?php

namespace App\Http\Controllers\Api;

use App\Acces\Droits;
use App\Acces\Modules;
use App\Acces\Perimetre;
use App\Http\Controllers\Controller;
use App\Models\CvLigne;
use App\Models\Emploi;
use App\Models\Employe;
use App\Models\Entreprise;
use App\Models\Etablissement;
use App\Models\Parcours;
use App\Support\EntrepriseContext;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * CV de l'employé : les postes tenus dans l'entreprise viennent du parcours (non modifiables ici),
 * le reste (expériences antérieures, formations, certifications, compétences, langues) est saisi.
 */
class CvController extends Controller
{
    public function show(Request $r, string $employeId)
    {
        $e = $this->employeVisible($r, $employeId);
        $lignes = CvLigne::where('employe_id', $e->id)->orderBy('type')->orderBy('ordre')
            ->orderByDesc('date_debut')->get();
        $emploi = $e->emploi_id ? Emploi::find($e->emploi_id) : null;
        $et = $e->etablissement_id ? Etablissement::find($e->etablissement_id) : null;
        $u = $r->user();

        return [
            'employe' => $e->only(['id', 'matricule', 'nom', 'prenoms', 'telephone', 'email', 'adresse', 'date_embauche', 'statut'])
                + ['ville' => $et?->ville],
            'titre' => $e->cv_titre ?: ($emploi ? $emploi->intitule : null),
            'titre_saisi' => $e->cv_titre,
            'resume' => $e->cv_resume,
            'entreprise' => $this->postesDansEntreprise($e),
            'lignes' => $lignes,
            'peut_ecrire' => Droits::peut($u, Modules::CV, 'ecriture'),
        ];
    }

    public function modifierEntete(Request $r, string $employeId)
    {
        $e = $this->employeVisible($r, $employeId);
        $d = $r->validate(['titre' => 'nullable|string|max:190', 'resume' => 'nullable|string|max:2000']);
        $e->update(['cv_titre' => $d['titre'] ?? null, 'cv_resume' => $d['resume'] ?? null]);
        return ['titre' => $e->cv_titre, 'resume' => $e->cv_resume];
    }

    public function ajouterLigne(Request $r, string $employeId)
    {
        $e = $this->employeVisible($r, $employeId);
        $d = $this->valider($r);
        $d['ordre'] = $d['ordre'] ?? (int) CvLigne::where('employe_id', $e->id)->where('type', $d['type'])->max('ordre') + 1;
        return response()->json(CvLigne::create($d + ['employe_id' => $e->id]), 201);
    }

    public function modifierLigne(Request $r, string $id)
    {
        $l = $this->ligneVisible($r, $id);
        $l->update($this->valider($r, true));
        return $l;
    }

    public function supprimerLigne(Request $r, string $id)
    {
        $this->ligneVisible($r, $id)->delete();
        return response()->noContent();
    }

    /**
     * Recherche par compétence, certification ou langue dans le périmètre.
     * Sans q : les compétences les plus fréquentes, pour la page « CV et compétences ».
     */
    public function recherche(Request $r)
    {
        $ids = Perimetre::employeIds($r->user(), Modules::CV);
        $base = CvLigne::query()->whereIn('type', ['competence', 'certification', 'langue'])
            ->whereIn('employe_id', Employe::where('statut', '!=', 'sorti')->when($ids !== null, fn ($q) => $q->whereIn('id', $ids))->select('id'));

        $frequentes = (clone $base)->selectRaw('type, titre, count(distinct employe_id) as nombre')
            ->groupBy('type', 'titre')->orderByDesc('nombre')->orderBy('titre')->limit(30)->get();

        $q = trim((string) $r->input('q'));
        $resultats = [];
        if ($q !== '') {
            $t = '%'.str_replace(['%', '_'], ['\\%', '\\_'], $q).'%';
            $lignes = (clone $base)->where('titre', 'like', $t)->get(['employe_id', 'type', 'titre', 'niveau']);
            $emps = Employe::whereIn('id', $lignes->pluck('employe_id')->unique())->get(['id', 'matricule', 'nom', 'prenoms', 'emploi_id', 'unite_org_id']);
            $emplois = Emploi::whereIn('id', $emps->pluck('emploi_id')->filter())->get(['id', 'intitule'])->keyBy('id');
            $resultats = $emps->map(fn ($e) => $e->only(['id', 'matricule', 'nom', 'prenoms']) + [
                'emploi' => $emplois[$e->emploi_id]->intitule ?? null,
                'correspondances' => $lignes->where('employe_id', $e->id)->map->only(['type', 'titre', 'niveau'])->values(),
            ])->sortByDesc(fn ($x) => $x['correspondances']->max('niveau'))->values();
        }

        $total = Employe::where('statut', '!=', 'sorti')->when($ids !== null, fn ($q) => $q->whereIn('id', $ids))->count();
        $avecCv = CvLigne::query()->whereIn('employe_id', Employe::where('statut', '!=', 'sorti')->when($ids !== null, fn ($q) => $q->whereIn('id', $ids))->select('id'))
            ->distinct()->count('employe_id');

        return ['frequentes' => $frequentes, 'resultats' => $resultats, 'effectif' => $total, 'avec_cv' => $avecCv];
    }

    // ---------------------------------------------------------------------

    /** Postes successifs tirés du parcours : embauche, promotions et mutations qui changent l'emploi, sortie. */
    private function postesDansEntreprise(Employe $e): array
    {
        $evts = Parcours::where('employe_id', $e->id)->orderBy('date_effet')->orderBy('created_at')->get();
        $periodes = [];
        foreach ($evts as $p) {
            $emploiId = match ($p->evenement) {
                'embauche' => $p->details['emploi_id'] ?? null,
                'promotion', 'mutation' => $p->details['apres']['emploi_id'] ?? null,
                default => false,
            };
            if ($p->evenement === 'sortie') {
                if ($periodes) {
                    $periodes[count($periodes) - 1]['date_fin'] = $p->date_effet->toDateString();
                }
                continue;
            }
            if ($emploiId === false) {
                continue;
            }
            $dernier = $periodes[count($periodes) - 1] ?? null;
            if ($dernier && $dernier['emploi_id'] === $emploiId) {
                continue;
            }
            if ($dernier) {
                $periodes[count($periodes) - 1]['date_fin'] = $p->date_effet->toDateString();
            }
            $periodes[] = ['emploi_id' => $emploiId, 'date_debut' => $p->date_effet->toDateString(), 'date_fin' => null, 'evenement' => $p->evenement];
        }
        if (! $periodes) {
            $periodes[] = ['emploi_id' => $e->emploi_id, 'date_debut' => $e->date_embauche?->toDateString(), 'date_fin' => $e->date_sortie?->toDateString(), 'evenement' => 'embauche'];
        }
        $emplois = Emploi::whereIn('id', array_filter(array_column($periodes, 'emploi_id')))->get(['id', 'code', 'intitule'])->keyBy('id');
        $ent = Entreprise::find(EntrepriseContext::id());
        $ville = $e->etablissement_id ? Etablissement::find($e->etablissement_id)?->ville : null;
        return array_reverse(array_map(fn ($p) => [
            'titre' => $emplois[$p['emploi_id']]->intitule ?? null,
            'code' => $emplois[$p['emploi_id']]->code ?? null,
            'organisme' => trim(($ent?->raison_sociale ?? '').($ville ? ', '.$ville : '')),
            'date_debut' => $p['date_debut'],
            'date_fin' => $p['date_fin'],
            'evenement' => $p['evenement'],
        ], $periodes));
    }

    private function valider(Request $r, bool $partiel = false): array
    {
        $req = $partiel ? 'sometimes|' : '';
        return $r->validate([
            'type' => [$partiel ? 'sometimes' : 'required', Rule::in(CvLigne::TYPES)],
            'titre' => $req.'required|string|max:190',
            'organisme' => 'nullable|string|max:190',
            'date_debut' => 'nullable|date',
            'date_fin' => 'nullable|date|after_or_equal:date_debut',
            'niveau' => 'nullable|integer|min:1|max:5',
            'description' => 'nullable|string|max:2000',
            'ordre' => 'nullable|integer|min:0|max:1000',
        ]);
    }

    private function ligneVisible(Request $r, string $id): CvLigne
    {
        $l = CvLigne::findOrFail($id);
        $this->employeVisible($r, $l->employe_id);
        return $l;
    }

    private function employeVisible(Request $r, string $employeId): Employe
    {
        $ids = Perimetre::employeIds($r->user(), Modules::CV);
        abort_if($ids !== null && ! in_array($employeId, $ids, true), 404);
        return Employe::findOrFail($employeId);
    }
}
