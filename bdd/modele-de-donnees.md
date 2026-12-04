# Modèle de données RH Soft, version 1

4 décembre 2026. Base MySQL 8 (hébergement Business Hostinger), compatible PostgreSQL au passage sur VPS. Le script de création est dans [`schema.sql`](schema.sql) ; les migrations Laravel du lot 1 en seront tirées.

## Principes

- **Clés** : `id` en UUID (`CHAR(36)`), générés par l'application (UUID v7, triables dans le temps).
- **Séparation des clients** : chaque table métier porte `entreprise_id`, filtré automatiquement par un scope global Laravel. Index composites commençant par `entreprise_id`.
- **Dates d'effet** : tout ce qui change dans le temps a `date_debut` / `date_fin` (contrats, affectations, taux, barèmes, organigramme).
- **Suppression logique** : `deleted_at` sur les données RH ; rien n'est effacé physiquement sauf à l'échéance de conservation.
- **Audit** : `journal_audit` en ajout seul (aucun UPDATE ni DELETE autorisé à l'utilisateur MySQL de l'application sur cette table).
- **Données sensibles** : CNPS, NIU, IBAN/RIB, salaires, données médicales chiffrés au niveau applicatif (cast `encrypted` Laravel) ; colonnes `TEXT`.
- **Montants** : `DECIMAL(15,2)` ; arrondi selon la règle du pack pays.
- **Traductions** : libellés paramétrables stockés en JSON `{"fr": "...", "en": "...", "es": "..."}`.
- **Horodatage** : `created_at`, `updated_at` sur toutes les tables, en UTC.

## Vue d'ensemble

```mermaid
flowchart LR
  subgraph Plateforme
    ENT[Entreprise] --- USR[Utilisateur] --- ROL[Rôle · Permission] --- AUD[Journal d'audit]
  end
  subgraph Organisation
    UO[Unité organisationnelle] --- ETB[Établissement] --- EMP_LOI[Emploi] --- REF[Référentiel]
  end
  subgraph Personnel
    EMP[Employé] --- CTR[Contrat · Avenant] --- DOC[Document] --- CV[Ligne de CV]
  end
  subgraph Temps et congés
    HOR[Horaire · Planning] --- PTG[Pointage] --- FDT[Feuille de temps] --- CGE[Demande de congé] --- CPT[Compteur]
  end
  subgraph Circuits
    CIR[Circuit · Étape] --- DEM[Demande] --- ACT[Action] --- NOT[Notification]
  end
  subgraph Paie
    PCK[Pack pays · Version] --- RUB[Rubrique] --- PER[Période de paie] --- BUL[Bulletin · Ligne] --- VAR[Variable de paie]
  end
  Plateforme --> Organisation --> Personnel --> Paie
  Personnel --> Temps_et_congés[Temps et congés]
  Temps_et_congés --> Circuits --> Paie
```

## Relations principales

```mermaid
erDiagram
  ENTREPRISE ||--o{ UTILISATEUR : a
  ENTREPRISE ||--o{ EMPLOYE : emploie
  ENTREPRISE }o--|| PACK_VERSION : applique
  UNITE_ORG ||--o{ UNITE_ORG : contient
  UNITE_ORG ||--o{ EMPLOYE : rattache
  EMPLOYE ||--o{ EMPLOYE : manage
  EMPLOYE ||--o{ CONTRAT : signe
  CONTRAT ||--o{ AVENANT : modifie
  EMPLOYE ||--o{ DOCUMENT : possede
  EMPLOYE ||--o{ CV_LIGNE : decrit
  UTILISATEUR |o--o| EMPLOYE : est
  UTILISATEUR }o--o{ ROLE : recoit
  ROLE ||--o{ PERMISSION : accorde
  EMPLOYE ||--o{ POINTAGE : pointe
  EMPLOYE ||--o{ FEUILLE_TEMPS : saisit
  EMPLOYE ||--o{ DEMANDE_CONGE : demande
  EMPLOYE ||--o{ COMPTEUR : cumule
  CIRCUIT ||--o{ CIRCUIT_ETAPE : enchaine
  DEMANDE }o--|| CIRCUIT : suit
  DEMANDE ||--o{ DEMANDE_ACTION : historise
  PACK_VERSION ||--o{ RUBRIQUE : definit
  PERIODE_PAIE ||--o{ BULLETIN : produit
  BULLETIN ||--o{ BULLETIN_LIGNE : detaille
  EMPLOYE ||--o{ VARIABLE_PAIE : recoit
```

## Tables par domaine

### Plateforme

| Table | Rôle | Champs clés |
| --- | --- | --- |
| `entreprises` | Un client installé | raison_sociale, sigle, pays_code (CM…), devise (XAF), langue_defaut, theme, theme_couleurs (JSON), pack_version_id, n_contribuable, statut |
| `utilisateurs` | Compte de connexion | email (unique par entreprise), mot_de_passe (hash), employe_id, langue, deux_facteurs_secret, tentatives_echouees, bloque_jusqu_a, derniere_connexion |
| `roles` | Rôle livré ou créé par l'entreprise | code, libelle (JSON), systeme (bool) |
| `permissions` | Droit d'un rôle sur un module | role_id, module, niveau (aucun / lecture / ecriture / validation), perimetre (entreprise / direction / equipe / soi) |
| `utilisateur_role` | Attribution | utilisateur_id, role_id, unite_org_id (périmètre optionnel) |
| `journal_audit` | Trace en ajout seul | utilisateur_id, action, table_cible, cible_id, avant (JSON), apres (JSON), ip, user_agent, created_at |

### Organisation

