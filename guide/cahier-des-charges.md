# Cahier des charges RH Soft, version 1

4 décembre 2026 · Kurosaki Ichigo

> Copie Markdown du cahier des charges en ligne : https://claude.ai/artifact/8B1hWjkuhDfHMp5CQz4G4g

Ce document fixe ce que la première version doit faire, comment elle est construite et dans quel ordre on la livre. Il s'appuie sur la feuille de route et les 21 maquettes validées le 4 décembre 2026 (`rh-soft/maquettes/maquettes.html`).

## Objet et périmètre

La V1 est un SIRH et paie vendu à plusieurs entreprises, installé une fois et utilisé par chaque client avec son pays, sa langue et son thème. Elle couvre l'administration du personnel, les temps, les congés, les validations et la paie du Cameroun.

**Dans la V1 (phases 2 à 4)** : organigramme et référentiels, dossier employé et CV, contrats et avenants, documents, rôles et accès, journal d'audit, présence, planning et feuilles de temps, congés et compteurs, circuits de validation, notifications, espaces employé et manager, paie avec rubriques à formules, simulation et valeur cible, bulletins PDF, déclarations, imports et exports. Web en React, appli mobile Expo pour Android et iOS.

**Hors V1 (phase 5)** : recrutement, formation, évaluations et compétences, signature électronique, rapports personnalisables, Keycloak et SSO.

**Livraison** : démos sur l'hébergement Business Hostinger actuel ; VPS au premier client payant ou à la première demande d'installation chez un client.

## Utilisateurs et rôles

Six rôles sont livrés ; chaque entreprise peut en créer d'autres en combinant module, niveau (aucun, lecture, écriture, validation) et périmètre (toute l'entreprise, une direction, son équipe, soi-même).

| Rôle | Qui | Périmètre | Ce qu'il fait |
| --- | --- | --- | --- |
| Super-administrateur | Toi, éditeur | Toutes les entreprises | Crée une entreprise, choisit pays, langue, thème ; publie les packs pays |
| Administrateur | DSI ou DRH du client | Son entreprise | Paramètres, rôles, organigramme, imports |
| Responsable RH | Service RH | Son entreprise | Dossiers, contrats, congés, validations, rapports |
| Gestionnaire paie | Service paie | Son entreprise | Variables, calcul, contrôle, clôture, déclarations |
| Manager | Chef d'équipe | Son équipe | Valide congés, heures et feuilles de temps ; voit présence, jamais les salaires |
| Employé | Tout salarié | Lui-même | Dossier, bulletins, demandes, feuille de temps, CV |

## Exigences fonctionnelles par module

Chaque ligne reprend un écran validé des maquettes ; la colonne « Règles clés » liste ce qui doit être vrai pour que le module soit accepté.

| Module | Fonctions | Règles clés | Lot |
| --- | --- | --- | --- |
| Installation | Assistant : entreprise, pays, langue, thème, administrateur | Le pays fixe le pack de paie et la devise ; le changer exige une migration | 1 |
| Organigramme et référentiels | Directions, services, établissements, emplois, catégories, fériés, motifs d'absence, banques | Historisé avec date d'effet ; import Excel | 1 |
| Employés | Liste filtrable, fiche (identité, CNPS, NIU, banque, manager), parcours | Matricule unique par entreprise ; données sensibles chiffrées | 1 |
| CV | Expériences, formations, certifications, compétences, langues ; PDF | Pré-rempli depuis la fiche et le parcours ; complété par l'employé | 1 |
| Contrats | CDI, CDD, essai, stage ; avenants avec avant et après ; contrat PDF | Alertes : fin de CDD, fin d'essai, révision ; un seul contrat actif par employé | 1 |
| Documents | Dossiers, versions, validité, dépôt par glisser-déposer | Visibilité selon rôle ; dossier médical restreint ; alerte d'expiration | 1 |
| Rôles et accès | Matrice rôle, module, niveau, périmètre ; double authentification | Contrôlé côté serveur sur chaque requête | 1 |
| Journal d'audit | Qui, quand, quoi, avant et après, IP ; export | En ajout seul : aucune ligne modifiable ou supprimable | 1 |
| Présence et planning | Horaires (matin, soir, repos), pointage badge, mobile ou manuel ; retards | Absence non justifiée signalée au manager le jour même | 2 |
| Feuilles de temps | Heures par activité et par jour ; soumission ; heures sup. | 8 h par jour et 40 h par semaine par défaut, réglable par contrat | 2 |
| Congés et compteurs | Demande, solde avant et après, fériés et week-ends exclus ; compteurs | Acquisition mensuelle selon le pack pays ; solde négatif signalé aux RH | 2 |
| Circuits de validation | Étapes par type de demande, rôle dans l'organigramme, condition, délai, relance, remplaçant, canal | Résolu à l'exécution : un changement de manager s'applique aux demandes en cours ; historique complet | 2 |
| Notifications | Centre, filtres, préférences appli, e-mail, SMS | Sécurité du compte toujours notifiée | 2 |
| Espace employé | Solde, bulletins, demandes, attestation PDF, planning | Web et mobile identiques | 2 |
| Espace manager | Présence de l'équipe, validations, absentéisme, calendrier | Alerte au-delà d'un seuil d'absents le même jour | 2 |
| Paie | Variables, calcul, contrôle d'anomalies, clôture, bulletins PDF par modèle | Une période clôturée est figée ; toute correction passe par un rappel le mois suivant | 3 |
| Rubriques | Code, libellé, type, formule, imposable, cotisable ; test sur un employé | Code unique ; rubriques du pack verrouillées | 3 |
| Simulation | Brut vers net, net cible vers brut, recrutement, augmentation, coût employeur | Même moteur que la paie ; rien n'est enregistré sans « Appliquer » | 3 |
| Imports et exports | Virement bancaire, écritures SYSCOHADA, DIPE, CNPS ; imports Excel avec rapport d'erreurs | Un import en erreur n'écrit rien | 3 |
| Tableau de bord RH | Effectif, masse salariale, absents, échéances, avancement de la paie | Chiffres limités au périmètre de l'utilisateur | 2 |

