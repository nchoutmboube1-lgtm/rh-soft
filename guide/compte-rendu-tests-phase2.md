# Compte rendu de tests — Phase 2 « socle et personnel »

Date : 4 décembre 2026 · Site testé : https://rh-soft.paysafe.dev · Version : livraisons 1 à 5

## 1. Résumé

| Niveau de test | Lieu | Résultat |
|---|---|---|
| Tests automatiques du code (PHPUnit) | MySQL 8.0.46 local | **43/43** réussis (190 vérifications) |
| Scénarios API de bout en bout (11 groupes) | Local | **47/47** |
| Scénarios API de bout en bout | **Site en ligne** | **47/47** (avec 2 adaptations liées à l'hébergeur, voir §4) |
| Scénarios dans le navigateur (Chromium) | Local | **23/23** |
| Scénarios dans le navigateur | **Site en ligne** | **23/23** |

Les tests ont aussi révélé **7 défauts réels**, tous corrigés (voir §3).

## 2. Ce qui a été testé (et réussi)

1. **Disponibilité et sécurité de base** : API qui répond, route protégée sans jeton ou avec faux jeton refusée (401), journal d'audit non modifiable via l'API, dossier de l'application et fichier `.env` interdits d'accès depuis Internet (403).
2. **Connexion et 2FA** : 2FA obligatoire pour super-admin, administrateur, RH et paie (jeton restreint avant configuration), code erroné refusé, mauvais mot de passe sans révéler l'existence du compte.
3. **Entreprises et séparation** : création d'entreprise avec son administrateur, code en double et mot de passe trop court refusés, un administrateur ne peut pas s'attribuer le rôle super-administrateur.
4. **Organigramme et référentiels** : arborescence direction › département › service, historique des unités, établissements avec n° CNPS, emplois, refus d'une référence vers une autre entreprise.
5. **Employés, rôles et périmètres** : le manager voit son équipe (directe et indirecte) ; l'employé ne voit que lui-même ; données sensibles (CNPS, NIU, RIB) masquées au manager et visibles au RH et à l'employé concerné ; écritures refusées à l'employé et au manager ; recherche, filtre de statut et injection SQL sans effet.
6. **Isolation entre entreprises** : aucune lecture ni écriture croisée (404/403), y compris pour les contrats.
7. **Contrats** : création, activation, avenants (salaire), clôture, alertes de fin de contrat, parcours de l'employé (embauche, mutation, promotion).
8. **Journal d'audit** : actions tracées, secrets masqués, filtre par action, aucune modification possible.
9. **Blocage de compte** : 3 échecs → blocage 15 min (423) — testé en automatique.
10. **Déconnexion** : jeton révoqué, session expirée → retour à la connexion.
11. **Volume** : 250 employés créés, liste de 50 en **86 ms** en local et **284 ms** en ligne ; recherche 34 ms / 244 ms ; vue manager 29 ms / 242 ms (objectif : moins de 2 s).
12. **Interface** (navigateur) : connexion FR par défaut, bascule FR/EN/ES (persistante après rechargement), identifiants invalides, connexion super-admin avec 2FA, entreprises (création et liste), choix d'entreprise, organigramme (création d'une unité), établissements et emplois, employés (liste paginée, recherche, création, fiche), contrat CDI + activation + avenant, parcours, alertes, rôles et accès (6 rôles livrés, création d'un utilisateur), journal d'audit, 3 thèmes × clair/sombre (6 rendus distincts, conservés après rechargement), mobile 375 px sans défilement horizontal, déconnexion, jeton invalide, aucune erreur JavaScript en console.

Captures d'écran : `guide/captures/` (6 thèmes, vue mobile).

## 3. Défauts trouvés par les tests et corrigés

1. **Fuite entre entreprises** : un super-administrateur sans entreprise choisie recevait les données de toutes les entreprises → erreur 400 `entreprise_requise`.
2. **Erreur 500** à la création d'un utilisateur ou d'un rôle en double par le super-admin agissant dans une entreprise → règle d'unicité corrigée (422 propre).
3. **Erreur 500** à la création d'une unité avec un code déjà utilisé à la même date → validation 422 `code_unite_deja_utilise` (messages FR/EN/ES).
4. Erreurs de connexion normales journalisées comme « ERROR » → ne polluent plus le journal.
5. Le choix d'entreprise du super-admin se perdait au rechargement de la page → conservé pour l'onglet.
6. Message générique quand trop de tentatives (HTTP 429) → message dédié FR/EN/ES.
7. Adresse IP vue derrière le CDN de l'hébergeur (limitation de tentatives par IP faussée) → proxys de confiance configurés. Plus un débordement horizontal de l'organigramme sur mobile (corrigé).

## 4. Écarts constatés sur l'hébergeur (non bloquants, à connaître)

- **Pare-feu Hostinger** : la requête de recherche contenant `' OR 1=1 --` est bloquée en 403 avant d'atteindre l'application. En local, l'application l'ignore sans effet ; le test en ligne accepte donc 200 ou 403.
- **Connexion MySQL refusée par moments** : sous 10 requêtes simultanées, une requête sur ~250 reçoit une erreur 500 (`SQLSTATE[HY000] [2002] Operation not permitted`, limite de connexions de l'offre mutualisée). Avec 2 requêtes simultanées, 250 créations passent sans erreur. À traiter en passant au VPS ou avec un nouvel essai automatique côté application.
- **Journal d'audit « append-only »** : garanti au niveau application ; au niveau base, prouvé en local avec un utilisateur MySQL sans UPDATE/DELETE, mais non vérifié sur Hostinger (privilèges par table probablement non modifiables en mutualisé).
- Les tests locaux tournent sur MySQL 8.0.46 ; la version exacte de MySQL chez Hostinger n'a pas été comparée.

## 5. Non testé / non construit

- Import Excel de 250 employés avec rapport ligne par ligne (livraison 6).
- CV, documents joints, changement de mot de passe, authentification par cookie de session pour le web.
- Expiration d'inactivité de 30 min et déblocage après 15 min : couverts uniquement par les tests automatiques, pas en ligne.
- Contrats PDF, audit d'accessibilité, revue des en-têtes de sécurité (CSP, HSTS), application mobile.
- Tests de charge avec nombreux utilisateurs simultanés.

## 6. Données laissées en ligne

- Entreprises de test « TEST E2E … » (suffixes v1, v2, v3) et leurs employés : à supprimer avant une vraie exploitation.
- Entreprise fictive **Littoral Logistique SARL (Douala)**, code `littoral` : 17 employés, 5 comptes d'accès (fichier `access-user.txt` à la racine de `rh-soft`). Un compte administrateur initial `admin@littoral-logistique.cm`, créé lors d'un premier essai, a un mot de passe inconnu et n'est pas utilisable ; utiliser `administrateur@…`.
- Le compte de test du super-administrateur (`e2e-live@…`) est désactivé ; le compte éditeur réel n'a jamais été utilisé par les tests.
- Tâche planifiée permanente `schedule:run` (chaque minute) en place ; les tâches temporaires ont été supprimées.

## 7. Pause temporaire de la 2FA (4 décembre 2026)

À la demande du client, la 2FA obligatoire est **suspendue sur le site en ligne** pendant les tests : variable `RHSOFT_2FA_OBLIGATOIRE=false` dans `app-rhsoft/.env` (config `config/rhsoft.php`, valeur par défaut `true`). Les 5 comptes de démonstration se connectent directement. Un compte qui aurait déjà activé sa 2FA continuerait à la fournir.

**À faire avant tout usage réel : remettre `RHSOFT_2FA_OBLIGATOIRE=true` (ou supprimer la ligne).** Couvert par le test automatique `Pause2faTest`.
