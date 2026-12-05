<?php

/*
 * Règles de temps et de congés par pays. Valeurs du pack Cameroun d'après le Code du travail
 * (loi n° 92/007) : 1,5 jour ouvrable de congé par mois de service effectif, 40 h par semaine,
 * heures supplémentaires au-delà de 40 h. À faire valider par un juriste pour chaque client ;
 * une convention collective peut prévoir mieux.
 */
return [
    'pays' => [
        'CM' => [
            'jours_par_mois' => 1.5,
            'decompte' => 'ouvrables',            // lundi à samedi
            'anciennete' => ['tous_les_ans' => 5, 'jours' => 2],
            'heures_semaine' => 40,
            'heures_jour' => 8,
            'feries_fixes' => ['01-01' => 'nouvel_an', '02-11' => 'jeunesse', '05-01' => 'travail', '05-20' => 'fete_nationale', '08-15' => 'assomption', '12-25' => 'noel'],
            // Fêtes mobiles (sources : calendriers officiels publiés ; les dates des fêtes musulmanes sont confirmées chaque année par le gouvernement).
            'feries_mobiles' => [
                2026 => ['2026-03-20' => 'fin_ramadan', '2026-04-03' => 'vendredi_saint', '2026-05-14' => 'ascension', '2026-05-27' => 'tabaski', '2026-08-25' => 'mouloud'],
                2027 => ['2027-03-09' => 'fin_ramadan', '2027-03-26' => 'vendredi_saint', '2027-05-06' => 'ascension', '2027-05-16' => 'tabaski'],
            ],
        ],
    ],
    // Types de congé : décompté du solde annuel ou non ; justificatif attendu.
    'types_conge' => [
        'annuel' => ['solde' => true],
        'permission' => ['solde' => false, 'max_jours' => 10],
        'maladie' => ['solde' => false, 'justificatif' => true],
        'maternite' => ['solde' => false, 'justificatif' => true],
        'paternite' => ['solde' => false],
        'sans_solde' => ['solde' => false],
        'recuperation' => ['solde' => false],
    ],
    // Horaires proposés au planning.
    'horaires' => [
        'matin' => ['07:00', '15:00'],
        'soir' => ['13:00', '21:00'],
        'journee' => ['08:00', '17:00'],
        'formation' => ['08:00', '16:00'],
        'repos' => [null, null],
    ],
    // Circuits proposés à la création d'une entreprise (modifiables ensuite).
    'circuits' => [
        'conge' => [['type' => 'manager', 'delai_heures' => 48], ['type' => 'n2', 'jours_min' => 6, 'delai_heures' => 72], ['type' => 'role', 'role' => 'rh', 'delai_heures' => 24]],
        'feuille_temps' => [['type' => 'manager', 'delai_heures' => 48]],
        'heures_sup' => [['type' => 'manager', 'delai_heures' => 48], ['type' => 'role', 'role' => 'rh', 'delai_heures' => 24]],
    ],
    'seuil_absences_equipe' => 3,
];
