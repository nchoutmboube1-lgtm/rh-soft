<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Organisation : unités (organigramme), établissements, emplois, référentiels. Réf. : bdd/schema.sql */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('unites_org', function (Blueprint $table) {
            $table->char('id', 36)->primary();
            $table->char('entreprise_id', 36);
            $table->char('parent_id', 36)->nullable();
            $table->string('type', 20); // direction | departement | service | equipe
            $table->string('code', 30);
            $table->json('libelle');
            $table->char('responsable_employe_id', 36)->nullable();
            $table->date('date_debut');
            $table->date('date_fin')->nullable();
            $table->timestamps();
            $table->softDeletes();
            $table->index(['entreprise_id', 'parent_id'], 'ix_uo');
            $table->unique(['entreprise_id', 'code', 'date_debut'], 'uq_uo_code');
            $table->foreign('entreprise_id')->references('id')->on('entreprises');
            $table->foreign('parent_id')->references('id')->on('unites_org');
        });

        Schema::create('etablissements', function (Blueprint $table) {
            $table->char('id', 36)->primary();
            $table->char('entreprise_id', 36);
            $table->string('nom', 150);
            $table->string('ville', 100)->nullable();
            $table->text('adresse')->nullable();
            $table->string('n_employeur_cnps', 50)->nullable();
            $table->timestamps();
            $table->softDeletes();
            $table->foreign('entreprise_id')->references('id')->on('entreprises');
        });

        Schema::create('emplois', function (Blueprint $table) {
            $table->char('id', 36)->primary();
            $table->char('entreprise_id', 36);
            $table->string('code', 30);
            $table->json('intitule');
            $table->string('categorie', 10)->nullable();
            $table->string('echelon', 10)->nullable();
            $table->decimal('salaire_minimum', 15, 2)->nullable();
            $table->timestamps();
            $table->softDeletes();
            $table->unique(['entreprise_id', 'code'], 'uq_emploi');
            $table->foreign('entreprise_id')->references('id')->on('entreprises');
        });

        Schema::create('referentiels', function (Blueprint $table) {
            $table->char('id', 36)->primary();
            $table->char('entreprise_id', 36);
            $table->string('type', 40); // ferie, motif_absence, banque, type_conge, activite, categorie
            $table->string('code', 40);
            $table->json('libelle');
            $table->json('valeur')->nullable();
            $table->date('date_debut')->nullable();
            $table->date('date_fin')->nullable();
            $table->boolean('actif')->default(true);
            $table->timestamps();
            $table->unique(['entreprise_id', 'type', 'code'], 'uq_ref');
            $table->foreign('entreprise_id')->references('id')->on('entreprises');
        });
    }

    public function down(): void
    {
        foreach (['referentiels', 'emplois', 'etablissements', 'unites_org'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
