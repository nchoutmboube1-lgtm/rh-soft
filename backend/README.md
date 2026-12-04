# RH Soft : API (Laravel 13)

API REST versionnée (`/api/v1`). MySQL 8 ; doit tourner sur l'hébergement Business Hostinger (pas de Docker, Redis ni Keycloak).

## Installation locale

```bash
composer install
cp .env.example .env      # puis renseigner DB_DATABASE, DB_USERNAME, DB_PASSWORD
php artisan key:generate
php artisan migrate
php artisan test
```

## Principes déjà en place (livraison 1)

- **Clés UUID v7** générées par l'application (`HasUuid`).
- **Séparation des clients** : `BelongsToEntreprise` ajoute un filtre global sur `entreprise_id` et force la valeur à la création. L'entreprise courante vient de `App\Support\EntrepriseContext` (posée par le middleware d'authentification en livraison 2).
- **Journal d'audit** : `Audite` journalise création, modification et suppression avec l'avant et l'après ; les secrets sont masqués. `JournalAudit` refuse toute modification ou suppression. En production, l'utilisateur MySQL de l'application n'aura que INSERT et SELECT sur `journal_audit`.
- **Tests** : `tests/Feature` (isolation entre deux entreprises, audit en ajout seul).

Référence des tables : `../bdd/schema.sql`.

## Connexion et droits (livraison 2)

- `POST /api/v1/auth/connexion` `{entreprise, email, mot_de_passe}` : `entreprise` est le code de l'entreprise (vide pour le super-administrateur éditeur). Réponse : `connecte` (jeton), `2fa_requise` (défi à valider sur `/auth/2fa/verifier`) ou `2fa_a_configurer` (jeton restreint, pour `/auth/2fa/preparer` puis `/auth/2fa/confirmer`).
- Règles : 12 caractères minimum, blocage 15 minutes après 3 échecs, déconnexion après 30 minutes d'inactivité, 2FA obligatoire pour super-administrateur, administrateur, RH et paie.
- Droits : `droit:module,niveau` sur chaque route ; matrice rôle × module × niveau × périmètre (`app/Acces/RolesLivres.php`). Les rôles livrés sont créés par `php artisan db:seed`.
- Premier compte : `php artisan db:seed` puis `php artisan rhsoft:super-admin vous@exemple.com`, puis création d'une entreprise via `POST /api/v1/plateforme/entreprises`.
- Jetons Sanctum pour le web et le mobile pour l'instant ; la session web (cookie) sera ajoutée avec l'interface React.
