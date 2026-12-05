<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Livraison 8 : paie multi-pays. Rubriques (pack pays + rubriques de l'entreprise, code unique),
 * éléments fixes par employé, variables du mois, périodes et bulletins (montants chiffrés).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('rubriques', function (Blueprint $t) {
            $t->char('id', 36)->primary();
            $t->char('entreprise_id', 36);
            $t->string('code', 10);
            $t->json('libelle');
            $t->string('type', 12);                    // gain, retenue, patronale
            $t->boolean('imposable')->default(false);
            $t->boolean('cotisable')->default(false);
            $t->string('mode', 10);                    // fixe (élément du contrat), variable (saisie du mois), formule (calculée)
            $t->text('formule')->nullable();           // montant ; peut utiliser BASE, TAUX et QUANTITE
            $t->text('base_formule')->nullable();      // base affichée sur le bulletin
            $t->string('taux_formule', 255)->nullable();
            $t->string('unite', 8)->nullable();        // % | j | h | bareme
            $t->unsignedSmallInteger('ordre')->default(500);
            $t->string('origine', 10)->default('entreprise'); // pack | entreprise
            $t->boolean('verrouille')->default(false); // rubrique légale du pack : formule non modifiable
            $t->boolean('actif')->default(true);
            $t->timestamps();
            $t->unique(['entreprise_id', 'code']);
        });

        Schema::create('elements_paie', function (Blueprint $t) {
            $t->char('id', 36)->primary();
            $t->char('entreprise_id', 36);
            $t->char('employe_id', 36);
            $t->char('rubrique_id', 36);
            $t->text('montant');                       // chiffré
            $t->date('date_debut')->nullable();
            $t->date('date_fin')->nullable();
            $t->timestamps();
            $t->unique(['entreprise_id', 'employe_id', 'rubrique_id']);
        });

        Schema::create('variables_paie', function (Blueprint $t) {
            $t->char('id', 36)->primary();
            $t->char('entreprise_id', 36);
            $t->char('periode', 7);                    // AAAA-MM
            $t->char('employe_id', 36);
            $t->char('rubrique_id', 36);
            $t->text('montant')->nullable();           // chiffré
            $t->decimal('quantite', 10, 2)->nullable();
            $t->string('commentaire', 255)->nullable();
            $t->timestamps();
            $t->unique(['entreprise_id', 'periode', 'employe_id', 'rubrique_id'], 'uq_variable');
        });

        Schema::create('periodes_paie', function (Blueprint $t) {
            $t->char('id', 36)->primary();
            $t->char('entreprise_id', 36);
            $t->char('periode', 7);
            $t->string('statut', 12)->default('ouverte'); // ouverte, calculee, cloturee
            $t->string('pack_version', 20)->nullable();
            $t->timestamp('calcule_le')->nullable();
            $t->timestamp('cloture_le')->nullable();
            $t->char('cloture_par', 36)->nullable();
            $t->timestamps();
            $t->unique(['entreprise_id', 'periode']);
        });

        Schema::create('bulletins', function (Blueprint $t) {
            $t->char('id', 36)->primary();
            $t->char('entreprise_id', 36);
            $t->char('periode_id', 36);
            $t->char('periode', 7);
            $t->char('employe_id', 36);
            $t->char('contrat_id', 36)->nullable();
            $t->longText('donnees');                   // chiffré : lignes, totaux, cumuls, contexte
            $t->string('modele', 12)->default('standard');
            $t->timestamps();
            $t->unique(['entreprise_id', 'periode', 'employe_id']);
            $t->index(['entreprise_id', 'employe_id']);
        });

        Schema::table('entreprises', function (Blueprint $t) {
            $t->json('parametres_paie')->nullable(); // taux AT, modèle de bulletin, etc.
        });
    }

    public function down(): void
    {
        Schema::table('entreprises', fn (Blueprint $t) => $t->dropColumn('parametres_paie'));
        foreach (['bulletins', 'periodes_paie', 'variables_paie', 'elements_paie', 'rubriques'] as $tab) {
            Schema::dropIfExists($tab);
        }
    }
};
