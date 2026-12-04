-- RH Soft · schéma de base de données V1 (MySQL 8, utf8mb4)
-- 4 décembre 2026. Référence pour les migrations Laravel du lot 1.
-- Colonnes marquées /* chiffré */ : chiffrées par l'application (cast encrypted), d'où le type TEXT.

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- =========================================================
-- PAIE (global) : packs pays partagés par toutes les entreprises
-- =========================================================
CREATE TABLE packs_pays (
  id CHAR(36) PRIMARY KEY,
  code CHAR(2) NOT NULL UNIQUE,              -- CM, SN, CI…
  nom JSON NOT NULL,                         -- {"fr":"Cameroun","en":"Cameroon","es":"Camerún"}
  devise CHAR(3) NOT NULL,                   -- XAF, XOF…
  created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL
);

CREATE TABLE pack_versions (
  id CHAR(36) PRIMARY KEY,
  pack_pays_id CHAR(36) NOT NULL,
  version VARCHAR(20) NOT NULL,              -- 2026.1
  date_effet DATE NOT NULL,
  contenu JSON NOT NULL,                     -- taux, plafonds, barèmes, fériés, règles de congés
  statut ENUM('brouillon','publie') NOT NULL DEFAULT 'brouillon',
  publie_le TIMESTAMP NULL,
  created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL,
  UNIQUE KEY uq_pack_version (pack_pays_id, version),
  FOREIGN KEY (pack_pays_id) REFERENCES packs_pays(id)
);

-- =========================================================
-- PLATEFORME
-- =========================================================
CREATE TABLE entreprises (
  id CHAR(36) PRIMARY KEY,
  raison_sociale VARCHAR(200) NOT NULL,
  sigle VARCHAR(50) NULL,
  pays_code CHAR(2) NOT NULL,
  devise CHAR(3) NOT NULL,
  langue_defaut ENUM('fr','en','es') NOT NULL DEFAULT 'fr',
  theme VARCHAR(30) NOT NULL DEFAULT 'corporate',
  theme_couleurs JSON NULL,
  pack_version_id CHAR(36) NULL,
  n_contribuable VARCHAR(50) NULL,
  adresse TEXT NULL,
  logo VARCHAR(255) NULL,
  statut ENUM('demo','actif','suspendu') NOT NULL DEFAULT 'demo',
  created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL, deleted_at TIMESTAMP NULL,
  FOREIGN KEY (pack_version_id) REFERENCES pack_versions(id)
);

CREATE TABLE utilisateurs (
  id CHAR(36) PRIMARY KEY,
  entreprise_id CHAR(36) NULL,               -- NULL = super-administrateur éditeur
  employe_id CHAR(36) NULL,
  email VARCHAR(190) NOT NULL,
  mot_de_passe VARCHAR(255) NOT NULL,
  langue ENUM('fr','en','es') NULL,
  deux_facteurs_secret TEXT NULL,            /* chiffré */
  deux_facteurs_actif BOOLEAN NOT NULL DEFAULT FALSE,
  tentatives_echouees TINYINT UNSIGNED NOT NULL DEFAULT 0,
  bloque_jusqu_a TIMESTAMP NULL,
  derniere_connexion TIMESTAMP NULL,
  actif BOOLEAN NOT NULL DEFAULT TRUE,
  remember_token VARCHAR(100) NULL,
  created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL, deleted_at TIMESTAMP NULL,
  UNIQUE KEY uq_user_email (entreprise_id, email),
  FOREIGN KEY (entreprise_id) REFERENCES entreprises(id)
);

CREATE TABLE roles (
  id CHAR(36) PRIMARY KEY,
  entreprise_id CHAR(36) NULL,               -- NULL = rôle livré
  code VARCHAR(50) NOT NULL,
  libelle JSON NOT NULL,
  systeme BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL,
  UNIQUE KEY uq_role (entreprise_id, code),
  FOREIGN KEY (entreprise_id) REFERENCES entreprises(id)
);

