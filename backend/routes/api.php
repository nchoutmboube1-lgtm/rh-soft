<?php

use App\Http\Controllers\Api\AccesController;
use App\Http\Controllers\Api\AuditController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\ContratController;
use App\Http\Controllers\Api\EmployeController;
use App\Http\Controllers\Api\EntrepriseController;
use App\Http\Controllers\Api\OrganisationController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function () {
    Route::get('/health', fn () => ['statut' => 'ok', 'version' => 'v1']);

    // Connexion (publique, limitée en fréquence)
    Route::middleware('throttle:connexion')->prefix('auth')->group(function () {
        Route::post('/connexion', [AuthController::class, 'connexion']);
        Route::post('/2fa/verifier', [AuthController::class, 'verifier2fa']);
        Route::get('/entreprise/{code}', [AuthController::class, 'entreprisePublique']);
        Route::get('/entreprise/{code}/logo', [AuthController::class, 'logo']);
    });

    // Jeton restreint autorisé : configuration de la double authentification
    Route::middleware('auth:sanctum')->prefix('auth')->group(function () {
        Route::post('/2fa/preparer', [AuthController::class, 'preparer2fa']);
        Route::post('/2fa/confirmer', [AuthController::class, 'confirmer2fa']);
        Route::put('/mot-de-passe', [AuthController::class, 'changerMotDePasse'])->middleware('jeton.complet');
        Route::put('/preferences', [AuthController::class, 'preferences'])->middleware('jeton.complet');
        Route::post('/deconnexion', [AuthController::class, 'deconnexion']);
    });

    // Routes métier : jeton complet, entreprise courante posée, droits contrôlés
    Route::middleware(['auth:sanctum', 'jeton.complet', 'contexte.entreprise'])->group(function () {
        Route::get('/auth/moi', [AuthController::class, 'moi']);
        Route::get('/tableau-de-bord', \App\Http\Controllers\Api\TableauDeBordController::class);

        Route::get('/plateforme/entreprises', [EntrepriseController::class, 'index']);
        Route::post('/plateforme/entreprises', [EntrepriseController::class, 'creer']);
        Route::put('/plateforme/entreprises/{id}', [EntrepriseController::class, 'modifier']);
        Route::get('/plateforme/pays', [\App\Http\Controllers\Api\ParametresController::class, 'pays']);

        Route::controller(\App\Http\Controllers\Api\ParametresController::class)->prefix('entreprise')->group(function () {
            Route::get('/', 'show');
            Route::middleware('droit:parametres,ecriture')->group(function () {
                Route::put('/', 'modifier');
                Route::post('/logo', 'televerserLogo');
                Route::delete('/logo', 'supprimerLogo');
            });
        });

        Route::prefix('acces')->group(function () {
            Route::get('/roles', [AccesController::class, 'roles'])->middleware('droit:acces,lecture');
            Route::post('/roles', [AccesController::class, 'creerRole'])->middleware('droit:acces,ecriture');
            Route::put('/roles/{id}/permissions', [AccesController::class, 'modifierPermissions'])->middleware('droit:acces,ecriture');
            Route::get('/utilisateurs', [AccesController::class, 'utilisateurs'])->middleware('droit:acces,lecture');
            Route::post('/utilisateurs', [AccesController::class, 'creerUtilisateur'])->middleware('droit:acces,ecriture');
            Route::put('/utilisateurs/{id}/roles', [AccesController::class, 'changerRoles'])->middleware('droit:acces,ecriture');
            Route::put('/utilisateurs/{id}', [AccesController::class, 'modifierUtilisateur'])->middleware('droit:acces,ecriture');
            Route::post('/utilisateurs/{id}/mot-de-passe', [AccesController::class, 'reinitialiserMotDePasse'])->middleware('droit:acces,ecriture');
        });

        Route::prefix('organisation')->controller(OrganisationController::class)->group(function () {
            Route::middleware('droit:organisation,lecture')->group(function () {
                Route::get('/arbre', 'arbre');
                Route::get('/unites', 'unites');
                Route::get('/etablissements', 'etablissements');
                Route::get('/emplois', 'emplois');
                Route::get('/referentiels', 'referentiels');
            });
            Route::middleware('droit:organisation,ecriture')->group(function () {
                Route::post('/unites', 'creerUnite');
                Route::put('/unites/{id}', 'modifierUnite');
                Route::post('/unites/{id}/fermer', 'fermerUnite');
                Route::post('/etablissements', 'creerEtablissement');
                Route::put('/etablissements/{id}', 'modifierEtablissement');
                Route::delete('/etablissements/{id}', 'supprimerEtablissement');
                Route::post('/emplois', 'creerEmploi');
                Route::put('/emplois/{id}', 'modifierEmploi');
                Route::delete('/emplois/{id}', 'supprimerEmploi');
                Route::post('/referentiels', 'creerReferentiel');
                Route::put('/referentiels/{id}', 'modifierReferentiel');
                Route::delete('/referentiels/{id}', 'supprimerReferentiel');
            });
        });

        Route::controller(EmployeController::class)->group(function () {
            Route::middleware('droit:employes,lecture')->group(function () {
                Route::get('/employes', 'index');
                Route::get('/employes/{id}', 'show');
                Route::get('/employes/{id}/parcours', 'parcours');
            });
            Route::middleware('droit:employes,ecriture')->group(function () {
                Route::post('/employes', 'creer');
                Route::put('/employes/{id}', 'modifier');
                Route::post('/employes/{id}/sortie', 'sortie');
            });
        });

        Route::controller(ContratController::class)->group(function () {
            Route::middleware('droit:contrats,lecture')->group(function () {
                Route::get('/contrats', 'index');
                Route::get('/contrats/alertes', 'alertes');
                Route::get('/contrats/{id}', 'show');
                Route::get('/employes/{employeId}/contrats', 'parEmploye');
            });
            Route::middleware('droit:contrats,ecriture')->group(function () {
                Route::post('/employes/{employeId}/contrats', 'creer');
                Route::put('/contrats/{id}', 'modifier');
                Route::post('/contrats/{id}/activer', 'activer');
                Route::post('/contrats/{id}/clore', 'clore');
                Route::post('/contrats/{id}/avenants', 'avenant');
            });
        });

        // Livraison 6 : documents, CV, imports et exports
        Route::controller(\App\Http\Controllers\Api\DocumentController::class)->group(function () {
            Route::middleware('droit:documents,lecture')->group(function () {
                Route::get('/employes/{employeId}/documents', 'parEmploye');
                Route::get('/documents/echeances', 'echeances');
                Route::get('/documents/{id}/versions', 'versions');
                Route::get('/documents/{id}/fichier', 'fichier');
            });
            Route::middleware('droit:documents,ecriture')->group(function () {
                Route::post('/employes/{employeId}/documents', 'televerser');
                Route::post('/documents/{id}/versions', 'nouvelleVersion');
                Route::put('/documents/{id}', 'modifier');
                Route::delete('/documents/{id}', 'supprimer');
            });
        });

        Route::controller(\App\Http\Controllers\Api\CvController::class)->group(function () {
            Route::middleware('droit:cv,lecture')->group(function () {
                Route::get('/cv/recherche', 'recherche');
                Route::get('/employes/{employeId}/cv', 'show');
            });
            Route::middleware('droit:cv,ecriture')->group(function () {
                Route::put('/employes/{employeId}/cv', 'modifierEntete');
                Route::post('/employes/{employeId}/cv/lignes', 'ajouterLigne');
                Route::put('/cv/lignes/{id}', 'modifierLigne');
                Route::delete('/cv/lignes/{id}', 'supprimerLigne');
            });
        });

        Route::controller(\App\Http\Controllers\Api\ImportController::class)->group(function () {
            Route::get('/exports/employes', 'exportEmployes')->middleware('droit:employes,lecture');
            Route::middleware('droit:employes,ecriture')->group(function () {
                Route::get('/imports', 'historique');
                Route::get('/imports/modele/employes', 'modele');
                Route::post('/imports/employes', 'employes');
            });
        });

        // Livraison 7 : congés, temps, workflows, notifications, espaces
        Route::controller(\App\Http\Controllers\Api\CongeController::class)->group(function () {
            Route::middleware('droit:conges,lecture')->group(function () {
                Route::get('/conges/types', 'types');
                Route::get('/conges/solde', 'solde');
                Route::get('/conges/feries', 'feries');
                Route::post('/conges/simuler', 'simuler');
                Route::get('/conges', 'index');
            });
            Route::middleware('droit:conges,ecriture')->group(function () {
                Route::post('/conges', 'creer');
                Route::post('/conges/{id}/annuler', 'annuler');
            });
        });
        Route::controller(\App\Http\Controllers\Api\TempsController::class)->prefix('temps')->group(function () {
            Route::middleware('droit:temps,lecture')->group(function () {
                Route::get('/feuille', 'feuille');
                Route::get('/feuilles', 'feuilles');
                Route::get('/planning', 'planning');
            });
            Route::middleware('droit:temps,ecriture')->group(function () {
                Route::put('/feuille', 'enregistrer');
                Route::post('/feuilles/{id}/soumettre', 'soumettre');
                Route::post('/pointages', 'pointer');
            });
            Route::put('/affectations', 'affecter')->middleware('droit:temps,validation');
        });
        Route::controller(\App\Http\Controllers\Api\DemandeController::class)->group(function () {
            Route::get('/demandes/a-valider', 'aValider');
            Route::get('/demandes/miennes', 'miennes');
            Route::get('/demandes/historique', 'historique');
            Route::get('/demandes/{id}', 'show');
            Route::post('/demandes/{id}/valider', 'valider');
            Route::post('/demandes/{id}/refuser', 'refuser');
            Route::get('/circuits', 'circuits')->middleware('droit:parametres,lecture');
            Route::get('/circuits/{type}/apercu', 'apercu')->middleware('droit:parametres,lecture');
            Route::put('/circuits/{type}', 'modifierCircuit')->middleware('droit:parametres,lecture');
        });
        Route::controller(\App\Http\Controllers\Api\EspaceController::class)->group(function () {
            Route::get('/espace', 'espace');
            Route::get('/espace/attestation', 'attestation');
            Route::get('/equipe', 'equipe')->middleware('droit:conges,validation');
        });
        Route::controller(\App\Http\Controllers\Api\NotificationController::class)->prefix('notifications')->group(function () {
            Route::get('/', 'index');
            Route::get('/compte', 'compte');
            Route::post('/tout-lire', 'toutLire');
            Route::get('/preferences', 'preferences');
            Route::put('/preferences', 'modifierPreferences');
            Route::post('/{id}/lire', 'lire');
        });

        // Livraison 8 : paie multi-pays
        Route::controller(\App\Http\Controllers\Api\PaieController::class)->prefix('paie')->group(function () {
            Route::middleware('droit:paie,lecture')->group(function () {
                Route::get('/rubriques', 'rubriques');
                Route::post('/rubriques/tester', 'tester');
                Route::get('/parametres', 'parametres');
                Route::get('/periodes', 'periodes');
                Route::get('/periodes/{periode}', 'showPeriode');
                Route::get('/periodes/{periode}/variables', 'variables');
                Route::get('/periodes/{periode}/conges', 'congesAvance');
                Route::get('/employes/{employeId}/bulletins', 'bulletinsEmploye');
            });
            Route::middleware('droit:paie,ecriture')->group(function () {
                Route::post('/rubriques', 'creerRubrique');
                Route::put('/rubriques/{id}', 'modifierRubrique');
                Route::delete('/rubriques/{id}', 'supprimerRubrique');
                Route::post('/periodes/{periode}/calculer', 'calculer');
                Route::post('/periodes/{periode}/variables', 'enregistrerVariable');
                Route::post('/periodes/{periode}/avance-conge', 'avanceConge');
                Route::delete('/variables/{id}', 'supprimerVariable');
                Route::post('/bulletins/{id}/envoyer', 'envoyer');
            });
            Route::middleware('droit:paie,validation')->group(function () {
                Route::put('/parametres', 'modifierParametres');
                Route::post('/periodes/{periode}/cloturer', 'cloturer');
                Route::post('/periodes/{periode}/rouvrir', 'rouvrir');
            });
            Route::middleware('droit:remuneration,lecture')->group(function () {
                Route::get('/elements', 'elements');
                Route::post('/simulation', 'simuler');
            });
            Route::middleware('droit:remuneration,ecriture')->group(function () {
                Route::put('/elements/{employeId}', 'modifierElements');
                Route::post('/simulation/appliquer', 'appliquer');
            });
            // Bulletin : gestionnaire de paie, ou l'employé lui-même une fois la période clôturée
            Route::get('/bulletins/{id}', 'showBulletin');
            Route::get('/bulletins/{id}/pdf', 'pdf');
            Route::get('/mes-bulletins', 'mesBulletins');
        });

        // Livraison 9 : rapports, recrutement, formation, évaluation
        Route::controller(\App\Http\Controllers\Api\RapportController::class)->prefix('rapports')->middleware('droit:rapports,lecture')->group(function () {
            Route::get('/effectifs', 'effectifs');
            Route::get('/absences', 'absences');
            Route::get('/paie', 'paie');
            Route::get('/talents', 'talents');
            Route::get('/export/{type}', 'export');
        });
        Route::controller(\App\Http\Controllers\Api\RecrutementController::class)->prefix('recrutement')->group(function () {
            Route::middleware('droit:recrutement,lecture')->group(function () {
                Route::get('/offres', 'offres');
                Route::get('/offres/{id}/candidats', 'candidats');
                Route::get('/candidats/{id}', 'show');
                Route::get('/candidats/{id}/cv', 'cv');
                Route::post('/candidats/{id}/avis', 'avis');
            });
            Route::middleware('droit:recrutement,ecriture')->group(function () {
                Route::post('/offres', 'creerOffre');
                Route::put('/offres/{id}', 'modifierOffre');
                Route::post('/offres/{id}/candidats', 'creerCandidat');
                Route::put('/candidats/{id}/etape', 'changerEtape');
            });
            Route::post('/candidats/{id}/embaucher', 'embaucher')->middleware('droit:recrutement,validation');
        });
        Route::controller(\App\Http\Controllers\Api\FormationController::class)->prefix('formations')->group(function () {
            Route::middleware('droit:formation,lecture')->group(function () {
                Route::get('/', 'index');
                Route::get('/employes/{employeId}', 'parEmploye');
                Route::get('/{id}', 'show');
                Route::post('/{id}/demander', 'demander');
            });
            Route::middleware('droit:formation,ecriture')->group(function () {
                Route::post('/', 'creer');
                Route::put('/{id}', 'modifier');
                Route::post('/{id}/inscriptions', 'inscrire');
                Route::put('/inscriptions/{id}', 'modifierInscription');
                Route::delete('/inscriptions/{id}', 'retirer');
            });
        });
        Route::controller(\App\Http\Controllers\Api\EvaluationController::class)->prefix('evaluations')->middleware('droit:evaluation,lecture')->group(function () {
            Route::get('/campagnes', 'campagnes');
            Route::post('/campagnes', 'creerCampagne')->middleware('droit:evaluation,validation');
            Route::post('/campagnes/{id}/cloturer', 'cloturerCampagne')->middleware('droit:evaluation,validation');
            Route::get('/campagnes/{id}', 'evaluations');
            Route::get('/{id}', 'show');
            Route::put('/{id}', 'enregistrer');
            Route::post('/{id}/etape', 'etape');
        });

        Route::get('/audit', [AuditController::class, 'index'])->middleware('droit:audit,lecture');
    });
});
