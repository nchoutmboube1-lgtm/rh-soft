<?php

/*
 * Pack de paie Cameroun, version 2026.1 (règles en vigueur au 1er janvier 2026).
 * Sources : CGI 2026 (IRPP, CAC), CNPS (pension 4,2 % + 4,2 % plafonnée à 750 000 FCFA, AF 7 %, AT 1,75 à 5 %),
 * Crédit Foncier (1 % / 1,5 %), FNE (1 %), RAV et TDL par barème. Les barèmes RAV et TDL sont paramétrables
 * et doivent être confirmés par l'expert-comptable avant la première paie réelle.
 *
 * Rubriques : code unique ; « verrouille » = rubrique légale, formule non modifiable par l'entreprise.
 * Variables disponibles dans les formules : voir App\Paie\Moteur::variablesDisponibles().
 */
$l = fn ($fr, $en, $es) => ['fr' => $fr, 'en' => $en, 'es' => $es];

return [
    'version' => '2026.1',
    'date_effet' => '2026-01-01',
    'devise' => 'XAF',
    'parametres' => [
        'PLAFOND_CNPS' => 750000,
        'SMIG' => 60000,
        'TAUX_AT' => 0.0175,          // groupe A ; 0,025 (B) ou 0,05 (C) selon l'activité
        'TAUX_AF' => 0.07,            // 0,0565 agriculture, 0,037 enseignement privé
        'HEURES_MOIS' => 173.33,
        'JOURS_OUVRABLES_MOIS' => 26,
    ],
    'parametres_modifiables' => ['TAUX_AT', 'TAUX_AF'],
    'baremes' => [
        // IRPP : barème annuel progressif sur le revenu net imposable
        'irpp' => [[2000000, 0.10], [3000000, 0.15], [5000000, 0.25], [null, 0.35]],
        // Redevance audiovisuelle : montant mensuel selon le salaire brut taxable
        'rav' => [[50000, 0], [100000, 750], [200000, 1950], [300000, 3250], [400000, 4550], [500000, 5850],
            [600000, 6500], [700000, 7800], [800000, 9100], [900000, 10400], [1000000, 11700], [null, 13000]],
        // Taxe de développement local : montant mensuel selon le salaire de base
        'tdl' => [[62000, 0], [75000, 250], [100000, 500], [125000, 750], [150000, 1000], [200000, 1250],
            [250000, 1500], [300000, 2000], [null, 2500]],
    ],
    'rubriques' => [
        // Gains
        ['code' => '1000', 'libelle' => $l('Salaire de base', 'Base salary', 'Salario base'), 'type' => 'gain', 'imposable' => true, 'cotisable' => true, 'mode' => 'formule', 'formule' => 'ARRONDI(SALAIRE_BASE * PRORATA)', 'ordre' => 100, 'verrouille' => true],
        ['code' => '1010', 'libelle' => $l("Prime d'ancienneté", 'Seniority bonus', 'Prima de antigüedad'), 'type' => 'gain', 'imposable' => true, 'cotisable' => true, 'mode' => 'formule', 'formule' => 'ARRONDI(BASE * TAUX)', 'base' => 'SALAIRE_BASE * PRORATA', 'taux' => 'SI(ANCIENNETE_ANS >= 2, ANCIENNETE_ANS * 0.02, 0)', 'unite' => '%', 'ordre' => 110, 'verrouille' => false],
        ['code' => '1200', 'libelle' => $l('Indemnité de logement', 'Housing allowance', 'Subsidio de vivienda'), 'type' => 'gain', 'imposable' => true, 'cotisable' => true, 'mode' => 'fixe', 'formule' => null, 'ordre' => 200, 'verrouille' => false],
        ['code' => '1300', 'libelle' => $l('Indemnité de transport', 'Transport allowance', 'Subsidio de transporte'), 'type' => 'gain', 'imposable' => false, 'cotisable' => false, 'mode' => 'fixe', 'formule' => null, 'ordre' => 300, 'verrouille' => false],
        ['code' => '1400', 'libelle' => $l('Prime de rendement', 'Performance bonus', 'Prima de rendimiento'), 'type' => 'gain', 'imposable' => true, 'cotisable' => true, 'mode' => 'variable', 'formule' => null, 'ordre' => 400, 'verrouille' => false],
        ['code' => '1500', 'libelle' => $l('Avance sur allocation de congé', 'Leave allowance advance', 'Anticipo de asignación de vacaciones'), 'type' => 'gain', 'imposable' => true, 'cotisable' => true, 'mode' => 'variable', 'formule' => 'ARRONDI(SALAIRE_MOYEN_JOUR * QUANTITE)', 'taux' => 'QUANTITE', 'unite' => 'j', 'ordre' => 500, 'verrouille' => false],
        ['code' => '1600', 'libelle' => $l('Heures supplémentaires', 'Overtime', 'Horas extraordinarias'), 'type' => 'gain', 'imposable' => true, 'cotisable' => true, 'mode' => 'formule', 'formule' => 'ARRONDI(BASE * (HS_120 * 1.2 + HS_130 * 1.3 + HS_140 * 1.4))', 'base' => 'TAUX_HORAIRE', 'taux' => 'HS_120 + HS_130 + HS_140', 'unite' => 'h', 'ordre' => 600, 'verrouille' => false],
        // Retenues salariales
        ['code' => '3000', 'libelle' => $l('CNPS pension vieillesse', 'CNPS pension', 'CNPS pensión de vejez'), 'type' => 'retenue', 'imposable' => false, 'cotisable' => false, 'mode' => 'formule', 'formule' => 'ARRONDI(BASE * TAUX)', 'base' => 'MIN(BRUT_COTISABLE, PLAFOND_CNPS)', 'taux' => '0.042', 'unite' => '%', 'ordre' => 3000, 'verrouille' => true],
        ['code' => '3100', 'libelle' => $l('Crédit Foncier salarial', 'Housing fund (employee)', 'Crédito Inmobiliario (empleado)'), 'type' => 'retenue', 'imposable' => false, 'cotisable' => false, 'mode' => 'formule', 'formule' => 'ARRONDI(BASE * TAUX)', 'base' => 'BRUT_FISCAL', 'taux' => '0.01', 'unite' => '%', 'ordre' => 3100, 'verrouille' => true],
        ['code' => '3200', 'libelle' => $l('IRPP', 'Personal income tax (IRPP)', 'Impuesto sobre la renta (IRPP)'), 'type' => 'retenue', 'imposable' => false, 'cotisable' => false, 'mode' => 'formule', 'formule' => "SI(BRUT_FISCAL < 62000, 0, ARRONDI(BAREME_PROGRESSIF('irpp', MAX(0, ARRONDI_INF(BRUT_FISCAL * 12 * 0.7 - R3000 * 12 - 500000, 1000))) / 12))", 'base' => 'BRUT_FISCAL', 'unite' => 'bareme', 'ordre' => 3200, 'verrouille' => true],
        ['code' => '3210', 'libelle' => $l('Centimes additionnels communaux', 'Council surcharge (CAC)', 'Recargo municipal (CAC)'), 'type' => 'retenue', 'imposable' => false, 'cotisable' => false, 'mode' => 'formule', 'formule' => 'ARRONDI(BASE * TAUX)', 'base' => 'R3200', 'taux' => '0.1', 'unite' => '%', 'ordre' => 3210, 'verrouille' => true],
        ['code' => '3300', 'libelle' => $l('Redevance audiovisuelle', 'Broadcasting fee (RAV)', 'Canon audiovisual'), 'type' => 'retenue', 'imposable' => false, 'cotisable' => false, 'mode' => 'formule', 'formule' => "BAREME('rav', BRUT_FISCAL)", 'ordre' => 3300, 'verrouille' => true],
        ['code' => '3400', 'libelle' => $l('Taxe de développement local', 'Local development tax', 'Impuesto de desarrollo local'), 'type' => 'retenue', 'imposable' => false, 'cotisable' => false, 'mode' => 'formule', 'formule' => "BAREME('tdl', SALAIRE_BASE)", 'ordre' => 3400, 'verrouille' => true],
        ['code' => '3900', 'libelle' => $l('Avance sur salaire', 'Salary advance', 'Anticipo de salario'), 'type' => 'retenue', 'imposable' => false, 'cotisable' => false, 'mode' => 'variable', 'formule' => null, 'ordre' => 3900, 'verrouille' => false],
        // Charges patronales
        ['code' => '5000', 'libelle' => $l('CNPS allocations familiales', 'CNPS family allowances', 'CNPS prestaciones familiares'), 'type' => 'patronale', 'imposable' => false, 'cotisable' => false, 'mode' => 'formule', 'formule' => 'ARRONDI(BASE * TAUX)', 'base' => 'MIN(BRUT_COTISABLE, PLAFOND_CNPS)', 'taux' => 'TAUX_AF', 'unite' => '%', 'ordre' => 5000, 'verrouille' => true],
        ['code' => '5010', 'libelle' => $l('CNPS pension vieillesse (employeur)', 'CNPS pension (employer)', 'CNPS pensión (empleador)'), 'type' => 'patronale', 'imposable' => false, 'cotisable' => false, 'mode' => 'formule', 'formule' => 'ARRONDI(BASE * TAUX)', 'base' => 'MIN(BRUT_COTISABLE, PLAFOND_CNPS)', 'taux' => '0.042', 'unite' => '%', 'ordre' => 5010, 'verrouille' => true],
        ['code' => '5020', 'libelle' => $l('CNPS accidents du travail', 'CNPS work accidents', 'CNPS accidentes de trabajo'), 'type' => 'patronale', 'imposable' => false, 'cotisable' => false, 'mode' => 'formule', 'formule' => 'ARRONDI(BASE * TAUX)', 'base' => 'BRUT_COTISABLE', 'taux' => 'TAUX_AT', 'unite' => '%', 'ordre' => 5020, 'verrouille' => true],
        ['code' => '5100', 'libelle' => $l('Crédit Foncier patronal', 'Housing fund (employer)', 'Crédito Inmobiliario (empleador)'), 'type' => 'patronale', 'imposable' => false, 'cotisable' => false, 'mode' => 'formule', 'formule' => 'ARRONDI(BASE * TAUX)', 'base' => 'BRUT_FISCAL', 'taux' => '0.015', 'unite' => '%', 'ordre' => 5100, 'verrouille' => true],
        ['code' => '5200', 'libelle' => $l("Fonds national de l'emploi", 'National Employment Fund', 'Fondo Nacional de Empleo'), 'type' => 'patronale', 'imposable' => false, 'cotisable' => false, 'mode' => 'formule', 'formule' => 'ARRONDI(BASE * TAUX)', 'base' => 'BRUT_FISCAL', 'taux' => '0.01', 'unite' => '%', 'ordre' => 5200, 'verrouille' => true],
    ],
];
