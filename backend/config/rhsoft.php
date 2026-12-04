<?php

return [
    /*
     * Double authentification obligatoire pour super_admin, administrateur, rh, paie.
     * true (défaut, production) ; false = PAUSE TEMPORAIRE pour les phases de test uniquement.
     * Un compte qui a déjà activé sa 2FA continue à la fournir. À remettre à true avant tout usage réel.
     */
    'deux_facteurs_obligatoire' => (bool) env('RHSOFT_2FA_OBLIGATOIRE', true),
];
