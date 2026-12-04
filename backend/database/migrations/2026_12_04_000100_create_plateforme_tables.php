<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Plateforme : packs pays (globaux), entreprises, utilisateurs, rôles, droits, journal d'audit.
 * Référence : rh-soft/bdd/schema.sql
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('packs_pays', function (Blueprint $table) {
            $table->char('id', 36)->primary();
            $table->char('code', 2)->unique();
            $table->json('nom');
            $table->char('devise', 3);
            $table->timestamps();
        });

        Schema::create('pack_versions', function (Blueprint $table) {
            $table->char('id', 36)->primary();
            $table->char('pack_pays_id', 36);
            $table->string('version', 20);
            $table->date('date_effet');
            $table->json('contenu');
            $table->string('statut', 20)->default('brouillon'); // brouillon | publie
            $table->timestamp('publie_le')->nullable();
            $table->timestamps();
            $table->unique(['pack_pays_id', 'version']);
            $table->foreign('pack_pays_id')->references('id')->on('packs_pays');
        });

        Schema::create('entreprises', function (Blueprint $table) {
            $table->char('id', 36)->primary();
            $table->string('code', 40)->unique();           // identifiant de connexion, ex. "acme"
            $table->string('raison_sociale', 200);
            $table->string('sigle', 50)->nullable();
            $table->char('pays_code', 2);
            $table->char('devise', 3);
            $table->string('langue_defaut', 2)->default('fr'); // fr | en | es
            $table->string('theme', 30)->default('corporate');
            $table->json('theme_couleurs')->nullable();
            $table->char('pack_version_id', 36)->nullable();
            $table->string('n_contribuable', 50)->nullable();
            $table->text('adresse')->nullable();
            $table->string('logo')->nullable();
            $table->string('statut', 20)->default('demo'); // demo | actif | suspendu
            $table->timestamps();
            $table->softDeletes();
            $table->foreign('pack_version_id')->references('id')->on('pack_versions');
        });

        Schema::create('utilisateurs', function (Blueprint $table) {
            $table->char('id', 36)->primary();
            $table->char('entreprise_id', 36)->nullable(); // NULL = super-administrateur éditeur
            $table->char('employe_id', 36)->nullable();
            $table->string('email', 190);
            $table->string('mot_de_passe');
            $table->string('langue', 2)->nullable();
            $table->text('deux_facteurs_secret')->nullable(); // chiffré
            $table->boolean('deux_facteurs_actif')->default(false);
            $table->unsignedTinyInteger('tentatives_echouees')->default(0);
            $table->timestamp('bloque_jusqu_a')->nullable();
            $table->timestamp('derniere_connexion')->nullable();
            $table->boolean('actif')->default(true);
            $table->rememberToken();
            $table->timestamps();
            $table->softDeletes();
            $table->unique(['entreprise_id', 'email']);
            $table->foreign('entreprise_id')->references('id')->on('entreprises');
        });

        Schema::create('roles', function (Blueprint $table) {
            $table->char('id', 36)->primary();
            $table->char('entreprise_id', 36)->nullable(); // NULL = rôle livré
            $table->string('code', 50);
            $table->json('libelle');
            $table->boolean('systeme')->default(false);
            $table->timestamps();
            $table->unique(['entreprise_id', 'code']);
            $table->foreign('entreprise_id')->references('id')->on('entreprises');
        });

        Schema::create('permissions', function (Blueprint $table) {
            $table->char('id', 36)->primary();
            $table->char('role_id', 36);
            $table->string('module', 50);
            $table->string('niveau', 20);    // aucun | lecture | ecriture | validation
            $table->string('perimetre', 20); // entreprise | direction | equipe | soi
            $table->unique(['role_id', 'module']);
            $table->foreign('role_id')->references('id')->on('roles')->cascadeOnDelete();
        });

        Schema::create('utilisateur_role', function (Blueprint $table) {
            $table->char('utilisateur_id', 36);
            $table->char('role_id', 36);
            $table->char('unite_org_id', 36)->nullable();
            $table->primary(['utilisateur_id', 'role_id']);
            $table->foreign('utilisateur_id')->references('id')->on('utilisateurs')->cascadeOnDelete();
            $table->foreign('role_id')->references('id')->on('roles')->cascadeOnDelete();
        });

        // Ajout seul : l'utilisateur MySQL de l'application n'a que INSERT et SELECT sur cette table.
        Schema::create('journal_audit', function (Blueprint $table) {
            $table->id();
            $table->char('entreprise_id', 36)->nullable();
            $table->char('utilisateur_id', 36)->nullable();
            $table->string('action', 30);
            $table->string('table_cible', 60)->nullable();
            $table->char('cible_id', 36)->nullable();
            $table->json('avant')->nullable();
            $table->json('apres')->nullable();
            $table->string('ip', 45)->nullable();
            $table->string('user_agent', 255)->nullable();
            $table->timestamp('created_at')->useCurrent();
            $table->index(['entreprise_id', 'created_at'], 'ix_audit');
            $table->index(['table_cible', 'cible_id'], 'ix_audit_cible');
        });
    }

    public function down(): void
    {
        foreach (['journal_audit', 'utilisateur_role', 'permissions', 'roles', 'utilisateurs', 'entreprises', 'pack_versions', 'packs_pays'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
