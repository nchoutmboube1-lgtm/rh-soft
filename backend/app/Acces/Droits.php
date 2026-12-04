<?php

namespace App\Acces;

use App\Models\Permission;
use App\Models\Utilisateur;

/** Calcule le droit effectif d'un utilisateur sur un module à partir de tous ses rôles. */
class Droits
{
    /** @return array{niveau:string, perimetre:string} */
    public static function pour(Utilisateur $user, string $module): array
    {
        $meilleur = ['niveau' => 'aucun', 'perimetre' => 'soi'];

        $perms = Permission::whereIn('role_id', $user->roles()->withoutGlobalScopes()->pluck('roles.id'))
            ->where('module', $module)->get();

        foreach ($perms as $p) {
            $plusFort = Modules::rangNiveau($p->niveau) > Modules::rangNiveau($meilleur['niveau']);
            $memeNiveauPlusLarge = $p->niveau === $meilleur['niveau']
                && Modules::rangPerimetre($p->perimetre) > Modules::rangPerimetre($meilleur['perimetre']);
            if ($plusFort || $memeNiveauPlusLarge) {
                $meilleur = ['niveau' => $p->niveau, 'perimetre' => $p->perimetre];
            }
        }

        return $meilleur;
    }

    public static function peut(Utilisateur $user, string $module, string $niveauMin): bool
    {
        return Modules::rangNiveau(self::pour($user, $module)['niveau']) >= Modules::rangNiveau($niveauMin);
    }

    /** Matrice complète : module => [niveau, perimetre] (envoyée au front pour masquer les écrans). */
    public static function matrice(Utilisateur $user): array
    {
        return collect(Modules::TOUS)->mapWithKeys(fn ($m) => [$m => self::pour($user, $m)])->all();
    }

    public static function deuxFacteursObligatoire(Utilisateur $user): bool
    {
        if (! config('rhsoft.deux_facteurs_obligatoire')) {
            return false; // pause temporaire (RHSOFT_2FA_OBLIGATOIRE=false), tests uniquement
        }
        return $user->roles()->withoutGlobalScopes()->whereIn('roles.code', RolesLivres::DEUX_FACTEURS_OBLIGATOIRE)->exists();
    }
}