| Table | Rôle | Champs clés |
| --- | --- | --- |
| `unites_org` | Direction, département, service | parent_id, type, code, libelle, responsable_employe_id, date_debut, date_fin |
| `etablissements` | Site, agence | nom, ville, adresse, n_employeur_cnps |
| `emplois` | Poste type | code, intitule (JSON), categorie, echelon, salaire_minimum |
| `referentiels` | Listes paramétrables | type (ferie, motif_absence, banque, type_conge, activite…), code, libelle (JSON), valeur (JSON), date_debut, date_fin |

### Personnel

| Table | Rôle | Champs clés |
| --- | --- | --- |
| `employes` | Dossier employé | matricule (unique par entreprise), civilite, nom, prenoms, date_naissance, lieu_naissance, sexe, nationalite, situation_familiale, nb_enfants, telephone, email, adresse, n_cnps*, niu*, banque_id, rib*, unite_org_id, etablissement_id, emploi_id, manager_id, date_embauche, date_sortie, motif_sortie, photo, statut |
| `contrats` | Contrat de travail | employe_id, type (CDI / CDD / essai / stage), date_debut, date_fin, fin_essai, salaire_base*, temps_travail_hebdo, emploi_id, categorie, echelon, statut (brouillon / actif / clos) |
| `avenants` | Modification de contrat | contrat_id, date_effet, objet, avant (JSON), apres (JSON) |
| `parcours` | Historique de carrière | employe_id, date_effet, evenement (embauche, mutation, promotion…), details (JSON) |
| `documents` | Fichier du dossier | employe_id, dossier (administratif, contrat, paie, medical…), nom, chemin, version, valide_jusqu_a, confidentiel |
| `cv_lignes` | Ligne du CV | employe_id, type (experience, formation, certification, competence, langue), titre, organisme, date_debut, date_fin, niveau, description, ordre |

\* chiffré

### Temps et congés

| Table | Rôle | Champs clés |
| --- | --- | --- |
| `horaires` | Modèle d'horaire | nom, jours (JSON : matin, soir, repos par jour), heures_jour, heures_semaine |
| `plannings` | Affectation d'un horaire | employe_id ou unite_org_id, horaire_id, date_debut, date_fin |
| `pointages` | Entrée ou sortie | employe_id, horodatage, sens (entree / sortie), source (badge / mobile / manuel), latitude, longitude, retard_minutes |
| `feuilles_temps` | Semaine d'un employé | employe_id, semaine_debut, statut (brouillon / soumise / validee / rejetee), total_heures, heures_sup |
| `feuille_temps_lignes` | Heures par activité et jour | feuille_temps_id, activite_id, date, heures, commentaire |
| `demandes_conge` | Congé ou absence | employe_id, type_conge_id, date_debut, date_fin, demi_journee, jours_ouvres, motif, solde_avant, solde_apres, demande_id |
| `compteurs` | Soldes | employe_id, type (conge, heures_sup, recuperation), periode, acquis, pris, ajuste, solde |

### Circuits de validation

| Table | Rôle | Champs clés |
| --- | --- | --- |
| `circuits` | Modèle de circuit | type_demande, nom, actif |
| `circuit_etapes` | Étape | circuit_id, ordre, role_cible (manager, n+2, rh, paie, role_id), condition (JSON), delai_heures, relance, remplacant_role, canal |
| `demandes` | Instance en cours | circuit_id, type, demandeur_employe_id, cible_type, cible_id, etape_courante, statut (en_cours / validee / rejetee / annulee) |
| `demande_actions` | Historique | demande_id, etape, utilisateur_id, decision (valide / rejete / delegue / commente), commentaire, created_at |
| `notifications` | Message à un utilisateur | utilisateur_id, type, titre, corps, lien, canal (appli / email / sms), lu_a, echeance |

### Paie

| Table | Rôle | Champs clés |
| --- | --- | --- |
| `packs_pays` | Pays disponible (global, sans entreprise_id) | code (CM, SN, CI…), nom (JSON), devise |
| `pack_versions` | Version publiée (global) | pack_pays_id, version (2026.1), date_effet, contenu (JSON), statut (brouillon / publie), publie_le |
| `rubriques` | Rubrique de paie | pack_version_id ou entreprise_id, code (unique), libelle (JSON), type (gain, retenue, cotisation, impot, info), formule, imposable, cotisable, ordre, verrouillee, compte_debit, compte_credit |
| `periodes_paie` | Mois de paie | annee, mois, statut (ouverte / calculee / cloturee), date_paiement, cloturee_par, cloturee_le |
| `variables_paie` | Élément variable | employe_id, periode_paie_id, rubrique_code, quantite, montant, source (manuel, feuille_temps, conge, import) |
| `bulletins` | Bulletin d'un employé | periode_paie_id, employe_id, contrat_id, pack_version_id, brut, brut_fiscal, brut_cotisable, net_a_payer, cout_employeur, pdf, statut |
| `bulletin_lignes` | Ligne du bulletin | bulletin_id, rubrique_code, libelle, base, taux, gain, retenue, part_patronale, ordre |
| `modeles_bulletin` | Mise en page | nom, langue, contenu (JSON), par_defaut |
| `exports` | Fichier généré | periode_paie_id, type (virement, syscohada, dipe, cnps), chemin, genere_par |

## Points de vigilance

- Les tables `packs_pays` et `pack_versions` sont partagées par toutes les entreprises ; seul le super-administrateur les écrit.
- Une période `cloturee` est en lecture seule (contrôle applicatif + test automatique) ; une correction passe par une variable de rappel sur la période suivante.
- Le manager d'une étape de circuit est résolu au moment de l'action, pas à la création de la demande.
- Les fichiers (`documents.chemin`, `bulletins.pdf`) sont stockés hors du dossier public et servis via une route contrôlée.
