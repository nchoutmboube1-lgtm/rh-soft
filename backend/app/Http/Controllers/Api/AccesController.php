<?php

namespace App\Http\Controllers\Api;

use App\Acces\Modules;
use App\Http\Controllers\Controller;
use App\Models\Permission;
use App\Models\Role;
use App\Models\Utilisateur;
use App\Support\EntrepriseContext;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;

/** Rôles, matrice de droits et comptes utilisateurs de l'entreprise courante. */
class AccesController extends Controller
{
    public function roles()
    {
        return Role::with('permissions')->orderBy('code')->get();
    }

    public function creerRole(Request $r)
    {
        $d = $r->validate([
            'code' => ['required', 'alpha_dash', 'max:50', Rule::unique('roles', 'code')->where('entreprise_id', EntrepriseContext::id())],
            'libelle' => 'required|array',
            'libelle.fr' => 'required|string',
        ]);
        $role = Role::create(['code' => $d['code'], 'libelle' => $d['libelle'], 'systeme' => false]);
        foreach (Modules::TOUS as $m) {
            Permission::create(['role_id' => $role->id, 'module' => $m, 'niveau' => 'aucun', 'perimetre' => 'soi']);
        }
        return response()->json($role->load('permissions'), 201);
    }

    public function modifierPermissions(Request $r, string $id)
    {
        $role = Role::findOrFail($id);
        abort_if($role->systeme, 403, 'role_livre_non_modifiable');

        $d = $r->validate([
            'permissions' => 'required|array',
            'permissions.*.module' => ['required', Rule::in(Modules::TOUS)],
            'permissions.*.niveau' => ['required', Rule::in(Modules::NIVEAUX)],
            'permissions.*.perimetre' => ['required', Rule::in(Modules::PERIMETRES)],
        ]);
        DB::transaction(function () use ($role, $d) {
            foreach ($d['permissions'] as $p) {
                Permission::updateOrCreate(
                    ['role_id' => $role->id, 'module' => $p['module']],
                    ['niveau' => $p['niveau'], 'perimetre' => $p['perimetre']],
                );
            }
        });
        return $role->load('permissions');
    }

    public function utilisateurs()
    {
        $page = Utilisateur::with(['roles' => fn ($q) => $q->withoutGlobalScopes()])->orderBy('email')->paginate(50);
        $noms = \App\Models\Employe::whereIn('id', $page->getCollection()->pluck('employe_id')->filter())->get(['id', 'nom', 'prenoms'])->keyBy('id');
        $page->getCollection()->transform(fn ($u) => $u->toArray() + [
            'employe' => ($e = $noms[$u->employe_id] ?? null) ? ['id' => $e->id, 'nom' => trim($e->prenoms.' '.$e->nom)] : null,
            'bloque' => $u->estBloque(),
        ]);
        return $page;
    }

    /** Active/désactive un compte, change sa langue ou la fiche employé liée. */
    public function modifierUtilisateur(Request $r, string $id)
    {
        $user = Utilisateur::findOrFail($id);
        $d = $r->validate([
            'actif' => 'sometimes|boolean',
            'langue' => 'sometimes|nullable|in:fr,en,es',
            'employe_id' => ['sometimes', 'nullable', 'uuid', Rule::exists('employes', 'id')->where('entreprise_id', EntrepriseContext::id())->whereNull('deleted_at')],
            'debloquer' => 'sometimes|boolean',
        ]);
        abort_if(($d['actif'] ?? true) === false && $user->id === $r->user()->id, 422, 'desactivation_soi_meme');
        if (! empty($d['debloquer'])) {
            $d['bloque_jusqu_a'] = null;
            $d['tentatives_echouees'] = 0;
        }
        unset($d['debloquer']);
        $user->forceFill($d)->save();
        if (($d['actif'] ?? true) === false) {
            $user->tokens()->delete(); // déconnexion immédiate
        }
        return $user->load(['roles' => fn ($q) => $q->withoutGlobalScopes()]);
    }

    /** Mot de passe provisoire fixé par l'administrateur ; la double authentification est remise à zéro si demandé. */
    public function reinitialiserMotDePasse(Request $r, string $id)
    {
        $user = Utilisateur::findOrFail($id);
        $d = $r->validate([
            'mot_de_passe' => ['required', Password::min(12)->letters()->numbers()],
            'reinitialiser_2fa' => 'sometimes|boolean',
        ]);
        $champs = ['mot_de_passe' => $d['mot_de_passe'], 'bloque_jusqu_a' => null, 'tentatives_echouees' => 0];
        if (! empty($d['reinitialiser_2fa'])) {
            $champs += ['deux_facteurs_actif' => false, 'deux_facteurs_secret' => null];
        }
        $user->forceFill($champs)->save();
        $user->tokens()->delete();
        return response()->noContent();
    }

    public function creerUtilisateur(Request $r)
    {
        $d = $r->validate([
            'email' => ['required', 'email', Rule::unique('utilisateurs', 'email')->where('entreprise_id', EntrepriseContext::id())->whereNull('deleted_at')],
            'mot_de_passe' => ['required', Password::min(12)->letters()->numbers()],
            'langue' => 'nullable|in:fr,en,es',
            'employe_id' => ['nullable', 'uuid', Rule::exists('employes', 'id')->where('entreprise_id', EntrepriseContext::id())->whereNull('deleted_at')],
            'roles' => 'required|array|min:1',
            'roles.*' => 'uuid',
        ]);
        $roles = Role::whereIn('id', $d['roles'])->get();
        abort_if($roles->count() !== count(array_unique($d['roles'])), 422, 'role_inconnu');
        // Seul le super-administrateur éditeur peut donner ce rôle.
        abort_if($roles->contains('code', 'super_admin') && $r->user()->entreprise_id !== null, 403, 'acces_refuse');

        $user = DB::transaction(function () use ($d, $roles) {
            $u = Utilisateur::create(collect($d)->only(['email', 'mot_de_passe', 'langue', 'employe_id'])->all());
            $u->roles()->attach($roles->pluck('id'));
            return $u;
        });
        return response()->json($user->load(['roles' => fn ($q) => $q->withoutGlobalScopes()]), 201);
    }

    public function changerRoles(Request $r, string $id)
    {
        $d = $r->validate(['roles' => 'required|array|min:1', 'roles.*' => 'uuid']);
        $user = Utilisateur::findOrFail($id);
        $roles = Role::whereIn('id', $d['roles'])->get();
        abort_if($roles->count() !== count(array_unique($d['roles'])), 422, 'role_inconnu');
        abort_if($roles->contains('code', 'super_admin') && $r->user()->entreprise_id !== null, 403, 'acces_refuse');
        $user->roles()->sync($roles->pluck('id'));
        return $user->load(['roles' => fn ($q) => $q->withoutGlobalScopes()]);
    }
}
