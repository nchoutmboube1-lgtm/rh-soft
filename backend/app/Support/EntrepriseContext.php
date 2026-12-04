<?php

namespace App\Support;

/**
 * Entreprise courante de la requête. Une fois définie, tout modèle qui porte
 * `entreprise_id` est filtré automatiquement (voir BelongsToEntreprise).
 * Non définie : console, installation, super-administrateur éditeur.
 */
class EntrepriseContext
{
    private static ?string $id = null;

    public static function set(?string $id): void
    {
        self::$id = $id;
    }

    public static function id(): ?string
    {
        return self::$id;
    }

    public static function clear(): void
    {
        self::$id = null;
    }

    /** Exécute un traitement dans une entreprise donnée puis restaure le contexte précédent. */
    public static function runAs(?string $id, callable $fn): mixed
    {
        $previous = self::$id;
        self::$id = $id;
        try {
            return $fn();
        } finally {
            self::$id = $previous;
        }
    }
}