CREATE TABLE permissions (
  id CHAR(36) PRIMARY KEY,
  role_id CHAR(36) NOT NULL,
  module VARCHAR(50) NOT NULL,
  niveau ENUM('aucun','lecture','ecriture','validation') NOT NULL,
  perimetre ENUM('entreprise','direction','equipe','soi') NOT NULL,
  UNIQUE KEY uq_perm (role_id, module),
  FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE
);

CREATE TABLE utilisateur_role (
  utilisateur_id CHAR(36) NOT NULL,
  role_id CHAR(36) NOT NULL,
  unite_org_id CHAR(36) NULL,
  PRIMARY KEY (utilisateur_id, role_id),
  FOREIGN KEY (utilisateur_id) REFERENCES utilisateurs(id) ON DELETE CASCADE,
  FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE
);

-- Ajout seul : l'utilisateur MySQL de l'application n'a que INSERT et SELECT sur cette table.
CREATE TABLE journal_audit (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  entreprise_id CHAR(36) NULL,
  utilisateur_id CHAR(36) NULL,
  action VARCHAR(30) NOT NULL,               -- creation, modification, suppression, connexion, export…
  table_cible VARCHAR(60) NULL,
  cible_id CHAR(36) NULL,
  avant JSON NULL,
  apres JSON NULL,
  ip VARCHAR(45) NULL,
  user_agent VARCHAR(255) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_audit (entreprise_id, created_at),
  KEY ix_audit_cible (table_cible, cible_id)
);

-- =========================================================
-- ORGANISATION
-- =========================================================
CREATE TABLE unites_org (
  id CHAR(36) PRIMARY KEY,
  entreprise_id CHAR(36) NOT NULL,
  parent_id CHAR(36) NULL,
  type ENUM('direction','departement','service','equipe') NOT NULL,
  code VARCHAR(30) NOT NULL,
  libelle JSON NOT NULL,
  responsable_employe_id CHAR(36) NULL,
  date_debut DATE NOT NULL,
  date_fin DATE NULL,
  created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL, deleted_at TIMESTAMP NULL,
  KEY ix_uo (entreprise_id, parent_id),
  FOREIGN KEY (entreprise_id) REFERENCES entreprises(id),
  FOREIGN KEY (parent_id) REFERENCES unites_org(id)
);

CREATE TABLE etablissements (
  id CHAR(36) PRIMARY KEY,
  entreprise_id CHAR(36) NOT NULL,
  nom VARCHAR(150) NOT NULL,
  ville VARCHAR(100) NULL,
  adresse TEXT NULL,
  n_employeur_cnps VARCHAR(50) NULL,
  created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL, deleted_at TIMESTAMP NULL,
  FOREIGN KEY (entreprise_id) REFERENCES entreprises(id)
);

CREATE TABLE emplois (
  id CHAR(36) PRIMARY KEY,
  entreprise_id CHAR(36) NOT NULL,
  code VARCHAR(30) NOT NULL,
  intitule JSON NOT NULL,
  categorie VARCHAR(10) NULL,
  echelon VARCHAR(10) NULL,
  salaire_minimum DECIMAL(15,2) NULL,
  created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL, deleted_at TIMESTAMP NULL,
  UNIQUE KEY uq_emploi (entreprise_id, code),
  FOREIGN KEY (entreprise_id) REFERENCES entreprises(id)
);

CREATE TABLE referentiels (
  id CHAR(36) PRIMARY KEY,
  entreprise_id CHAR(36) NOT NULL,
  type VARCHAR(40) NOT NULL,                 -- ferie, motif_absence, banque, type_conge, activite…
  code VARCHAR(40) NOT NULL,
  libelle JSON NOT NULL,
  valeur JSON NULL,
  date_debut DATE NULL,
  date_fin DATE NULL,
  actif BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL,
  UNIQUE KEY uq_ref (entreprise_id, type, code),
  FOREIGN KEY (entreprise_id) REFERENCES entreprises(id)
);

