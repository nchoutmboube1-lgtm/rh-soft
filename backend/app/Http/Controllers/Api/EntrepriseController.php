<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Entreprise;
use App\Models\Role;
use App\Models\Utilisateur;
use App\Support\EntrepriseContext;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rules\Password;

/** Réservé au super-administrateur éditeur : crée une entreprise et son administrateur. */
class EntrepriseController extends Controller
{
    public function index(Request $r)
    {
        abort_unless($r->user()->entreprise_id === null, 403, 'acces_refuse');
        $nb = fn (string $table) => DB::table($table)->whereNull('deleted_at')->selectRaw('entreprise_id, count(*) n')->groupBy('entreprise_id')->pluck('n', 'entreprise_id');
        [$employes, $utilisateurs] = [$nb('employes'), $nb('utilisateurs')];
        return Entreprise::orderBy('raison_sociale')->get()->map(fn ($e) => $e->toArray() + [
            'nb_employes' => (int) ($employes[$e->id] ?? 0), 'nb_utilisateurs' => (int) ($utilisateurs[$e->id] ?? 0),
        ]);
    }

    /** L'éditeur suspend, réactive ou corrige une entreprise. */
    public function modifier(Request $r, string $id)
    {
        abort_unless($r->user()->entreprise_id === null, 403, 'acces_refuse');
        $e = Entreprise::findOrFail($id);
        $d = $r->validate([
            'raison_sociale' => 'sometimes|required|string|max:200',
            'sigle' => 'sometimes|nullable|string|max:50',
            'statut' => 'sometimes|required|in:demo,actif,suspendu',
            'langue_defaut' => 'sometimes|required|in:fr,en,es',
            'theme' => ['sometimes', 'required', \Illuminate\Validation\Rule::in(ParametresController::THEMES)],
        ]);
        $e->update($d);
        return $e->fresh();
    }

    public function creer(Request $r)
    {
        abort_unless($r->user()->entreprise_id === null, 403, 'acces_refuse');

        $d = $r->validate([
            'code' => 'required|alpha_dash|max:40|unique:entreprises,code',
            'raison_sociale' => 'required|string|max:200',
            'sigle' => 'nullable|string|max:50',
            'pays_code' => ['required', \Illuminate\Validation\Rule::in(array_keys(array_filter(config('pays'), fn ($p) => $p['disponible'])))],
            'devise' => 'nullable|alpha|size:3',
            'langue_defaut' => 'required|in:fr,en,es',
            'theme' => ['nullable', \Illuminate\Validation\Rule::in(ParametresController::THEMES)],
            'adresse' => 'nullable|string|max:500',
            'admin_email' => 'required|email',
            'admin_mot_de_passe' => ['required', Password::min(12)->letters()->numbers()],
        ]);

        return DB::transaction(function () use ($d) {
            $e = Entreprise::create([
                'code' => strtolower($d['code']),
                'raison_sociale' => $d['raison_sociale'],
                'sigle' => $d['sigle'] ?? null,
                'pays_code' => strtoupper($d['pays_code']),
                'devise' => strtoupper($d['devise'] ?? config('pays.'.strtoupper($d['pays_code']).'.devise')),
                'adresse' => $d['adresse'] ?? null,
                'langue_defaut' => $d['langue_defaut'],
                'theme' => $d['theme'] ?? 'corporate',
            ]);
            EntrepriseContext::runAs($e->id, function () use ($e, $d) {
                $admin = Utilisateur::create([
                    'email' => $d['admin_email'],
                    'mot_de_passe' => $d['admin_mot_de_passe'],
                    'langue' => $d['langue_defaut'],
                ]);
                $admin->roles()->attach(Role::where('code', 'administrateur')->whereNull('entreprise_id')->value('id'));
            });
            return response()->json($e, 201);
        });
    }
}
