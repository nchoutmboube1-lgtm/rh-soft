# RH Soft

SIRH et paie multi-entreprises : un seul déploiement, plusieurs clients, chacun avec son pays, sa langue et son thème. La première version couvre l'administration du personnel, les temps, les congés, les circuits de validation et la paie du Cameroun.

## Démo

Démo en ligne : **https://rh-soft.paysafe.dev**

Les accès de test ne sont pas dans le dépôt. Demandez-les au responsable du projet.

## Fonctionnalités

- **Organisation** : organigramme historisé (directions, services, établissements), emplois, catégories, jours fériés, motifs d'absence, banques.
- **Personnel** : dossier employé, CV, contrats et avenants, documents.
- **Temps et congés** : présence, planning, feuilles de temps, demandes et compteurs de congés.
- **Validations** : circuits configurables et notifications.
- **Paie** : rubriques à formules, simulation et calcul inverse (salaire cible), bulletins PDF, déclarations.
- **Espaces** : espace employé (bulletins, demandes, CV) et espace manager (équipe, validations).
- **Imports et exports** Excel, rapports.
- **Sécurité** : rôles par module, niveau et périmètre, double authentification, journal d'audit en ajout seul, données de chaque entreprise isolées.
- **Personnalisation** : français, anglais et espagnol ; plusieurs thèmes clairs et sombres.

Rapports, recrutement, formation et évaluations ont une première version (livraison 9). La signature électronique et le SSO viendront plus tard.

## Rôles

| Rôle | Périmètre | Rôle dans l'application |
| --- | --- | --- |
| Super-administrateur | Toutes les entreprises | Crée les entreprises, publie les packs pays |
| Administrateur | Son entreprise | Paramètres, rôles, organigramme, imports |
| Responsable RH | Son entreprise | Dossiers, contrats, congés, validations, rapports |
| Gestionnaire paie | Son entreprise | Variables, calcul, contrôle, clôture, déclarations |
| Manager | Son équipe | Valide congés et feuilles de temps, ne voit pas les salaires |
| Employé | Lui-même | Dossier, bulletins, demandes, feuille de temps |

Chaque entreprise peut créer d'autres rôles.

## Stack

| Partie | Technologie |
| --- | --- |
| API (`backend/`) | PHP 8.3+, Laravel 13, Sanctum, MySQL 8, API REST versionnée `/api/v1` |
| Web (`web/`) | React 18, TypeScript, Vite, TanStack Query, React Router, i18next |
| Mobile (`mobile/`) | Expo (React Native) pour Android et iOS, prévu en phase 3 |
| Partagé (`shared/`) | Traductions (`i18n/`) et jetons de thème (`theme/`) communs au web et au mobile |

L'application doit tourner sur un hébergement mutualisé Hostinger : pas de Docker, de Redis ni de Keycloak.

## Structure du dépôt

```
backend/    API Laravel
web/        Interface React
mobile/     Application Expo (à venir)
shared/     Traductions et thèmes partagés
bdd/        Modèle de données et schéma SQL
e2e/        Scénarios de test de l'API et de l'interface
guide/      Cahier des charges, guide utilisateur, comptes rendus de tests
maquettes/  Maquettes validées
```

## Installation locale

Prérequis : PHP 8.3+, Composer, Node.js 20+, MySQL 8.

### 1. API

```bash
cd backend
composer install
cp .env.example .env        # renseigner DB_DATABASE, DB_USERNAME, DB_PASSWORD
php artisan key:generate
php artisan migrate
php artisan db:seed         # rôles livrés
php artisan rhsoft:super-admin vous@exemple.com
php artisan serve           # http://127.0.0.1:8000
```

### 2. Interface web

```bash
cd web
npm install
npm run dev                 # Vite relaie /api vers http://127.0.0.1:8000
```

Une fois connecté en super-administrateur, créez une première entreprise depuis l'écran Entreprises.

### Tests

```bash
cd backend
php artisan test
```

## Documentation

- [Cahier des charges](guide/cahier-des-charges.md)
- [Modèle de données](bdd/modele-de-donnees.md) et [schéma SQL](bdd/schema.sql)
- [README de l'API](backend/README.md) : connexion, 2FA, droits, audit

## Sécurité

Ne commitez jamais de secrets : `.env`, `access-user.txt` et les identifiants de test restent en local.
