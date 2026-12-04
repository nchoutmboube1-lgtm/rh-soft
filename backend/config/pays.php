<?php

/*
 * Pays proposés à l'installation. « disponible » = un pack de paie existe et est testé.
 * Les autres apparaissent à titre indicatif (pack à venir). Voir packs/ pour les règles de paie.
 */
return [
    'CM' => ['nom' => ['fr' => 'Cameroun', 'en' => 'Cameroon', 'es' => 'Camerún'], 'devise' => 'XAF', 'pack' => '2026.1', 'disponible' => true,
        'cotisations' => 'CNPS, Crédit Foncier, FNE', 'impots' => 'IRPP, CAC, RAV, TDL', 'declarations' => 'DIPE, état CNPS, fichier de virement'],
    'SN' => ['nom' => ['fr' => 'Sénégal', 'en' => 'Senegal', 'es' => 'Senegal'], 'devise' => 'XOF', 'pack' => null, 'disponible' => false],
    'CI' => ['nom' => ['fr' => "Côte d'Ivoire", 'en' => "Côte d'Ivoire", 'es' => 'Costa de Marfil'], 'devise' => 'XOF', 'pack' => null, 'disponible' => false],
    'GA' => ['nom' => ['fr' => 'Gabon', 'en' => 'Gabon', 'es' => 'Gabón'], 'devise' => 'XAF', 'pack' => null, 'disponible' => false],
];
