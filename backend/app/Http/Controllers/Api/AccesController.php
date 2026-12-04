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
        return Utilisateur::with(['roles' => fn ($q) => $q->withoutGlobalScopes()])->orderBy('email')->paginate(50);
    }

    public function creerUtilisateur(Request $r)
    {
        $d = $r->validate([
            'email' => ['required', 'email', Rule::unique('utilisateurs', 'email')->where('entreprise_id', EntrepriseContext::id())->whereNull('deleted_at')],
            'mot_de_passe' => ['required', Password::min(12)->letters()->numbers()],
            'langue' => 'nullable|in:fr,en,es',
            'employe_id' => 'nullable|uuid',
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