-- =========================================================
-- PERSONNEL
-- =========================================================
CREATE TABLE employes (
  id CHAR(36) PRIMARY KEY,
  entreprise_id CHAR(36) NOT NULL,
  matricule VARCHAR(30) NOT NULL,
  civilite ENUM('M','Mme') NULL,
  nom VARCHAR(100) NOT NULL,
  prenoms VARCHAR(150) NOT NULL,
  date_naissance DATE NULL,
  lieu_naissance VARCHAR(100) NULL,
  sexe ENUM('M','F') NULL,
  nationalite CHAR(2) NULL,
  situation_familiale ENUM('celibataire','marie','divorce','veuf') NULL,
  nb_enfants TINYINT UNSIGNED NOT NULL DEFAULT 0,
  telephone VARCHAR(30) NULL,
  email VARCHAR(190) NULL,
  adresse TEXT NULL,
  n_cnps TEXT NULL,                          /* chiffré */
  niu TEXT NULL,                             /* chiffré */
  banque_id CHAR(36) NULL,                   -- referentiels type banque
  rib TEXT NULL,                             /* chiffré */
  unite_org_id CHAR(36) NULL,
  etablissement_id CHAR(36) NULL,
  emploi_id CHAR(36) NULL,
  manager_id CHAR(36) NULL,
  date_embauche DATE NOT NULL,
  date_sortie DATE NULL,
  motif_sortie VARCHAR(100) NULL,
  photo VARCHAR(255) NULL,
  statut ENUM('actif','suspendu','sorti') NOT NULL DEFAULT 'actif',
  created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL, deleted_at TIMESTAMP NULL,
  UNIQUE KEY uq_matricule (entreprise_id, matricule),
  KEY ix_emp_uo (entreprise_id, unite_org_id),
  KEY ix_emp_manager (entreprise_id, manager_id),
  FOREIGN KEY (entreprise_id) REFERENCES entreprises(id),
  FOREIGN KEY (unite_org_id) REFERENCES unites_org(id),
  FOREIGN KEY (etablissement_id) REFERENCES etablissements(id),
  FOREIGN KEY (emploi_id) REFERENCES emplois(id),
  FOREIGN KEY (manager_id) REFERENCES employes(id),
  FOREIGN KEY (banque_id) REFERENCES referentiels(id)
);

ALTER TABLE utilisateurs ADD FOREIGN KEY (employe_id) REFERENCES employes(id);
ALTER TABLE unites_org ADD FOREIGN KEY (responsable_employe_id) REFERENCES employes(id);
ALTER TABLE utilisateur_role ADD FOREIGN KEY (unite_org_id) REFERENCES unites_org(id);

CREATE TABLE contrats (
  id CHAR(36) PRIMARY KEY,
  entreprise_id CHAR(36) NOT NULL,
  employe_id CHAR(36) NOT NULL,
  type ENUM('CDI','CDD','essai','stage') NOT NULL,
  date_debut DATE NOT NULL,
  date_fin DATE NULL,
  fin_essai DATE NULL,
  salaire_base TEXT NOT NULL,                /* chiffré */
  temps_travail_hebdo DECIMAL(5,2) NOT NULL DEFAULT 40,
  emploi_id CHAR(36) NULL,
  categorie VARCHAR(10) NULL,
  echelon VARCHAR(10) NULL,
  statut ENUM('brouillon','actif','clos') NOT NULL DEFAULT 'brouillon',
  pdf VARCHAR(255) NULL,
  created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL, deleted_at TIMESTAMP NULL,
  KEY ix_contrat (entreprise_id, employe_id, statut),
  FOREIGN KEY (entreprise_id) REFERENCES entreprises(id),
  FOREIGN KEY (employe_id) REFERENCES employes(id),
  FOREIGN KEY (emploi_id) REFERENCES emplois(id)
);
-- Règle « un seul contrat actif par employé » : contrôlée par l'application et un test automatique.

