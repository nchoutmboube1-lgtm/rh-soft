<?php

namespace Database\Seeders;

use App\Acces\Modules;
use App\Acces\RolesLivres;
use App\Models\Permission;
use App\Models\Role;
use Illuminate\Database\Seeder;

/** Crée (ou met à jour) les six rôles livrés, communs à toutes les entreprises. */
class RolesLivresSeeder extends Seeder
{
    public function run(): void
    {
        foreach (RolesLivres::definitions() as $code => $def) {
            $role = Role::withoutGlobalScopes()->firstOrCreate(
                ['entreprise_id' => null, 'code' => $code],
                ['libelle' => $def['libelle'], 'systeme' => true],
            );
            foreach (Modules::TOUS as $module) {
                [$niveau, $perimetre] = $def['permissions'][$module] ?? ['aucun', 'soi'];
                Permission::updateOrCreate(
                    ['role_id' => $role->id, 'module' => $module],
                    ['niveau' => $niveau, 'perimetre' => $perimetre],
                );
            }
        }
    }
}