## Moteur de paie multi-pays

Le moteur est le même pour tous les pays ; un pays est un pack de données versionné, ajouté sans toucher au code. C'est ce qui permet d'en livrer un par semaine.

1. **Calcul en étapes fixes** : gains, brut, brut fiscal, brut cotisable, cotisations, impôts, retenues, net, charges patronales. Les rubriques sont évaluées dans l'ordre de leurs dépendances.
2. **Formules** : langage simple (opérations, MIN, MAX, SI, BAREME, variables comme SALAIRE_BASE ou JOURS_CONGE_PRIS), analysé et exécuté par le moteur, jamais par un `eval` PHP.
3. **Montants** : calcul en décimal exact (bcmath), arrondi à l'unité XAF au niveau de chaque rubrique, règle d'arrondi définie par le pack.
4. **Pack pays** : fichier JSON versionné avec rubriques, taux, plafonds, barèmes datés, jours fériés, règles de congés, modèles de déclaration et de bulletin, et ses bulletins de test.
5. **Dates d'effet** : chaque taux a une date de début ; recalculer un mois passé utilise les règles en vigueur ce mois-là.
6. **Tests** : un pack n'est publié que si tous ses bulletins de référence, vérifiés par un comptable du pays, sont recalculés à l'unité près.
7. **Simulation et valeur cible** : le mode net vers brut cherche le salaire de base par dichotomie avec le moteur réel, à 100 XAF près.
8. **Avances de congés** : l'allocation de congé est versée avant le départ et régularisée au retour ; les provisions de congés sont calculées chaque mois pour la comptabilité.

**Pack Cameroun (lot 3)** : CNPS (pension, allocations familiales, accidents du travail), Crédit Foncier, FNE, IRPP, CAC, redevance audiovisuelle, taxe de développement local, DIPE. Les taux et barèmes des maquettes sont d'illustration : ils seront vérifiés sur les textes officiels et par un comptable avant publication.

## Exigences non fonctionnelles

| Sujet | Exigence |
| --- | --- |
| Séparation des clients | Chaque ligne porte l'identifiant de son entreprise, filtré automatiquement côté serveur ; test automatique qui vérifie qu'aucune requête ne voit une autre entreprise |
| Connexion | Mots de passe hachés (bcrypt ou argon2), 12 caractères minimum, double authentification obligatoire pour RH, paie et administrateurs, blocage après 3 échecs, déconnexion après 30 min |
| Données sensibles | Salaires, CNPS, NIU, coordonnées bancaires et dossiers médicaux chiffrés en base ; HTTPS partout ; fichiers hors du dossier public |
| Langues | Français, anglais, espagnol ; aucun texte en dur ; formats de dates, nombres et devises selon la langue ; bulletin dans la langue de l'entreprise ou bilingue |
| Thèmes | Corporate par défaut, Clair et Vif fournis, couleurs du client possibles ; clair et sombre ; un seul fichier de variables partagé par le web et le mobile |
| Performance | Pages en moins de 2 s ; paie de 500 employés calculée en moins de 2 min, en tâche de fond |
| Tâches de fond | Sur l'hébergement Business : file d'attente en base lancée par une tâche planifiée chaque minute ; sur VPS : Redis et un processus permanent |
| Sauvegardes | Sauvegarde quotidienne Hostinger + export chiffré hebdomadaire de la base hors serveur ; restauration testée une fois par mois |
| Accessibilité | Contraste suffisant, navigation au clavier, cibles tactiles de 44 px sur mobile |
| Conformité | Droit d'accès et de rectification de l'employé à ses données ; durées de conservation par type de document ; texte camerounais sur les données personnelles à vérifier avec un juriste |
| Qualité | Tests automatiques sur le moteur de paie et les droits ; chaque modification passe les tests avant mise en ligne |

## Modèle de données

La base est organisée en six domaines autour de l'employé ; chaque domaine correspond à un module du code. Le diagramme, la liste des tables et le schéma SQL sont dans `rh-soft/bdd/` (`modele-de-donnees.md` et `schema.sql`).