CREATE TABLE avenants (
  id CHAR(36) PRIMARY KEY,
  entreprise_id CHAR(36) NOT NULL,
  contrat_id CHAR(36) NOT NULL,
  date_effet DATE NOT NULL,
  objet VARCHAR(200) NOT NULL,
  avant TEXT NOT NULL,                       /* chiffré (JSON) */
  apres TEXT NOT NULL,                       /* chiffré (JSON) */
  applique_le TIMESTAMP NULL,                -- avenant daté dans le futur : appliqué à sa date d'effet
  pdf VARCHAR(255) NULL,
  created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL,
  FOREIGN KEY (entreprise_id) REFERENCES entreprises(id),
  FOREIGN KEY (contrat_id) REFERENCES contrats(id)
);

CREATE TABLE parcours (
  id CHAR(36) PRIMARY KEY,
  entreprise_id CHAR(36) NOT NULL,
  employe_id CHAR(36) NOT NULL,
  date_effet DATE NOT NULL,
  evenement VARCHAR(40) NOT NULL,            -- embauche, mutation, promotion, sortie…
  details JSON NULL,
  created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL,
  KEY ix_parcours (entreprise_id, employe_id, date_effet),
  FOREIGN KEY (entreprise_id) REFERENCES entreprises(id),
  FOREIGN KEY (employe_id) REFERENCES employes(id)
);

CREATE TABLE documents (
  id CHAR(36) PRIMARY KEY,
  entreprise_id CHAR(36) NOT NULL,
  employe_id CHAR(36) NULL,
  dossier VARCHAR(40) NOT NULL,              -- administratif, contrat, paie, medical…
  nom VARCHAR(200) NOT NULL,
  chemin VARCHAR(255) NOT NULL,              -- hors du dossier public
  mime VARCHAR(100) NULL,
  taille INT UNSIGNED NULL,
  version SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  valide_jusqu_a DATE NULL,
  confidentiel BOOLEAN NOT NULL DEFAULT FALSE,
  depose_par CHAR(36) NULL,
  created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL, deleted_at TIMESTAMP NULL,
  KEY ix_doc (entreprise_id, employe_id, dossier),
  FOREIGN KEY (entreprise_id) REFERENCES entreprises(id),
  FOREIGN KEY (employe_id) REFERENCES employes(id),
  FOREIGN KEY (depose_par) REFERENCES utilisateurs(id)
);

CREATE TABLE cv_lignes (
  id CHAR(36) PRIMARY KEY,
  entreprise_id CHAR(36) NOT NULL,
  employe_id CHAR(36) NOT NULL,
  type ENUM('experience','formation','certification','competence','langue') NOT NULL,
  titre VARCHAR(200) NOT NULL,
  organisme VARCHAR(200) NULL,
  date_debut DATE NULL,
  date_fin DATE NULL,
  niveau VARCHAR(30) NULL,
  description TEXT NULL,
  ordre SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL,
  KEY ix_cv (entreprise_id, employe_id, type),
  FOREIGN KEY (entreprise_id) REFERENCES entreprises(id),
  FOREIGN KEY (employe_id) REFERENCES employes(id)
);

-- =========================================================
-- TEMPS ET CONGÉS
-- =========================================================
CREATE TABLE horaires (
  id CHAR(36) PRIMARY KEY,
  entreprise_id CHAR(36) NOT NULL,
  nom VARCHAR(100) NOT NULL,
  jours JSON NOT NULL,                       -- {"lun":{"matin":"08:00-12:00","soir":"13:00-17:00"},"dim":"repos"…}
  heures_jour DECIMAL(4,2) NOT NULL DEFAULT 8,
  heures_semaine DECIMAL(5,2) NOT NULL DEFAULT 40,
  created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL,
  FOREIGN KEY (entreprise_id) REFERENCES entreprises(id)
);

CREATE TABLE plannings (
  id CHAR(36) PRIMARY KEY,
  entreprise_id CHAR(36) NOT NULL,
  horaire_id CHAR(36) NOT NULL,
  employe_id CHAR(36) NULL,
  unite_org_id CHAR(36) NULL,
  date_debut DATE NOT NULL,
  date_fin DATE NULL,
  created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL,
  FOREIGN KEY (entreprise_id) REFERENCES entreprises(id),
  FOREIGN KEY (horaire_id) REFERENCES horaires(id),
  FOREIGN KEY (employe_id) REFERENCES employes(id),
  FOREIGN KEY (unite_org_id) REFERENCES unites_org(id)
);

