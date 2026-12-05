<?php

namespace App\Http\Controllers\Api;

use App\Acces\Droits;
use App\Acces\Modules;
use App\Acces\Perimetre;
use App\Http\Controllers\Controller;
use App\Models\CampagneEvaluation;
use App\Models\Employe;
use App\Models\Evaluation;
use App\Models\Utilisateur;
use App\Services\Notifier;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Livraison 9 : campagnes d'entretiens annuels. Circuit : auto-évaluation de l'employé → évaluation du manager
 * (objectifs, compétences, synthèse) → signature de l'employé.
 */
class EvaluationController extends Controller
{
    public const COMPETENCES = [
        ['code' => 'qualite', 'libelle' => ['fr' => 'Qualité du travail', 'en' => 'Quality of work', 'es' => 'Calidad del trabajo']],
        ['code' => 'delais', 'libelle' => ['fr' => 'Respect des délais', 'en' => 'Meeting deadlines', 'es' => 'Cumplimiento de plazos']],
        ['code' => 'equipe', 'libelle' => ['fr' => 'Travail en équipe', 'en' => 'Teamwork', 'es' => 'Trabajo en equipo']],
        ['code' => 'initiative', 'libelle' => ['fr' => 'Initiative', 'en' => 'Initiative', 'es' => 'Iniciativa']],
        ['code' => 'communication', 'libelle' => ['fr' => 'Communication', 'en' => 'Communication', 'es' => 'Comunicación']],
    ];

    private function visibles(Request $r)
    {
        $u = $r->user();
        $ids = Perimetre::employeIds($u, Modules::EVALUATION);
        $q = Evaluation::query();
        if ($ids !== null) {
            $q->where(fn ($q) => $q->whereIn('employe_id', $ids)->orWhere('evaluateur_id', $u->employe_id ?? '-'));
        }
        return $q;
    }

    public function campagnes(Request $r)
    {
        $camps = CampagneEvaluation::orderByDesc('annee')->orderByDesc('created_at')->get();
        $stats = $this->visibles($r)->select('campagne_id', 'statut', DB::raw('count(*) as n'))->groupBy('campagne_id', 'statut')->get()->groupBy('campagne_id');
        return [
            'campagnes' => $camps->map(fn ($c) => $c->only(['id', 'intitule', 'annee', 'date_debut', 'date_fin', 'statut']) + [
                'par_statut' => ($stats[$c->id] ?? collect())->pluck('n', 'statut'),
                'total' => ($stats[$c->id] ?? collect())->sum('n'),
            ]),
            'peut_creer' => Droits::peut($r->user(), Modules::EVALUATION, 'validation') && Droits::pour($r->user(), Modules::EVALUATION)['perimetre'] === 'entreprise',
            'competences' => self::COMPETENCES,
        ];
    }

    public function creerCampagne(Request $r)
    {
        abort_unless(Droits::pour($r->user(), Modules::EVALUATION)['perimetre'] === 'entreprise', 403, 'droit_insuffisant');
        $d = $r->validate(['intitule' => 'required|string|max:150', 'annee' => 'required|integer|min:2000|max:2100', 'date_debut' => 'required|date', 'date_fin' => 'required|date|after_or_equal:date_debut']);
        $c = DB::transaction(function () use ($d) {
            $c = CampagneEvaluation::create($d + ['statut' => 'ouverte', 'competences' => self::COMPETENCES]);
            foreach (Employe::where('statut', 'actif')->get(['id', 'manager_id']) as $e) {
                Evaluation::create(['campagne_id' => $c->id, 'employe_id' => $e->id, 'evaluateur_id' => $e->manager_id, 'statut' => 'auto', 'objectifs' => [], 'competences' => []]);
            }
            return $c;
        });
        $users = Utilisateur::whereNotNull('employe_id')->whereIn('employe_id', Evaluation::where('campagne_id', $c->id)->pluck('employe_id'))->pluck('id')->all();
        Notifier::envoyer($users, 'echeances', 'evaluation_ouverte', ['campagne' => $c->intitule, 'date' => $c->date_fin->toDateString()], '/evaluations');
        return response()->json($c, 201);
    }

    public function cloturerCampagne(Request $r, string $id)
    {
        abort_unless(Droits::pour($r->user(), Modules::EVALUATION)['perimetre'] === 'entreprise', 403, 'droit_insuffisant');
        $c = CampagneEvaluation::findOrFail($id);
        $c->update(['statut' => 'close']);
        return $c;
    }

