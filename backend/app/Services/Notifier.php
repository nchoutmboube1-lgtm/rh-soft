<?php

namespace App\Services;

use App\Models\Notification;
use App\Models\Utilisateur;
use App\Support\EntrepriseContext;

/**
 * Notifications dans l'application. Les préférences de chaque utilisateur (canal appli par catégorie)
 * sont respectées ; les canaux e-mail et SMS sont enregistrés mais pas encore envoyés.
 */
class Notifier
{
    public const CATEGORIES = ['validations', 'echeances', 'paie', 'reponses', 'systeme'];

    public static function preferences(Utilisateur $u): array
    {
        $defaut = array_fill_keys(self::CATEGORIES, ['appli' => true, 'email' => false, 'sms' => false]);
        return array_replace_recursive($defaut, (array) ($u->preferences_notif ?? []));
    }

    /** @param array<string> $utilisateurIds */
    public static function envoyer(array $utilisateurIds, string $categorie, string $cle, array $params = [], ?string $lien = null): void
    {
        $ids = array_values(array_unique(array_filter($utilisateurIds)));
        if (! $ids) {
            return;
        }
        $users = Utilisateur::withoutGlobalScopes()->whereIn('id', $ids)->get(['id', 'preferences_notif']);
        foreach ($users as $u) {
            if (! (self::preferences($u)[$categorie]['appli'] ?? true)) {
                continue;
            }
            Notification::create([
                'entreprise_id' => EntrepriseContext::id(), 'utilisateur_id' => $u->id, 'categorie' => $categorie,
                'cle' => $cle, 'params' => $params, 'lien' => $lien, 'created_at' => now(),
            ]);
        }
    }
}
