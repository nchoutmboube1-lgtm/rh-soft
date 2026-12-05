<?php

use Database\Seeders\RolesLivresSeeder;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Livraison 9 : recrutement (offres, candidats, avis), formation (sessions, inscriptions),
 * évaluation (campagnes, entretiens). Les rôles livrés reçoivent leurs droits sur les nouveaux modules.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('offres_emploi', function (Blueprint $t) {
            $t->char('id', 36)->primary();
            $t->char('entreprise_id', 36);
            $t->string('reference', 20);
            $t->string('intitule', 150);
            $t->char('unite_org_id', 36)->nullable();
            $t->char('emploi_id', 36)->nullable();
            $t->string('type_contrat', 10)->default('CDI');
            $t->unsignedSmallInteger('nb_postes')->default(1);
            $t->string('lieu', 100)->nullable();
            $t->text('description')->nullable();
            $t->string('statut', 12)->default('ouverte'); // brouillon, ouverte, pourvue, fermee
            $t->date('date_limite')->nullable();
            $t->char('cree_par', 36)->nullable();
            $t->timestamps();
            $t->unique(['entreprise_id', 'reference']);
            $t->index(['entreprise_id', 'statut']);
        });

        Schema::create('candidats', function (Blueprint $t) {
            $t->char('id', 36)->primary();
            $t->char('entreprise_id', 36);
            $t->char('offre_id', 36);
            $t->string('nom', 100);
            $t->string('prenoms', 150)->nullable();
            $t->string('email', 190)->nullable();
            $t->string('telephone', 30)->nullable();
            $t->string('source', 20)->default('spontanee'); // site, cooptation, cabinet, spontanee, interne, reseau
            $t->string('etape', 20)->default('recue');     // recue, preselection, entretien, offre, embauche, refuse
            $t->decimal('note', 3, 1)->nullable();
            $t->string('cv', 255)->nullable();
            $t->string('cv_nom', 190)->nullable();
            $t->string('motif_refus', 255)->nullable();
            $t->char('employe_id', 36)->nullable();
            $t->timestamps();
            $t->index(['entreprise_id', 'offre_id', 'etape']);
        });

        Schema::create('candidat_avis', function (Blueprint $t) {
            $t->char('id', 36)->primary();
            $t->char('entreprise_id', 36);
            $t->char('candidat_id', 36);
            $t->char('utilisateur_id', 36)->nullable();
            $t->string('etape', 20);
            $t->unsignedTinyInteger('note')->nullable();
            $t->string('commentaire', 1000)->nullable();
            $t->timestamp('created_at')->nullable();
            $t->index(['entreprise_id', 'candidat_id']);
        });

        Schema::create('formations', function (Blueprint $t) {
            $t->char('id', 36)->primary();
            $t->char('entreprise_id', 36);
            $t->string('intitule', 150);
            $t->string('organisme', 150)->nullable();
            $t->string('domaine', 30)->default('metier'); // metier, securite, management, informatique, langues, reglementaire
            $t->string('modalite', 12)->default('presentiel'); // presentiel, distanciel, mixte
            $t->date('date_debut');
            $t->date('date_fin');
            $t->decimal('duree_heures', 6, 1)->default(0);
            $t->string('lieu', 150)->nullable();
            $t->decimal('cout', 12, 0)->default(0);
            $t->unsignedSmallInteger('places')->default(10);
            $t->string('statut', 12)->default('planifiee'); // planifiee, terminee, annulee
            $t->text('description')->nullable();
            $t->timestamps();
            $t->index(['entreprise_id', 'date_debut']);
        });

        Schema::create('formation_inscriptions', function (Blueprint $t) {
            $t->char('id', 36)->primary();
            $t->char('entreprise_id', 36);
            $t->char('formation_id', 36);
            $t->char('employe_id', 36);
            $t->string('statut', 12)->default('inscrit'); // demandee, inscrit, refusee, present, absent
            $t->unsignedTinyInteger('satisfaction')->nullable();
            $t->string('commentaire', 500)->nullable();
            $t->timestamps();
            $t->unique(['entreprise_id', 'formation_id', 'employe_id'], 'uq_inscription');
        });

        Schema::create('campagnes_evaluation', function (Blueprint $t) {
            $t->char('id', 36)->primary();
            $t->char('entreprise_id', 36);
            $t->string('intitule', 150);
            $t->unsignedSmallInteger('annee');
            $t->date('date_debut');
            $t->date('date_fin');
            $t->string('statut', 12)->default('ouverte'); // ouverte, close
            $t->json('competences');                     // [{code, libelle:{fr,en,es}}]
            $t->timestamps();
        });

        Schema::create('evaluations', function (Blueprint $t) {
            $t->char('id', 36)->primary();
            $t->char('entreprise_id', 36);
            $t->char('campagne_id', 36);
            $t->char('employe_id', 36);
            $t->char('evaluateur_id', 36)->nullable();   // employé manager
            $t->string('statut', 15)->default('auto');   // auto, manager, a_signer, signee
            $t->json('objectifs')->nullable();          // [{libelle, poids, resultat, note}]
            $t->json('competences')->nullable();        // {code: {auto, manager}}
            $t->text('commentaire_employe')->nullable();
            $t->text('commentaire_manager')->nullable();
            $t->text('souhaits_formation')->nullable();
            $t->decimal('note_globale', 3, 2)->nullable();
            $t->timestamp('signee_employe_le')->nullable();
            $t->timestamp('signee_manager_le')->nullable();
            $t->timestamps();
            $t->unique(['entreprise_id', 'campagne_id', 'employe_id'], 'uq_evaluation');
            $t->index(['entreprise_id', 'evaluateur_id']);
        });

        (new RolesLivresSeeder)->run();
    }

    public function down(): void
    {
        foreach (['evaluations', 'campagnes_evaluation', 'formation_inscriptions', 'formations', 'candidat_avis', 'candidats', 'offres_emploi'] as $tab) {
            Schema::dropIfExists($tab);
        }
    }
};
