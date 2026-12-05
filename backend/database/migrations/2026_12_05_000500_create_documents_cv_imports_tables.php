<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Livraison 6 : documents de l'employé (versions), lignes de CV, historique des imports.
 * Les fichiers sont rangés hors du dossier public (storage/app/private/documents) et servis par l'API.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('documents', function (Blueprint $table) {
            $table->char('id', 36)->primary();
            $table->char('entreprise_id', 36);
            $table->char('employe_id', 36);
            $table->char('groupe_id', 36);           // id de la première version
            $table->unsignedSmallInteger('version')->default(1);
            $table->boolean('derniere')->default(true);
            $table->string('dossier', 30);           // contrats, identite, diplomes, attestations, bulletins, evaluations, medical, autres
            $table->string('nom', 190);
            $table->string('fichier', 255);
            $table->string('nom_origine', 190)->nullable();
            $table->string('mime', 100)->nullable();
            $table->unsignedInteger('taille')->default(0);
            $table->date('valide_jusqu_a')->nullable();
            $table->boolean('confidentiel')->default(false);
            $table->char('ajoute_par', 36)->nullable();
            $table->timestamps();
            $table->softDeletes();
            $table->index(['entreprise_id', 'employe_id', 'dossier']);
            $table->index(['entreprise_id', 'groupe_id']);
            $table->index(['entreprise_id', 'valide_jusqu_a']);
        });

        Schema::create('cv_lignes', function (Blueprint $table) {
            $table->char('id', 36)->primary();
            $table->char('entreprise_id', 36);
            $table->char('employe_id', 36);
            $table->string('type', 20);               // experience, formation, certification, competence, langue
            $table->string('titre', 190);
            $table->string('organisme', 190)->nullable();
            $table->date('date_debut')->nullable();
            $table->date('date_fin')->nullable();
            $table->unsignedTinyInteger('niveau')->nullable(); // 1 à 5
            $table->text('description')->nullable();
            $table->unsignedSmallInteger('ordre')->default(0);
            $table->timestamps();
            $table->index(['entreprise_id', 'employe_id', 'type']);
            $table->index(['entreprise_id', 'type', 'titre']);
        });

        Schema::table('employes', function (Blueprint $table) {
            $table->string('cv_titre', 190)->nullable()->after('adresse');
            $table->text('cv_resume')->nullable()->after('cv_titre');
        });

        Schema::create('imports', function (Blueprint $table) {
            $table->char('id', 36)->primary();
            $table->char('entreprise_id', 36);
            $table->string('type', 30);               // employes
            $table->string('nom_fichier', 190);
            $table->string('statut', 20);             // applique, rejete
            $table->unsignedInteger('nb_lignes')->default(0);
            $table->unsignedInteger('nb_crees')->default(0);
            $table->unsignedInteger('nb_modifies')->default(0);
            $table->json('erreurs')->nullable();
            $table->char('utilisateur_id', 36)->nullable();
            $table->timestamps();
            $table->index(['entreprise_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('imports');
        Schema::table('employes', fn (Blueprint $t) => $t->dropColumn(['cv_titre', 'cv_resume']));
        Schema::dropIfExists('cv_lignes');
        Schema::dropIfExists('documents');
    }
};