CREATE TABLE pointages (
  id CHAR(36) PRIMARY KEY,
  entreprise_id CHAR(36) NOT NULL,
  employe_id CHAR(36) NOT NULL,
  horodatage DATETIME NOT NULL,
  sens ENUM('entree','sortie') NOT NULL,
  source ENUM('badge','mobile','manuel') NOT NULL,
  latitude DECIMAL(9,6) NULL,
  longitude DECIMAL(9,6) NULL,
  retard_minutes SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  saisi_par CHAR(36) NULL,
  created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL,
  KEY ix_pointage (entreprise_id, employe_id, horodatage),
  FOREIGN KEY (entreprise_id) REFERENCES entreprises(id),
  FOREIGN KEY (employe_id) REFERENCES employes(id)
);

CREATE TABLE feuilles_temps (
  id CHAR(36) PRIMARY KEY,
  entreprise_id CHAR(36) NOT NULL,
  employe_id CHAR(36) NOT NULL,
  semaine_debut DATE NOT NULL,
  statut ENUM('brouillon','soumise','validee','rejetee') NOT NULL DEFAULT 'brouillon',
  total_heures DECIMAL(5,2) NOT NULL DEFAULT 0,
  heures_sup DECIMAL(5,2) NOT NULL DEFAULT 0,
  demande_id CHAR(36) NULL,
  created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL,
  UNIQUE KEY uq_fdt (entreprise_id, employe_id, semaine_debut),
  FOREIGN KEY (entreprise_id) REFERENCES entreprises(id),
  FOREIGN KEY (employe_id) REFERENCES employes(id)
);

CREATE TABLE feuille_temps_lignes (
  id CHAR(36) PRIMARY KEY,
  entreprise_id CHAR(36) NOT NULL,
  feuille_temps_id CHAR(36) NOT NULL,
  activite_id CHAR(36) NOT NULL,             -- referentiels type activite
  date DATE NOT NULL,
  heures DECIMAL(4,2) NOT NULL,
  commentaire VARCHAR(255) NULL,
  FOREIGN KEY (entreprise_id) REFERENCES entreprises(id),
  FOREIGN KEY (feuille_temps_id) REFERENCES feuilles_temps(id) ON DELETE CASCADE,
  FOREIGN KEY (activite_id) REFERENCES referentiels(id)
);

CREATE TABLE demandes_conge (
  id CHAR(36) PRIMARY KEY,
  entreprise_id CHAR(36) NOT NULL,
  employe_id CHAR(36) NOT NULL,
  type_conge_id CHAR(36) NOT NULL,           -- referentiels type type_conge
  date_debut DATE NOT NULL,
  date_fin DATE NOT NULL,
  demi_journee ENUM('aucune','debut','fin') NOT NULL DEFAULT 'aucune',
  jours_ouvres DECIMAL(5,1) NOT NULL,
  motif VARCHAR(255) NULL,
  solde_avant DECIMAL(6,2) NULL,
  solde_apres DECIMAL(6,2) NULL,
  demande_id CHAR(36) NULL,
  created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL, deleted_at TIMESTAMP NULL,
  KEY ix_conge (entreprise_id, employe_id, date_debut),
  FOREIGN KEY (entreprise_id) REFERENCES entreprises(id),
  FOREIGN KEY (employe_id) REFERENCES employes(id),
  FOREIGN KEY (type_conge_id) REFERENCES referentiels(id)
);

