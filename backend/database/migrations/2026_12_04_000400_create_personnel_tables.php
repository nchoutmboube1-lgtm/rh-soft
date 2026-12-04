<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Personnel : employés, contrats, avenants, parcours. Réf. : bdd/schema.sql
 * Écarts assumés : avenants.avant/apres en TEXT (contenu chiffré, il peut contenir un salaire) ;
 * avenants.applique_le (un avenant daté dans le futur s'applique à sa date d'effet).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('employes', function (Blueprint $table) {
            $table->char('id', 36)->primary();
            $table->char('entreprise_id', 36);
            $table->string('matricule', 30);
            $table->string('civilite', 5)->nullable();
            $table->string('nom', 100);
            $table->string('prenoms', 150);
            $table->date('date_naissance')->nullable();
            $table->string('lieu_naissance', 100)->nullable();
            $table->string('sexe', 1)->nullable();
            $table->char('nationalite', 2)->nullable();
            $table->string('situation_familiale', 20)->nullable();
            $table->unsignedTinyInteger('nb_enfants')->default(0);
            $table->string('telephone', 30)->nullable();
            $table->string('email', 190)->nullable();
            $table->text('adresse')->nullable();
            $table->text('n_cnps')->nullable();   // chiffré
            $table->text('niu')->nullable();      // chiffré
            $table->char('banque_id', 36)->nullable();
            $table->text('rib')->nullable();      // chiffré
            $table->char('unite_org_id', 36)->nullable();
            $table->char('etablissement_id', 36)->nullable();
            $table->char('emploi_id', 36)->nullable();
            $table->char('manager_id', 36)->nullable();
            $table->date('date_embauche');
            $table->date('date_sortie')->nullable();
            $table->string('motif_sortie', 100)->nullable();
            $table->string('photo')->nullable();
            $table->string('statut', 20)->default('actif'); // actif | suspendu | sorti
            $table->timestamps();
            $table->softDeletes();
            $table->unique(['entreprise_id', 'matricule'], 'uq_matricule');
            $table->index(['entreprise_id', 'unite_org_id'], 'ix_emp_uo');
            $table->index(['entreprise_id', 'manager_id'], 'ix_emp_manager');
            $table->foreign('entreprise_id')->references('id')->on('entreprises');
            $table->foreign('unite_org_id')->references('id')->on('unites_org');
            $table->foreign('etablissement_id')->references('id')->on('etablissements');
            $table->foreign('emploi_id')->references('id')->on('emplois');
            $table->foreign('manager_id')->references('id')->on('employes');
            $table->foreign('banque_id')->references('id')->on('referentiels');
        });

        Schema::create('contrats', function (Blueprint $table) {
            $table->char('id', 36)->primary();
            $table->char('entreprise_id', 36);
            $table->char('employe_id', 36);
            $table->string('type', 10); // CDI | CDD | essai | stage
            $table->date('date_debut');
            $table->date('date_fin')->nullable();
            $table->date('fin_essai')->nullable();
            $table->text('salaire_base'); // chiffré
            $table->decimal('temps_travail_hebdo', 5, 2)->default(40);
            $table->char('emploi_id', 36)->nullable();
            $table->string('categorie', 10)->nullable();
            $table->string('echelon', 10)->nullable();
            $table->string('statut', 10)->default('brouillon'); // brouillon | actif | clos
            $table->string('pdf')->nullable();
            $table->timestamps();
            $table->softDeletes();
            $table->index(['entreprise_id', 'employe_id', 'statut'], 'ix_contrat');
            $table->foreign('entreprise_id')->references('id')->on('entreprises');
            $table->foreign('employe_id')->references('id')->on('employes');
            $table->foreign('emploi_id')->references('id')->on('emplois');
        });

        Schema::create('avenants', function (Blueprint $table) {
            $table->char('id', 36)->primary();
            $table->char('entreprise_id', 36);
            $table->char('contrat_id', 36);
            $table->date('date_effet');
            $table->string('objet', 200);
            $table->text('avant');  // chiffré (JSON)
            $table->text('apres');  // chiffré (JSON)
            $table->timestamp('applique_le')->nullable();
            $table->string('pdf')->nullable();
            $table->timestamps();
            $table->foreign('entreprise_id')->references('id')->on('entreprises');
            $table->foreign('contrat_id')->references('id')->on('contrats');
        });

        Schema::create('parcours', function (Blueprint $table) {
            $table->char('id', 36)->primary();
            $table->char('entreprise_id', 36);
            $table->char('employe_id', 36);
            $table->date('date_effet');
            $table->string('evenement', 40); // embauche, mutation, promotion, sortie…
            $table->json('details')->nullable();
            $table->timestamps();
            $table->index(['entreprise_id', 'employe_id', 'date_effet'], 'ix_parcours');
            $table->foreign('entreprise_id')->references('id')->on('entreprises');
            $table->foreign('employe_id')->references('id')->on('employes');
        });
    }

    public function down(): void
    {
        foreach (['parcours', 'avenants', 'contrats', 'employes'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