| Domaine | Entités |
| --- | --- |
| Plateforme | Entreprise, Utilisateur, Rôle · Permission, Journal d'audit |
| Organisation | Unité organisationnelle, Établissement, Emploi, Référentiel |
| Personnel | Employé, Contrat · Avenant, Document, Ligne de CV |
| Temps et congés | Horaire · Planning, Pointage, Feuille de temps, Demande de congé, Compteur |
| Circuits | Circuit · Étape, Demande, Action, Notification |
| Paie | Pack pays · Version, Rubrique, Période de paie, Bulletin · Ligne, Variable de paie |

L'organisation rattache l'employé ; ses temps et congés passent par les circuits, et ce qui est validé devient une variable de paie. La plateforme (entreprise, utilisateurs, droits, audit) encadre le tout.

Principes : clés techniques en UUID ; chaque table porte `entreprise_id` ; dates d'effet sur tout ce qui change dans le temps (contrat, organigramme, taux) ; suppression logique pour les données RH ; journal d'audit en ajout seul.

## Architecture technique

Un seul dépôt de code, trois applications qui parlent à la même API, et le moteur de paie isolé pour être testé seul.

| Dossier | Contenu | Technologies |
| --- | --- | --- |
| `backend/` | API REST versionnée (`/api/v1`), un module par domaine : Organisation, Employés, Contrats, Documents, Accès, Audit, Temps, Congés, Circuits, Notifications, Paie, Échanges | Laravel 13, PHP 8.3+, MySQL, Sanctum (session pour le web, jeton pour le mobile) |
| `backend/packages/paie/` | Moteur de paie et interpréteur de formules, sans dépendance au reste | PHP pur, bcmath, tests PHPUnit |
| `packs/` | Un dossier par pays et par version, par exemple `packs/cm/2026.1/` | JSON + bulletins de référence |
| `web/` | Application web | React, TypeScript, Vite, composants shadcn/ui, i18next, React Query |
| `mobile/` | Appli Android et iOS | Expo (React Native), mêmes traductions et thèmes |
| `shared/` | Types de l'API, jetons de thème, fichiers de traduction | TypeScript, JSON |

**Mise en ligne sur l'offre Business** : le web React est compilé en fichiers statiques servis avec l'API Laravel sur le domaine .dev ; une tâche planifiée Hostinger lance `schedule:run` chaque minute pour les files d'attente. Le passage sur VPS ajoute Docker, Redis et, si besoin, PostgreSQL et Keycloak, sans changer le code métier.

**Qualité** : documentation de l'API en OpenAPI ; tests automatiques lancés à chaque envoi de code sur GitHub ; déploiement sur Hostinger depuis la branche principale.

## Découpage en lots et critères d'acceptation

Trois lots, chacun livré en démo sur le domaine .dev et validé par toi avant le suivant. Chaque lot est découpé en petites livraisons que tu peux tester au fil de l'eau.

**Lot 1 · Socle et personnel (phase 2)**

- [ ] Une 2e entreprise de test, créée par l'assistant, ne voit aucune donnée de la 1re
- [ ] Les trois langues et les trois thèmes s'appliquent à tous les écrans du lot
- [ ] Import Excel de 250 employés sans erreur, avec rapport ligne par ligne
- [ ] Un manager ne voit que son équipe ; un employé que lui-même (tests automatiques)
- [ ] Chaque création ou modification apparaît dans le journal d'audit avec avant et après

**Lot 2 · Temps, congés et self-service (phase 3)**

- [ ] Une demande de congé suit le circuit de bout en bout, avec relance au délai et notification à chaque étape
- [ ] Changer le manager d'un employé redirige ses demandes en cours
- [ ] Le solde exclut fériés et week-ends et se met à jour à la validation
- [ ] Feuille de temps et pointage alimentent les compteurs d'heures sup.
- [ ] L'appli Expo fait les mêmes demandes et validations que le web, sur Android et iOS

**Lot 3 · Paie Cameroun (phase 4)**

- [ ] Les bulletins de référence validés par un comptable sont recalculés à l'unité près
- [ ] Simulation net vers brut retrouve le net demandé à 100 XAF près
- [ ] Une période clôturée ne peut plus être modifiée
- [ ] Virement, écritures comptables, DIPE et état CNPS générés et contrôlés sur une entreprise de test
- [ ] Paie de 500 employés calculée en moins de 2 minutes sur l'hébergement actuel

Ensuite, un pack pays par semaine (Sénégal, Côte d'Ivoire…), chacun avec ses bulletins de référence.

## Questions ouvertes

- [ ] Dépôt GitHub : je crée un dépôt privé sur ton compte pour le code, ou tu en as déjà un ?
- [ ] Nom commercial du produit (« RH Soft » pour l'instant) et nom de domaine de la démo
- [ ] Un comptable ou expert en paie camerounais pour valider les bulletins de référence du pack Cameroun
- [ ] Une entreprise pilote pour tester le lot 1 avec de vraies données
- [ ] Banque principale des premiers clients, pour le format du fichier de virement
- [ ] Fournisseur SMS pour les notifications (plus tard, l'e-mail suffit pour les démos)
