<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Livraison 7 : congés, circuits de validation (demandes et historique), feuilles de temps,
 * planning (affectations d'horaires), pointages, notifications.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('circuits', function (Blueprint $t) {
            $t->char('id', 36)->primary();
            $t->char('entreprise_id', 36);
            $t->string('type_demande', 30);          // conge, feuille_temps, heures_sup
            $t->json('libelle');
            $t->json('etapes');                      // [{type: manager|n2|role, role?, jours_min?, delai_heures?}]
            $t->boolean('actif')->default(true);
            $t->timestamps();
            $t->unique(['entreprise_id', 'type_demande']);
        });

        Schema::create('demandes', function (Blueprint $t) {
            $t->char('id', 36)->primary();
            $t->char('entreprise_id', 36);
            $t->string('type', 30);
            $t->char('employe_id', 36);
            $t->char('objet_id', 36)->nullable();     // congé ou feuille de temps
            $t->string('statut', 20);                // en_attente, validee, refusee, annulee
            $t->unsignedTinyInteger('etape')->default(0);
            $t->json('circuit');                     // étapes résolues au moment de la demande
            $t->string('resume', 255)->nullable();
            $t->char('cree_par', 36)->nullable();
            $t->timestamp('etape_depuis')->nullable();
            $t->timestamp('relance_le')->nullable();
            $t->timestamps();
            $t->index(['entreprise_id', 'statut']);
            $t->index(['entreprise_id', 'employe_id']);
        });

        Schema::create('demande_actions', function (Blueprint $t) {
            $t->char('id', 36)->primary();
            $t->char('entreprise_id', 36);
            $t->char('demande_id', 36);
            $t->unsignedTinyInteger('etape')->default(0);
            $t->string('action', 20);                // creee, validee, refusee, relance, annulee
            $t->char('utilisateur_id', 36)->nullable();
            $t->string('commentaire', 500)->nullable();
            $t->timestamp('created_at')->nullable();
            $t->index(['entreprise_id', 'demande_id']);
            $t->index(['entreprise_id', 'created_at']);
        });

        Schema::create('conges', function (Blueprint $t) {
            $t->char('id', 36)->primary();
            $t->char('entreprise_id', 36);
            $t->char('employe_id', 36);
            $t->string('type', 30);
            $t->date('date_debut');
            $t->date('date_fin');
            $t->decimal('nb_jours', 5, 1);
            $t->string('commentaire', 500)->nullable();
            $t->string('statut', 20);                // en_attente, valide, refuse, annule
            $t->char('demande_id', 36)->nullable();
            $t->timestamps();
            $t->index(['entreprise_id', 'employe_id', 'date_debut']);
            $t->index(['entreprise_id', 'statut', 'date_debut']);
        });

        Schema::create('compteurs_conges', function (Blueprint $t) {
            $t->char('id', 36)->primary();
            $t->char('entreprise_id', 36);
            $t->char('employe_id', 36);
            $t->unsignedSmallInteger('annee');
            $t->decimal('report', 5, 1)->default(0);
            $t->decimal('ajustement', 5, 1)->default(0);
            $t->timestamps();
            $t->unique(['entreprise_id', 'employe_id', 'annee']);
        });

        Schema::create('feuilles_temps', function (Blueprint $t) {
            $t->char('id', 36)->primary();
            $t->char('entreprise_id', 36);
            $t->char('employe_id', 36);
            $t->date('semaine');                     // lundi
            $t->string('statut', 20);                // brouillon, soumise, validee, refusee
            $t->json('lignes');                      // [{activite, sous, heures:[7]}]
            $t->decimal('total', 6, 2)->default(0);
            $t->decimal('heures_sup', 6, 2)->default(0);
            $t->char('demande_id', 36)->nullable();
            $t->timestamps();
            $t->unique(['entreprise_id', 'employe_id', 'semaine']);
        });

        Schema::create('affectations', function (Blueprint $t) {
            $t->char('id', 36)->primary();
            $t->char('entreprise_id', 36);
            $t->char('employe_id', 36);
            $t->date('jour');
            $t->string('horaire', 20);               // matin, soir, journee, formation, repos
            $t->time('debut')->nullable();
            $t->time('fin')->nullable();
            $t->timestamps();
            $t->unique(['entreprise_id', 'employe_id', 'jour']);
        });

        Schema::create('pointages', function (Blueprint $t) {
            $t->char('id', 36)->primary();
            $t->char('entreprise_id', 36);
            $t->char('employe_id', 36);
            $t->date('jour');
            $t->time('arrivee')->nullable();
            $t->time('depart')->nullable();
            $t->string('source', 20)->default('manuel');
            $t->char('saisi_par', 36)->nullable();
            $t->timestamps();
            $t->unique(['entreprise_id', 'employe_id', 'jour']);
        });

        Schema::create('notifications', function (Blueprint $t) {
            $t->char('id', 36)->primary();
            $t->char('entreprise_id', 36)->nullable();
            $t->char('utilisateur_id', 36);
            $t->string('categorie', 20);             // validations, echeances, paie, systeme, reponses
            $t->string('cle', 60);                   // clé de traduction côté interface
            $t->json('params')->nullable();
            $t->string('lien', 190)->nullable();
            $t->timestamp('lue_le')->nullable();
            $t->timestamp('created_at')->nullable();
            $t->index(['utilisateur_id', 'lue_le']);
        });

        Schema::table('utilisateurs', function (Blueprint $t) {
            $t->json('preferences_notif')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('utilisateurs', fn (Blueprint $t) => $t->dropColumn('preferences_notif'));
        foreach (['notifications', 'pointages', 'affectations', 'feuilles_temps', 'compteurs_conges', 'conges', 'demande_actions', 'demandes', 'circuits'] as $n) {
            Schema::dropIfExists($n);
        }
    }
};
