<?php

namespace App\Http\Controllers\Api;

use App\Acces\Droits;
use App\Acces\Modules;
use App\Http\Controllers\Controller;
use App\Models\Candidat;
use App\Models\CandidatAvis;
use App\Models\Emploi;
use App\Models\Employe;
use App\Models\JournalAudit;
use App\Models\OffreEmploi;
use App\Models\UniteOrg;
use App\Models\Utilisateur;
use App\Support\EntrepriseContext;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/** Livraison 9 : offres d'emploi, candidats (pipeline par étape), avis des évaluateurs, embauche. */
class RecrutementController extends Controller
{
    public const ETAPES = ['recue', 'preselection', 'entretien', 'offre', 'embauche', 'refuse'];
    public const SOURCES = ['site', 'cooptation', 'cabinet', 'spontanee', 'interne', 'reseau'];

    public function offres(Request $r)
    {
        $offres = OffreEmploi::orderByRaw("CASE statut WHEN 'ouverte' THEN 0 WHEN 'brouillon' THEN 1 WHEN 'pourvue' THEN 2 ELSE 3 END")->orderByDesc('created_at')->get();
        $comptes = Candidat::select('offre_id', 'etape', DB::raw('count(*) as n'))->groupBy('offre_id', 'etape')->get()->groupBy('offre_id');
        $unites = UniteOrg::whereIn('id', $offres->pluck('unite_org_id')->filter())->get()->keyBy('id');
        return [
            'offres' => $offres->map(fn ($o) => $o->only(['id', 'reference', 'intitule', 'unite_org_id', 'emploi_id', 'type_contrat', 'nb_postes', 'lieu', 'description', 'statut', 'date_limite', 'created_at']) + [
                'unite' => $unites[$o->unite_org_id]->libelle ?? null,
                'candidats' => ($comptes[$o->id] ?? collect())->sum('n'),
                'par_etape' => ($comptes[$o->id] ?? collect())->pluck('n', 'etape'),
            ]),
            'stats' => [
                'ouvertes' => $offres->where('statut', 'ouverte')->count(),
                'candidats' => Candidat::count(),
                'entretiens' => Candidat::where('etape', 'entretien')->count(),
                'embauches_annee' => Candidat::where('etape', 'embauche')->whereYear('updated_at', now()->year)->count(),
            ],
            'peut_ecrire' => Droits::peut($r->user(), Modules::RECRUTEMENT, 'ecriture'),
        ];
    }

    private function regles(): array
    {
        $ent = EntrepriseContext::id();
        return [
            'intitule' => 'required|string|max:150',
            'unite_org_id' => ['nullable', 'uuid', Rule::exists('unites_org', 'id')->where('entreprise_id', $ent)],
            'emploi_id' => ['nullable', 'uuid', Rule::exists('emplois', 'id')->where('entreprise_id', $ent)],
            'type_contrat' => ['required', Rule::in(['CDI', 'CDD', 'stage', 'essai'])],
            'nb_postes' => 'required|integer|min:1|max:500',
            'lieu' => 'nullable|string|max:100',
            'description' => 'nullable|string|max:5000',
            'statut' => ['required', Rule::in(['brouillon', 'ouverte', 'pourvue', 'fermee'])],
            'date_limite' => 'nullable|date',
        ];
    }

    public function creerOffre(Request $r)
    {
        $d = $r->validate($this->regles());
        $n = OffreEmploi::count() + 1;
        do { $ref = 'OFF-'.now()->format('y').'-'.str_pad((string) $n++, 3, '0', STR_PAD_LEFT); } while (OffreEmploi::where('reference', $ref)->exists());
        $o = OffreEmploi::create($d + ['reference' => $ref, 'cree_par' => $r->user()->id]);
        return response()->json($o, 201);
    }

    public function modifierOffre(Request $r, string $id)
    {
        $o = OffreEmploi::findOrFail($id);
        $o->update($r->validate($this->regles()));
        return $o;
    }

    public function candidats(Request $r, string $offreId)
    {
        $o = OffreEmploi::findOrFail($offreId);
        $cands = Candidat::where('offre_id', $o->id)->orderByDesc('note')->orderBy('created_at')->get();
        $avis = CandidatAvis::whereIn('candidat_id', $cands->pluck('id'))->selectRaw('candidat_id, count(*) as n')->groupBy('candidat_id')->pluck('n', 'candidat_id');
        return [
            'offre' => $o,
            'candidats' => $cands->map(fn ($c) => $this->presenter($c) + ['nb_avis' => (int) ($avis[$c->id] ?? 0)]),
        ];
    }

    private function presenter(Candidat $c): array
    {
        return $c->only(['id', 'offre_id', 'nom', 'prenoms', 'email', 'telephone', 'source', 'etape', 'note', 'cv_nom', 'motif_refus', 'employe_id', 'created_at', 'updated_at']) + ['a_cv' => (bool) $c->cv];
    }