    public function evaluations(Request $r, string $campagneId)
    {
        $c = CampagneEvaluation::findOrFail($campagneId);
        $evals = $this->visibles($r)->where('campagne_id', $c->id)->get();
        $emps = Employe::whereIn('id', $evals->pluck('employe_id')->merge($evals->pluck('evaluateur_id'))->filter()->unique())->get(['id', 'nom', 'prenoms', 'matricule', 'unite_org_id'])->keyBy('id');
        $moi = $r->user()->employe_id;
        return [
            'campagne' => $c,
            'evaluations' => $evals->map(fn ($e) => $e->only(['id', 'employe_id', 'evaluateur_id', 'statut', 'note_globale', 'updated_at']) + [
                'employe' => $emps[$e->employe_id] ?? null, 'evaluateur' => $emps[$e->evaluateur_id] ?? null,
                'a_moi' => ($e->statut === 'auto' || $e->statut === 'a_signer') ? $e->employe_id === $moi : ($e->statut === 'manager' && $e->evaluateur_id === $moi),
            ])->sortBy(fn ($x) => [$x['a_moi'] ? 0 : 1, $x['employe']->nom ?? ''])->values(),
        ];
    }

    private function droitsSur(Request $r, Evaluation $e, CampagneEvaluation $c): array
    {
        $u = $r->user();
        $ouverte = $c->statut === 'ouverte';
        $rhEntreprise = Droits::peut($u, Modules::EVALUATION, 'validation') && Droits::pour($u, Modules::EVALUATION)['perimetre'] === 'entreprise';
        $estEmploye = $e->employe_id === $u->employe_id;
        $estManager = $u->employe_id && $e->evaluateur_id === $u->employe_id;
        return [
            'auto' => $ouverte && $estEmploye && $e->statut === 'auto',
            'manager' => $ouverte && $e->statut === 'manager' && ($estManager || ($rhEntreprise && ! $estEmploye)),
            'signer' => $ouverte && $estEmploye && $e->statut === 'a_signer',
            'reouvrir' => $ouverte && $rhEntreprise && $e->statut !== 'auto',
        ];
    }

    public function show(Request $r, string $id)
    {
        $e = $this->visibles($r)->findOrFail($id);
        $c = CampagneEvaluation::findOrFail($e->campagne_id);
        $emps = Employe::whereIn('id', array_filter([$e->employe_id, $e->evaluateur_id]))->with('emploi:id,intitule')->get()->keyBy('id');
        return $e->toArray() + [
            'campagne' => $c,
            'employe' => $emps[$e->employe_id] ?? null,
            'evaluateur' => $emps[$e->evaluateur_id] ?? null,
            'peut' => $this->droitsSur($r, $e, $c),
        ];
    }

    public function enregistrer(Request $r, string $id)
    {
        $e = $this->visibles($r)->findOrFail($id);
        $c = CampagneEvaluation::findOrFail($e->campagne_id);
        $p = $this->droitsSur($r, $e, $c);
        abort_unless($p['auto'] || $p['manager'], 422, 'evaluation_non_modifiable');
        $d = $r->validate([
            'objectifs' => 'nullable|array|max:10', 'objectifs.*.libelle' => 'required|string|max:255', 'objectifs.*.poids' => 'nullable|integer|min:0|max:100',
            'objectifs.*.resultat' => 'nullable|string|max:1000', 'objectifs.*.note' => 'nullable|integer|min:1|max:5',
            'competences' => 'nullable|array', 'competences.*' => 'nullable|integer|min:1|max:5',
            'commentaire' => 'nullable|string|max:3000', 'souhaits_formation' => 'nullable|string|max:1000',
        ]);
        $codes = collect($c->competences)->pluck('code')->all();
        $comp = (array) ($e->competences ?? []);
        foreach (($d['competences'] ?? []) as $code => $note) {
            if (! in_array($code, $codes, true)) continue;
            $comp[$code] = array_merge((array) ($comp[$code] ?? []), [$p['auto'] ? 'auto' : 'manager' => $note]);
        }
        $maj = ['competences' => $comp];
        if ($p['auto']) {
            // L'employé décrit ses résultats sur les objectifs existants ou propose les siens (sans les noter)
            $maj['objectifs'] = collect($d['objectifs'] ?? $e->objectifs ?? [])->map(fn ($o, $i) => [
                'libelle' => $o['libelle'], 'poids' => $o['poids'] ?? ($e->objectifs[$i]['poids'] ?? null), 'resultat' => $o['resultat'] ?? null, 'note' => $e->objectifs[$i]['note'] ?? null,
            ])->values()->all();
            $maj['commentaire_employe'] = $d['commentaire'] ?? $e->commentaire_employe;
            $maj['souhaits_formation'] = $d['souhaits_formation'] ?? $e->souhaits_formation;
        } else {
            $maj['objectifs'] = array_values($d['objectifs'] ?? $e->objectifs ?? []);
            $maj['commentaire_manager'] = $d['commentaire'] ?? $e->commentaire_manager;
            $maj['note_globale'] = self::noteGlobale($maj['objectifs'], $comp);
        }
        $e->update($maj);
        return $this->show($r, $id);
    }