CREATE TABLE compteurs (
  id CHAR(36) PRIMARY KEY,
  entreprise_id CHAR(36) NOT NULL,
  employe_id CHAR(36) NOT NULL,
  type ENUM('conge','heures_sup','recuperation') NOT NULL,
  periode VARCHAR(10) NOT NULL,              -- 2026 ou 2026-12
  acquis DECIMAL(7,2) NOT NULL DEFAULT 0,
  pris DECIMAL(7,2) NOT NULL DEFAULT 0,
  ajuste DECIMAL(7,2) NOT NULL DEFAULT 0,
  solde DECIMAL(7,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL,
  UNIQUE KEY uq_compteur (entreprise_id, employe_id, type, periode),
  FOREIGN KEY (entreprise_id) REFERENCES entreprises(id),
  FOREIGN KEY (employe_id) REFERENCES employes(id)
);

-- =========================================================
-- CIRCUITS DE VALIDATION ET NOTIFICATIONS
-- =========================================================
CREATE TABLE circuits (
  id CHAR(36) PRIMARY KEY,
  entreprise_id CHAR(36) NOT NULL,
  type_demande VARCHAR(40) NOT NULL,         -- conge, feuille_temps, heures_sup, document, avenant…
  nom VARCHAR(150) NOT NULL,
  actif BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL,
  FOREIGN KEY (entreprise_id) REFERENCES entreprises(id)
);

CREATE TABLE circuit_etapes (
  id CHAR(36) PRIMARY KEY,
  entreprise_id CHAR(36) NOT NULL,
  circuit_id CHAR(36) NOT NULL,
  ordre TINYINT UNSIGNED NOT NULL,
  role_cible VARCHAR(40) NOT NULL,           -- manager, n_plus_2, rh, paie, role:<id>
  `condition` JSON NULL,                     -- ex. {"jours_ouvres":{">":5}}
  delai_heures SMALLINT UNSIGNED NULL,
  relance BOOLEAN NOT NULL DEFAULT TRUE,
  remplacant_role VARCHAR(40) NULL,
  canal SET('appli','email','sms') NOT NULL DEFAULT 'appli,email',
  UNIQUE KEY uq_etape (circuit_id, ordre),
  FOREIGN KEY (entreprise_id) REFERENCES entreprises(id),
  FOREIGN KEY (circuit_id) REFERENCES circuits(id) ON DELETE CASCADE
);

CREATE TABLE demandes (
  id CHAR(36) PRIMARY KEY,
  entreprise_id CHAR(36) NOT NULL,
  circuit_id CHAR(36) NOT NULL,
  type VARCHAR(40) NOT NULL,
  demandeur_employe_id CHAR(36) NOT NULL,
  cible_type VARCHAR(60) NOT NULL,           -- demandes_conge, feuilles_temps…
  cible_id CHAR(36) NOT NULL,
  etape_courante TINYINT UNSIGNED NOT NULL DEFAULT 1,
  statut ENUM('en_cours','validee','rejetee','annulee') NOT NULL DEFAULT 'en_cours',
  echeance TIMESTAMP NULL,
  created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL,
  KEY ix_demande (entreprise_id, statut, echeance),
  FOREIGN KEY (entreprise_id) REFERENCES entreprises(id),
  FOREIGN KEY (circuit_id) REFERENCES circuits(id),
  FOREIGN KEY (demandeur_employe_id) REFERENCES employes(id)
);

ALTER TABLE feuilles_temps ADD FOREIGN KEY (demande_id) REFERENCES demandes(id);
ALTER TABLE demandes_conge ADD FOREIGN KEY (demande_id) REFERENCES demandes(id);

CREATE TABLE demande_actions (
  id CHAR(36) PRIMARY KEY,
  entreprise_id CHAR(36) NOT NULL,
  demande_id CHAR(36) NOT NULL,
  etape TINYINT UNSIGNED NOT NULL,
  utilisateur_id CHAR(36) NULL,              -- NULL = action système (relance, escalade)
  decision ENUM('valide','rejete','delegue','commente','relance','escalade') NOT NULL,
  commentaire TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_action (demande_id, created_at),
  FOREIGN KEY (entreprise_id) REFERENCES entreprises(id),
  FOREIGN KEY (demande_id) REFERENCES demandes(id) ON DELETE CASCADE,
  FOREIGN KEY (utilisateur_id) REFERENCES utilisateurs(id)
);

CREATE TABLE notifications (
  id CHAR(36) PRIMARY KEY,
  entreprise_id CHAR(36) NOT NULL,
  utilisateur_id CHAR(36) NOT NULL,
  type VARCHAR(50) NOT NULL,
  titre VARCHAR(200) NOT NULL,
  corps TEXT NULL,
  lien VARCHAR(255) NULL,
  canal ENUM('appli','email','sms') NOT NULL DEFAULT 'appli',
  lu_a TIMESTAMP NULL,
  echeance TIMESTAMP NULL,
  created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL,
  KEY ix_notif (utilisateur_id, lu_a),
  FOREIGN KEY (entreprise_id) REFERENCES entreprises(id),
  FOREIGN KEY (utilisateur_id) REFERENCES utilisateurs(id) ON DELETE CASCADE
);

-- =========================================================
-- PAIE (par entreprise)
-- =========================================================
CREATE TABLE rubriques (
  id CHAR(36) PRIMARY KEY,
  entreprise_id CHAR(36) NULL,               -- NULL = rubrique du pack (verrouillée)
  pack_version_id CHAR(36) NULL,
  code VARCHAR(30) NOT NULL,
  libelle JSON NOT NULL,
  type ENUM('gain','retenue','cotisation','impot','info') NOT NULL,
  formule TEXT NULL,                         -- langage du moteur, jamais exécuté par eval
  imposable BOOLEAN NOT NULL DEFAULT FALSE,
  cotisable BOOLEAN NOT NULL DEFAULT FALSE,
  ordre SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  verrouillee BOOLEAN NOT NULL DEFAULT FALSE,
  compte_debit VARCHAR(20) NULL,             -- plan SYSCOHADA
  compte_credit VARCHAR(20) NULL,
  actif BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL,
  UNIQUE KEY uq_rubrique (entreprise_id, pack_version_id, code),
  FOREIGN KEY (entreprise_id) REFERENCES entreprises(id),
  FOREIGN KEY (pack_version_id) REFERENCES pack_versions(id)
);

CREATE TABLE periodes_paie (
  id CHAR(36) PRIMARY KEY,
  entreprise_id CHAR(36) NOT NULL,
  annee SMALLINT UNSIGNED NOT NULL,
  mois TINYINT UNSIGNED NOT NULL,
  statut ENUM('ouverte','calculee','cloturee') NOT NULL DEFAULT 'ouverte',
  date_paiement DATE NULL,
  cloturee_par CHAR(36) NULL,
  cloturee_le TIMESTAMP NULL,
  created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL,
  UNIQUE KEY uq_periode (entreprise_id, annee, mois),
  FOREIGN KEY (entreprise_id) REFERENCES entreprises(id),
  FOREIGN KEY (cloturee_par) REFERENCES utilisateurs(id)
);

CREATE TABLE variables_paie (
  id CHAR(36) PRIMARY KEY,
  entreprise_id CHAR(36) NOT NULL,
  periode_paie_id CHAR(36) NOT NULL,
  employe_id CHAR(36) NOT NULL,
  rubrique_code VARCHAR(30) NOT NULL,
  quantite DECIMAL(10,2) NULL,
  montant DECIMAL(15,2) NULL,
  source ENUM('manuel','feuille_temps','conge','pointage','import','rappel') NOT NULL DEFAULT 'manuel',
  source_id CHAR(36) NULL,
  created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL,
  KEY ix_var (entreprise_id, periode_paie_id, employe_id),
  FOREIGN KEY (entreprise_id) REFERENCES entreprises(id),
  FOREIGN KEY (periode_paie_id) REFERENCES periodes_paie(id),
  FOREIGN KEY (employe_id) REFERENCES employes(id)
);

CREATE TABLE modeles_bulletin (
  id CHAR(36) PRIMARY KEY,
  entreprise_id CHAR(36) NOT NULL,
  nom VARCHAR(100) NOT NULL,
  langue VARCHAR(5) NOT NULL DEFAULT 'fr',   -- fr, en, es, fr+en (bilingue)
  contenu JSON NOT NULL,
  par_defaut BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL,
  FOREIGN KEY (entreprise_id) REFERENCES entreprises(id)
);

CREATE TABLE bulletins (
  id CHAR(36) PRIMARY KEY,
  entreprise_id CHAR(36) NOT NULL,
  periode_paie_id CHAR(36) NOT NULL,
  employe_id CHAR(36) NOT NULL,
  contrat_id CHAR(36) NOT NULL,
  pack_version_id CHAR(36) NOT NULL,
  modele_bulletin_id CHAR(36) NULL,
  brut DECIMAL(15,2) NOT NULL DEFAULT 0,
  brut_fiscal DECIMAL(15,2) NOT NULL DEFAULT 0,
  brut_cotisable DECIMAL(15,2) NOT NULL DEFAULT 0,
  total_retenues DECIMAL(15,2) NOT NULL DEFAULT 0,
  net_a_payer DECIMAL(15,2) NOT NULL DEFAULT 0,
  charges_patronales DECIMAL(15,2) NOT NULL DEFAULT 0,
  cout_employeur DECIMAL(15,2) NOT NULL DEFAULT 0,
  pdf VARCHAR(255) NULL,
  statut ENUM('calcule','anomalie','valide') NOT NULL DEFAULT 'calcule',
  anomalies JSON NULL,
  created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL,
  UNIQUE KEY uq_bulletin (entreprise_id, periode_paie_id, employe_id),
  FOREIGN KEY (entreprise_id) REFERENCES entreprises(id),
  FOREIGN KEY (periode_paie_id) REFERENCES periodes_paie(id),
  FOREIGN KEY (employe_id) REFERENCES employes(id),
  FOREIGN KEY (contrat_id) REFERENCES contrats(id),
  FOREIGN KEY (pack_version_id) REFERENCES pack_versions(id),
  FOREIGN KEY (modele_bulletin_id) REFERENCES modeles_bulletin(id)
);

CREATE TABLE bulletin_lignes (
  id CHAR(36) PRIMARY KEY,
  entreprise_id CHAR(36) NOT NULL,
  bulletin_id CHAR(36) NOT NULL,
  rubrique_code VARCHAR(30) NOT NULL,
  libelle VARCHAR(200) NOT NULL,
  base DECIMAL(15,2) NULL,
  taux DECIMAL(9,4) NULL,
  gain DECIMAL(15,2) NULL,
  retenue DECIMAL(15,2) NULL,
  part_patronale DECIMAL(15,2) NULL,
  ordre SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  KEY ix_ligne (bulletin_id, ordre),
  FOREIGN KEY (entreprise_id) REFERENCES entreprises(id),
  FOREIGN KEY (bulletin_id) REFERENCES bulletins(id) ON DELETE CASCADE
);

CREATE TABLE exports (
  id CHAR(36) PRIMARY KEY,
  entreprise_id CHAR(36) NOT NULL,
  periode_paie_id CHAR(36) NULL,
  type ENUM('virement','syscohada','dipe','cnps','excel') NOT NULL,
  chemin VARCHAR(255) NOT NULL,
  genere_par CHAR(36) NULL,
  created_at TIMESTAMP NULL, updated_at TIMESTAMP NULL,
  FOREIGN KEY (entreprise_id) REFERENCES entreprises(id),
  FOREIGN KEY (periode_paie_id) REFERENCES periodes_paie(id),
  FOREIGN KEY (genere_par) REFERENCES utilisateurs(id)
);

-- =========================================================
-- TECHNIQUE LARAVEL (file d'attente en base sur l'hébergement Business)
-- =========================================================
CREATE TABLE jobs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  queue VARCHAR(255) NOT NULL,
  payload LONGTEXT NOT NULL,
  attempts TINYINT UNSIGNED NOT NULL,
  reserved_at INT UNSIGNED NULL,
  available_at INT UNSIGNED NOT NULL,
  created_at INT UNSIGNED NOT NULL,
  KEY jobs_queue_index (queue)
);

CREATE TABLE failed_jobs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  uuid VARCHAR(255) NOT NULL UNIQUE,
  connection TEXT NOT NULL,
  queue TEXT NOT NULL,
  payload LONGTEXT NOT NULL,
  exception LONGTEXT NOT NULL,
  failed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

SET FOREIGN_KEY_CHECKS = 1;
