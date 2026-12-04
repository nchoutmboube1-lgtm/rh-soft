<?php

namespace App\Acces;

use App\Models\Employe;
use App\Models\UniteOrg;
use App\Models\Utilisateur;

/**
 * Traduit le périmètre d'un droit (entreprise, direction, équipe, soi) en liste d'employés visibles.
 * Retourne null quand tout l'entreprise est visible.
 */
class Perimetre
{
    /** @return array<string>|null */
    public static function employeIds(Utilisateur $user, string $module): ?array
    {
        $perimetre = Droits::pour($user, $module)['perimetre'];
        if ($perimetre === 'entreprise') {
            return null;
        }
        $moi = $user->employe_id;
        if (! $moi) {
            return [];
        }

        return match ($perimetre) {
            'soi' => [$moi],
            'equipe' => array_merge([$moi], self::subordonnes($moi)),
            'direction' => self::employesDeLaDirection($moi),
            default => [],
        };
    }

    /** Subordonnés directs et indirects (chaîne des managers). */
    private static function subordonnes(string $managerId): array
    {
        $tous = [];
        $frontiere = [$managerId];
        while ($frontiere) {
            $enfants = Employe::whereIn('manager_id', $frontiere)->pluck('id')->diff($tous)->diff([$managerId])->all();
            $tous = array_merge($tous, $enfants);
            $frontiere = $enfants;
        }
        return $tous;
    }

    private static function employesDeLaDirection(string $employeId): array
    {
        $unite = Employe::where('id', $employeId)->value('unite_org_id');
        if (! $unite) {
            return [$employeId];
        }
        $unites = [$unite];
        $frontiere = [$unite];
        while ($frontiere) {
            $enfants = UniteOrg::whereIn('parent_id', $frontiere)->pluck('id')->diff($unites)->all();
            $unites = array_merge($unites, $enfants);
            $frontiere = $enfants;
        }
        return array_values(array_unique(array_merge([$employeId], Employe::whereIn('unite_org_id', $unites)->pluck('id')->all())));
    }
}