    /** 60 % objectifs (moyenne pondérée), 40 % compétences (notes du manager). */
    public static function noteGlobale(array $objectifs, array $competences): ?float
    {
        $poidsTotal = 0; $somme = 0;
        foreach ($objectifs as $o) {
            if (! empty($o['note'])) { $w = (int) ($o['poids'] ?? 0) ?: 1; $poidsTotal += $w; $somme += $w * $o['note']; }
        }
        $obj = $poidsTotal ? $somme / $poidsTotal : null;
        $notes = array_filter(array_map(fn ($x) => $x['manager'] ?? null, $competences));
        $cmp = $notes ? array_sum($notes) / count($notes) : null;
        if ($obj === null && $cmp === null) return null;
        if ($obj === null) return round($cmp, 2);
        if ($cmp === null) return round($obj, 2);
        return round($obj * 0.6 + $cmp * 0.4, 2);
    }

    public function etape(Request $r, string $id)
    {
        $e = $this->visibles($r)->findOrFail($id);
        $c = CampagneEvaluation::findOrFail($e->campagne_id);
        $p = $this->droitsSur($r, $e, $c);
        $action = $r->validate(['action' => 'required|in:transmettre,valider,signer,reouvrir'])['action'];
        $userIdDe = fn ($empId) => $empId ? Utilisateur::where('employe_id', $empId)->pluck('id')->all() : [];
        $emp = Employe::find($e->employe_id);
        $nom = trim(($emp->prenoms ?? '').' '.($emp->nom ?? ''));
        switch ($action) {
            case 'transmettre':
                abort_unless($p['auto'], 422, 'evaluation_non_modifiable');
                $e->update(['statut' => 'manager']);
                $dest = $e->evaluateur_id ? $userIdDe($e->evaluateur_id) : Utilisateur::get()->filter(fn ($u) => Droits::pour($u, Modules::EVALUATION)['perimetre'] === 'entreprise' && Droits::peut($u, Modules::EVALUATION, 'validation'))->pluck('id')->all();
                Notifier::envoyer($dest, 'validations', 'evaluation_a_faire', ['nom' => $nom], '/evaluations/'.$e->id);
                break;
            case 'valider':
                abort_unless($p['manager'], 422, 'evaluation_non_modifiable');
                abort_unless(collect($e->objectifs ?? [])->every(fn ($o) => ! empty($o['note'])), 422, 'objectifs_non_notes');
                $e->update(['statut' => 'a_signer', 'signee_manager_le' => now()]);
                Notifier::envoyer($userIdDe($e->employe_id), 'reponses', 'evaluation_a_signer', [], '/evaluations/'.$e->id);
                break;
            case 'signer':
                abort_unless($p['signer'], 422, 'evaluation_non_modifiable');
                $e->update(['statut' => 'signee', 'signee_employe_le' => now(), 'commentaire_employe' => $r->input('commentaire', $e->commentaire_employe)]);
                Notifier::envoyer($userIdDe($e->evaluateur_id), 'reponses', 'evaluation_signee', ['nom' => $nom], '/evaluations/'.$e->id);
                break;
            case 'reouvrir':
                abort_unless($p['reouvrir'], 422, 'evaluation_non_modifiable');
                $e->update(['statut' => 'manager', 'signee_manager_le' => null, 'signee_employe_le' => null]);
                break;
        }
        return $this->show($r, $id);
    }
}
