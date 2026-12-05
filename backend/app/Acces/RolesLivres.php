<?php

namespace App\Acces;

use App\Acces\Modules as M;

/** Les six rôles livrés et leur matrice par défaut : module => [niveau, périmètre]. */
class RolesLivres
{
    /** Rôles pour lesquels la double authentification est obligatoire. */
    public const DEUX_FACTEURS_OBLIGATOIRE = ['super_admin', 'administrateur', 'rh', 'paie'];

    public static function definitions(): array
    {
        $tout = fn (string $niveau, string $perimetre = 'entreprise') => array_fill_keys(M::TOUS, [$niveau, $perimetre]);

        return [
            'super_admin' => [
                'libelle' => ['fr' => 'Super-administrateur', 'en' => 'Super administrator', 'es' => 'Superadministrador'],
                'permissions' => $tout('validation'),
            ],
            'administrateur' => [
                'libelle' => ['fr' => 'Administrateur', 'en' => 'Administrator', 'es' => 'Administrador'],
                'permissions' => $tout('validation'),
            ],
            'rh' => [
                'libelle' => ['fr' => 'Responsable RH', 'en' => 'HR manager', 'es' => 'Responsable de RR. HH.'],
                'permissions' => [
                    M::PARAMETRES => ['lecture', 'entreprise'],
                    M::ORGANISATION => ['ecriture', 'entreprise'],
                    M::EMPLOYES => ['ecriture', 'entreprise'],
                    M::REMUNERATION => ['lecture', 'entreprise'],
                    M::CV => ['ecriture', 'entreprise'],
                    M::CONTRATS => ['validation', 'entreprise'],
                    M::DOCUMENTS => ['ecriture', 'entreprise'],
                    M::ACCES => ['aucun', 'entreprise'],
                    M::AUDIT => ['lecture', 'entreprise'],
                    M::TEMPS => ['validation', 'entreprise'],
                    M::CONGES => ['validation', 'entreprise'],
                    M::PAIE => ['aucun', 'entreprise'],
                    M::RECRUTEMENT => ['validation', 'entreprise'],
                    M::FORMATION => ['validation', 'entreprise'],
                    M::EVALUATION => ['validation', 'entreprise'],
                    M::RAPPORTS => ['lecture', 'entreprise'],
                ],
            ],
            'paie' => [
                'libelle' => ['fr' => 'Gestionnaire paie', 'en' => 'Payroll officer', 'es' => 'Gestor de nómina'],
                'permissions' => [
                    M::ORGANISATION => ['lecture', 'entreprise'],
                    M::EMPLOYES => ['lecture', 'entreprise'],
                    M::REMUNERATION => ['ecriture', 'entreprise'],
                    M::CONTRATS => ['lecture', 'entreprise'],
                    M::TEMPS => ['lecture', 'entreprise'],
                    M::CONGES => ['lecture', 'entreprise'],
                    M::PAIE => ['validation', 'entreprise'],
                    M::RAPPORTS => ['lecture', 'entreprise'],
                ],
            ],
            'manager' => [
                'libelle' => ['fr' => 'Manager', 'en' => 'Manager', 'es' => 'Gerente'],
                // jamais de salaires : aucun droit sur REMUNERATION
                'permissions' => [
                    M::ORGANISATION => ['lecture', 'entreprise'],
                    M::EMPLOYES => ['lecture', 'equipe'],
                    M::CV => ['lecture', 'equipe'],
                    M::TEMPS => ['validation', 'equipe'],
                    M::CONGES => ['validation', 'equipe'],
                    M::RECRUTEMENT => ['lecture', 'entreprise'],
                    M::FORMATION => ['lecture', 'equipe'],
                    M::EVALUATION => ['validation', 'equipe'],
                    M::RAPPORTS => ['lecture', 'equipe'],
                ],
            ],
            'employe' => [
                'libelle' => ['fr' => 'Employé', 'en' => 'Employee', 'es' => 'Empleado'],
                'permissions' => [
                    M::EMPLOYES => ['lecture', 'soi'],
                    M::CV => ['ecriture', 'soi'],
                    M::CONTRATS => ['lecture', 'soi'],
                    M::DOCUMENTS => ['lecture', 'soi'],
                    M::TEMPS => ['ecriture', 'soi'],
                    M::CONGES => ['ecriture', 'soi'],
                    M::FORMATION => ['lecture', 'soi'],
                    M::EVALUATION => ['ecriture', 'soi'],
                ],
            ],
        ];
    }
}
