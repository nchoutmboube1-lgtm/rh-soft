<?php

namespace App\Acces;

/** Modules sur lesquels un rôle reçoit un niveau et un périmètre. */
class Modules
{
    public const PARAMETRES = 'parametres';
    public const ORGANISATION = 'organisation';
    public const EMPLOYES = 'employes';
    public const REMUNERATION = 'remuneration'; // salaires et éléments de paie du contrat
    public const CV = 'cv';
    public const CONTRATS = 'contrats';
    public const DOCUMENTS = 'documents';
    public const ACCES = 'acces';
    public const AUDIT = 'audit';
    public const TEMPS = 'temps';
    public const CONGES = 'conges';
    public const PAIE = 'paie';
    public const RECRUTEMENT = 'recrutement';
    public const FORMATION = 'formation';
    public const EVALUATION = 'evaluation';
    public const RAPPORTS = 'rapports';

    public const TOUS = [
        self::PARAMETRES, self::ORGANISATION, self::EMPLOYES, self::REMUNERATION, self::CV,
        self::CONTRATS, self::DOCUMENTS, self::ACCES, self::AUDIT, self::TEMPS, self::CONGES, self::PAIE,
        self::RECRUTEMENT, self::FORMATION, self::EVALUATION, self::RAPPORTS,
    ];

    /** Ordre croissant : plus l'indice est grand, plus le droit est large. */
    public const NIVEAUX = ['aucun', 'lecture', 'ecriture', 'validation'];
    public const PERIMETRES = ['soi', 'equipe', 'direction', 'entreprise'];

    public static function rangNiveau(string $n): int
    {
        return array_search($n, self::NIVEAUX, true) ?: 0;
    }

    public static function rangPerimetre(string $p): int
    {
        return array_search($p, self::PERIMETRES, true) ?: 0;
    }
}