    public function creerCandidat(Request $r, string $offreId)
    {
        $o = OffreEmploi::findOrFail($offreId);
        $d = $r->validate([
            'nom' => 'required|string|max:100', 'prenoms' => 'nullable|string|max:150', 'email' => 'nullable|email|max:190',
            'telephone' => 'nullable|string|max:30', 'source' => ['required', Rule::in(self::SOURCES)],
            'cv' => 'nullable|file|max:5120|extensions:pdf,doc,docx,odt,jpg,jpeg,png',
        ]);
        if ($d['email'] ?? null) {
            abort_if(Candidat::where('offre_id', $o->id)->where('email', $d['email'])->exists(), 422, 'candidat_existe');
        }
        $c = new Candidat(array_diff_key($d, ['cv' => 1]) + ['offre_id' => $o->id, 'etape' => 'recue']);
        if ($r->hasFile('cv')) {
            $f = $r->file('cv');
            $c->cv = $f->storeAs('candidats/'.EntrepriseContext::id(), Str::uuid7().'.'.strtolower($f->getClientOriginalExtension()), 'local');
            $c->cv_nom = mb_substr($f->getClientOriginalName(), 0, 190);
        }
        $c->save();
        return response()->json($this->presenter($c), 201);
    }

    public function show(string $id)
    {
        $c = Candidat::findOrFail($id);
        $avis = CandidatAvis::where('candidat_id', $c->id)->orderByDesc('created_at')->get();
        $auteurs = Utilisateur::whereIn('id', $avis->pluck('utilisateur_id'))->with('employe:id,nom,prenoms')->get()->keyBy('id');
        return $this->presenter($c) + [
            'offre' => OffreEmploi::find($c->offre_id)?->only(['id', 'reference', 'intitule', 'type_contrat', 'emploi_id', 'unite_org_id']),
            'avis' => $avis->map(fn ($a) => $a->only(['id', 'etape', 'note', 'commentaire', 'created_at']) + [
                'auteur' => ($u = $auteurs[$a->utilisateur_id] ?? null) ? ($u->employe ? trim($u->employe->prenoms.' '.$u->employe->nom) : $u->email) : null,
            ]),
        ];
    }

    public function changerEtape(Request $r, string $id)
    {
        $c = Candidat::findOrFail($id);
        abort_if($c->etape === 'embauche', 422, 'candidat_embauche');
        $d = $r->validate(['etape' => ['required', Rule::in(array_diff(self::ETAPES, ['embauche']))], 'motif_refus' => 'required_if:etape,refuse|nullable|string|max:255']);
        $c->update(['etape' => $d['etape'], 'motif_refus' => $d['etape'] === 'refuse' ? $d['motif_refus'] : null]);
        return $this->presenter($c);
    }

    /** Avis d'un évaluateur (lecture suffit : un manager donne son avis sur un candidat reçu en entretien). */
    public function avis(Request $r, string $id)
    {
        $c = Candidat::findOrFail($id);
        $d = $r->validate(['note' => 'nullable|integer|min:1|max:5', 'commentaire' => 'required|string|max:1000']);
        CandidatAvis::create($d + ['candidat_id' => $c->id, 'utilisateur_id' => $r->user()->id, 'etape' => $c->etape, 'created_at' => now()]);
        $moy = CandidatAvis::where('candidat_id', $c->id)->whereNotNull('note')->avg('note');
        $c->update(['note' => $moy !== null ? round((float) $moy, 1) : null]);
        return $this->show($id);
    }

    public function cv(string $id)
    {
        $c = Candidat::findOrFail($id);
        abort_unless($c->cv && Storage::disk('local')->exists($c->cv), 404);
        JournalAudit::enregistrer('consultation_cv', $c);
        return Storage::disk('local')->response($c->cv, $c->cv_nom ?: 'cv', ['Cache-Control' => 'private, no-store', 'X-Content-Type-Options' => 'nosniff']);
    }

    /** Embauche : crée la fiche employé (le contrat se fait ensuite depuis la fiche). */
    public function embaucher(Request $r, string $id)
    {
        abort_unless(Droits::peut($r->user(), Modules::EMPLOYES, 'ecriture'), 403, 'droit_insuffisant');
        $c = Candidat::findOrFail($id);
        abort_if($c->etape === 'embauche', 422, 'candidat_embauche');
        abort_unless(in_array($c->etape, ['offre', 'entretien'], true), 422, 'etape_insuffisante');
        $d = $r->validate(['date_embauche' => 'required|date', 'matricule' => 'nullable|string|max:30']);
        $o = OffreEmploi::findOrFail($c->offre_id);
        $e = DB::transaction(function () use ($c, $d, $o) {
            $matricule = $d['matricule'] ?? null;
            if (! $matricule) {
                $n = Employe::withTrashed()->count() + 1;
                do { $matricule = 'EMB'.str_pad((string) $n++, 4, '0', STR_PAD_LEFT); } while (Employe::withTrashed()->where('matricule', $matricule)->exists());
            }
            abort_if(Employe::withTrashed()->where('matricule', $matricule)->exists(), 422, 'matricule_existe');
            $e = Employe::create([
                'matricule' => $matricule, 'nom' => mb_strtoupper($c->nom), 'prenoms' => $c->prenoms ?: '-', 'email' => $c->email, 'telephone' => $c->telephone,
                'date_embauche' => $d['date_embauche'], 'unite_org_id' => $o->unite_org_id, 'emploi_id' => $o->emploi_id, 'statut' => 'actif',
            ]);
            $c->update(['etape' => 'embauche', 'employe_id' => $e->id]);
            $embauches = Candidat::where('offre_id', $o->id)->where('etape', 'embauche')->count();
            if ($embauches >= $o->nb_postes && $o->statut === 'ouverte') $o->update(['statut' => 'pourvue']);
            return $e;
        });
        return response()->json(['employe_id' => $e->id], 201);
    }
}
