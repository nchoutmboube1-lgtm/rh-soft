<?php

namespace App\Http\Controllers\Api;

use App\Acces\Droits;
use App\Acces\Modules;
use App\Acces\Perimetre;
use App\Http\Controllers\Controller;
use App\Models\Document;
use App\Models\Employe;
use App\Models\JournalAudit;
use App\Models\Utilisateur;
use App\Support\EntrepriseContext;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/**
 * Documents du dossier de l'employé : classés par dossier, versionnés, servis par l'API (jamais en accès direct).
 * Le dossier médical et les documents marqués confidentiels ne sont vus que par le titulaire et les droits « validation ».
 */
class DocumentController extends Controller
{
    public const EXTENSIONS = ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'doc', 'docx', 'xls', 'xlsx', 'odt'];
    public const TAILLE_MAX_KO = 20480;

    /** Documents d'un employé (dernières versions) et nombre par dossier. */
    public function parEmploye(Request $r, string $employeId)
    {
        $e = $this->employeVisible($r, $employeId);
        $docs = $this->visibles($r)->where('employe_id', $e->id)->where('derniere', true)
            ->orderBy('dossier')->orderByDesc('updated_at')->get();
        $auteurs = $this->auteurs($docs);
        $comptes = array_fill_keys(Document::DOSSIERS, 0);
        foreach ($docs as $d) {
            $comptes[$d->dossier] = ($comptes[$d->dossier] ?? 0) + 1;
        }
        return [
            'employe' => $e->only(['id', 'matricule', 'nom', 'prenoms']),
            'dossiers' => collect(Document::DOSSIERS)->map(fn ($d) => [
                'code' => $d, 'nombre' => $comptes[$d], 'restreint' => in_array($d, Document::RESTREINTS, true),
            ])->filter(fn ($d) => ! $d['restreint'] || $this->voitRestreints($r, $e->id))->values(),
            'documents' => $docs->map(fn ($d) => $this->presenter($d, $auteurs)),
            'peut_ecrire' => Droits::peut($r->user(), Modules::DOCUMENTS, 'ecriture'),
            'extensions' => self::EXTENSIONS,
            'taille_max_mo' => self::TAILLE_MAX_KO / 1024,
        ];
    }

    /** Toutes les versions d'un document. */
    public function versions(Request $r, string $id)
    {
        $d = $this->visibles($r)->findOrFail($id);
        $versions = $this->visibles($r)->where('groupe_id', $d->groupe_id)->orderByDesc('version')->get();
        $auteurs = $this->auteurs($versions);
        return $versions->map(fn ($v) => $this->presenter($v, $auteurs));
    }

    public function televerser(Request $r, string $employeId)
    {
        $e = $this->employeVisible($r, $employeId);
        $d = $r->validate([
            'fichier' => ['required', 'file', 'max:'.self::TAILLE_MAX_KO, 'extensions:'.implode(',', self::EXTENSIONS)],
            'dossier' => ['required', Rule::in(Document::DOSSIERS)],
            'nom' => 'nullable|string|max:190',
            'valide_jusqu_a' => 'nullable|date',
            'confidentiel' => 'nullable|boolean',
        ]);
        $restreint = in_array($d['dossier'], Document::RESTREINTS, true) || ! empty($d['confidentiel']);
        abort_if($restreint && ! $this->voitRestreints($r, $e->id), 403, 'droit_insuffisant');

        $id = (string) Str::uuid7();
        $doc = Document::create([
            'id' => $id,
            'employe_id' => $e->id,
            'groupe_id' => $id,
            'version' => 1,
            'dossier' => $d['dossier'],
            'nom' => ($d['nom'] ?? null) ?: pathinfo($r->file('fichier')->getClientOriginalName(), PATHINFO_FILENAME),
            'valide_jusqu_a' => $d['valide_jusqu_a'] ?? null,
            'confidentiel' => $restreint,
            'ajoute_par' => $r->user()->id,
        ] + $this->ranger($r->file('fichier')));
        return response()->json($this->presenter($doc, $this->auteurs(collect([$doc]))), 201);
    }

    /** Nouvelle version : l'ancienne reste consultable dans l'historique. */
    public function nouvelleVersion(Request $r, string $id)
    {
        $ancien = $this->visibles($r)->where('derniere', true)->findOrFail($id);
        $d = $r->validate([
            'fichier' => ['required', 'file', 'max:'.self::TAILLE_MAX_KO, 'extensions:'.implode(',', self::EXTENSIONS)],
            'valide_jusqu_a' => 'nullable|date',
        ]);
        $doc = \DB::transaction(function () use ($r, $ancien, $d) {
            $ancien->update(['derniere' => false]);
            return Document::create([
                'employe_id' => $ancien->employe_id,
                'groupe_id' => $ancien->groupe_id,
                'version' => Document::where('groupe_id', $ancien->groupe_id)->max('version') + 1,
                'dossier' => $ancien->dossier,
                'nom' => $ancien->nom,
                'valide_jusqu_a' => array_key_exists('valide_jusqu_a', $d) ? $d['valide_jusqu_a'] : $ancien->valide_jusqu_a,
                'confidentiel' => $ancien->confidentiel,
                'ajoute_par' => $r->user()->id,
            ] + $this->ranger($r->file('fichier')));
        });
        return response()->json($this->presenter($doc, $this->auteurs(collect([$doc]))), 201);
    }

    public function modifier(Request $r, string $id)
    {
        $doc = $this->visibles($r)->where('derniere', true)->findOrFail($id);
        $d = $r->validate([
            'nom' => 'sometimes|required|string|max:190',
            'dossier' => ['sometimes', Rule::in(Document::DOSSIERS)],
            'valide_jusqu_a' => 'sometimes|nullable|date',
        ]);
        if (isset($d['dossier']) && in_array($d['dossier'], Document::RESTREINTS, true)) {
            abort_unless($this->voitRestreints($r, $doc->employe_id), 403, 'droit_insuffisant');
            $d['confidentiel'] = true;
        }
        // Les autres versions suivent le classement de la dernière.
        Document::where('groupe_id', $doc->groupe_id)->where('id', '!=', $doc->id)
            ->update(array_intersect_key($d, array_flip(['nom', 'dossier', 'confidentiel'])));
        $doc->update($d);
        return $this->presenter($doc, $this->auteurs(collect([$doc])));
    }

    /** Suppression logique de toutes les versions (le fichier reste sur le disque pour l'audit). */
    public function supprimer(Request $r, string $id)
    {
        $doc = $this->visibles($r)->findOrFail($id);
        Document::where('groupe_id', $doc->groupe_id)->get()->each->delete();
        return response()->noContent();
    }

    public function fichier(Request $r, string $id)
    {
        $doc = $this->visibles($r)->findOrFail($id);
        abort_unless(Storage::disk('local')->exists($doc->fichier), 404);
        if ($doc->confidentiel) {
            JournalAudit::enregistrer('consultation', $doc);
        }
        $nom = Str::slug($doc->nom).'-v'.$doc->version.'.'.pathinfo($doc->fichier, PATHINFO_EXTENSION);
        return Storage::disk('local')->response($doc->fichier, $nom, [
            'Content-Type' => $doc->mime ?: 'application/octet-stream',
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ], $r->boolean('telecharger') ? 'attachment' : 'inline');
    }

    /** Documents qui expirent dans les N jours (60 par défaut) ou déjà expirés, pour le périmètre. */
    public function echeances(Request $r)
    {
        $jours = min(max((int) $r->input('jours', 60), 1), 365);
        $docs = $this->visibles($r)->where('derniere', true)->whereNotNull('valide_jusqu_a')
            ->where('valide_jusqu_a', '<=', now()->addDays($jours)->toDateString())
            ->with('employe:id,matricule,nom,prenoms')->orderBy('valide_jusqu_a')->limit(200)->get();
        $auteurs = $this->auteurs($docs);
        return $docs->map(fn ($d) => $this->presenter($d, $auteurs) + ['employe' => $d->employe?->only(['id', 'matricule', 'nom', 'prenoms'])]);
    }

    // ---------------------------------------------------------------------

    private function ranger(UploadedFile $f): array
    {
        $ext = strtolower($f->getClientOriginalExtension() ?: $f->extension() ?: 'bin');
        $chemin = $f->storeAs('documents/'.EntrepriseContext::id(), Str::uuid7().'.'.$ext, 'local');
        abort_unless($chemin, 500, 'stockage_impossible');
        return [
            'fichier' => $chemin,
            'nom_origine' => mb_substr($f->getClientOriginalName(), 0, 190),
            'mime' => $f->getMimeType(),
            'taille' => $f->getSize(),
        ];
    }

    private function presenter(Document $d, array $auteurs): array
    {
        $jours = $d->valide_jusqu_a ? (int) now()->startOfDay()->diffInDays($d->valide_jusqu_a, false) : null;
        return [
            'id' => $d->id, 'employe_id' => $d->employe_id, 'groupe_id' => $d->groupe_id, 'version' => $d->version,
            'derniere' => $d->derniere, 'dossier' => $d->dossier, 'nom' => $d->nom, 'nom_origine' => $d->nom_origine,
            'mime' => $d->mime, 'taille' => $d->taille, 'extension' => strtolower(pathinfo($d->fichier, PATHINFO_EXTENSION)),
            'valide_jusqu_a' => $d->valide_jusqu_a?->toDateString(), 'jours_restants' => $jours,
            'confidentiel' => $d->confidentiel, 'ajoute_par' => $auteurs[$d->ajoute_par] ?? null,
            'created_at' => $d->created_at?->toIso8601String(),
        ];
    }

    /** Nom affiché de l'auteur : l'employé lié au compte, sinon l'e-mail. */
    private function auteurs($docs): array
    {
        $ids = $docs->pluck('ajoute_par')->filter()->unique()->all();
        if (! $ids) {
            return [];
        }
        $users = Utilisateur::withoutGlobalScopes()->whereIn('id', $ids)->get(['id', 'email', 'employe_id']);
        $emps = Employe::whereIn('id', $users->pluck('employe_id')->filter())->get(['id', 'nom', 'prenoms'])->keyBy('id');
        return $users->mapWithKeys(function ($u) use ($emps) {
            $e = $emps[$u->employe_id] ?? null;
            return [$u->id => $e ? trim($e->prenoms.' '.$e->nom) : $u->email];
        })->all();
    }

    private function voitRestreints(Request $r, string $employeId): bool
    {
        $u = $r->user();
        return $u->employe_id === $employeId || Droits::peut($u, Modules::DOCUMENTS, 'validation');
    }

    private function visibles(Request $r): Builder
    {
        $u = $r->user();
        $q = Document::query();
        $ids = Perimetre::employeIds($u, Modules::DOCUMENTS);
        if ($ids !== null) {
            $q->whereIn('documents.employe_id', $ids);
        }
        if (! Droits::peut($u, Modules::DOCUMENTS, 'validation')) {
            $q->where(fn ($w) => $w->where('confidentiel', false)->orWhere('employe_id', $u->employe_id ?? ''));
        }
        return $q;
    }

    private function employeVisible(Request $r, string $employeId): Employe
    {
        $ids = Perimetre::employeIds($r->user(), Modules::DOCUMENTS);
        abort_if($ids !== null && ! in_array($employeId, $ids, true), 404);
        return Employe::findOrFail($employeId);
    }
}
