<?php

namespace Tests\Feature;

use App\Models\Document;
use App\Models\Emploi;
use App\Models\Employe;
use App\Models\Entreprise;
use App\Models\Parcours;
use App\Models\Role;
use App\Models\UniteOrg;
use App\Models\Utilisateur;
use App\Support\EntrepriseContext;
use App\Support\Xlsx;
use Database\Seeders\RolesLivresSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class DocumentsCvImportsTest extends TestCase
{
    use RefreshDatabase;

    private Entreprise $ent;

    protected function setUp(): void
    {
        parent::setUp();
        config(['rhsoft.deux_facteurs_obligatoire' => false]);
        Storage::fake('local');
        $this->seed(RolesLivresSeeder::class);
        $this->ent = Entreprise::create(['code' => 'acme', 'raison_sociale' => 'ACME', 'pays_code' => 'CM', 'devise' => 'XAF']);
    }

    protected function tearDown(): void
    {
        EntrepriseContext::clear();
        parent::tearDown();
    }

    private function dans(callable $fn)
    {
        return EntrepriseContext::runAs($this->ent->id, $fn);
    }

    private function employe(string $nom, array $plus = []): Employe
    {
        return $this->dans(fn () => Employe::create(['matricule' => 'M-'.$nom, 'nom' => $nom, 'prenoms' => 'Test', 'date_embauche' => '2022-01-10'] + $plus));
    }

    private function compte(string $role, ?Employe $e = null): Utilisateur
    {
        return $this->dans(function () use ($role, $e) {
            $u = Utilisateur::create(['email' => $role.uniqid().'@acme.test', 'mot_de_passe' => 'Un-mot-de-passe-solide-1', 'employe_id' => $e?->id]);
            $u->roles()->attach(Role::where('code', $role)->whereNull('entreprise_id')->value('id'));
            return $u;
        });
    }

    private function enTantQue(Utilisateur $u): void
    {
        Sanctum::actingAs($u, ['*']);
    }

    public function test_televerser_lister_versionner_et_telecharger_un_document(): void
    {
        $e = $this->employe('ALPHA');
        $this->enTantQue($this->compte('rh'));
        $pdf = UploadedFile::fake()->create('contrat.pdf', 120, 'application/pdf');
        $doc = $this->post("/api/v1/employes/{$e->id}/documents", ['fichier' => $pdf, 'dossier' => 'contrats', 'nom' => 'Contrat CDI'], ['Accept' => 'application/json'])
            ->assertCreated()->assertJson(['nom' => 'Contrat CDI', 'version' => 1, 'dossier' => 'contrats'])->json();
        $this->assertArrayNotHasKey('fichier', $doc);

        $v2 = $this->post("/api/v1/documents/{$doc['id']}/versions", ['fichier' => UploadedFile::fake()->create('contrat-signe.pdf', 50, 'application/pdf')], ['Accept' => 'application/json'])
            ->assertCreated()->assertJson(['version' => 2])->json();

        $liste = $this->getJson("/api/v1/employes/{$e->id}/documents")->assertOk()->json();
        $this->assertCount(1, $liste['documents']);
        $this->assertSame(2, $liste['documents'][0]['version']);
        $this->assertSame(1, collect($liste['dossiers'])->firstWhere('code', 'contrats')['nombre']);
        $this->assertCount(2, $this->getJson("/api/v1/documents/{$v2['id']}/versions")->assertOk()->json());
        $this->get("/api/v1/documents/{$doc['id']}/fichier")->assertOk();

        // Un fichier exécutable est refusé.
        $this->post("/api/v1/employes/{$e->id}/documents", ['fichier' => UploadedFile::fake()->create('x.php', 1), 'dossier' => 'autres'], ['Accept' => 'application/json'])
            ->assertStatus(422);
    }

    public function test_dossier_medical_reserve_au_titulaire_et_aux_droits_validation(): void
    {
        $e = $this->employe('BRAVO');
        $admin = $this->compte('administrateur');
        $this->enTantQue($admin);
        $med = $this->post("/api/v1/employes/{$e->id}/documents", ['fichier' => UploadedFile::fake()->create('aptitude.pdf', 10, 'application/pdf'), 'dossier' => 'medical'], ['Accept' => 'application/json'])
            ->assertCreated()->assertJson(['confidentiel' => true])->json();

        // RH (écriture) ne voit ni le document ni le dossier médical, et ne peut pas y déposer.
        $this->enTantQue($this->compte('rh'));
        $liste = $this->getJson("/api/v1/employes/{$e->id}/documents")->assertOk()->json();
        $this->assertCount(0, $liste['documents']);
        $this->assertNull(collect($liste['dossiers'])->firstWhere('code', 'medical'));
        $this->get("/api/v1/documents/{$med['id']}/fichier")->assertNotFound();
        $this->post("/api/v1/employes/{$e->id}/documents", ['fichier' => UploadedFile::fake()->create('a.pdf', 10, 'application/pdf'), 'dossier' => 'medical'], ['Accept' => 'application/json'])
            ->assertStatus(403);

        // Le titulaire le voit ; un autre employé ne voit pas le dossier de BRAVO.
        $this->enTantQue($this->compte('employe', $e));
        $this->assertCount(1, $this->getJson("/api/v1/employes/{$e->id}/documents")->assertOk()->json('documents'));
        $autre = $this->employe('CHARLIE');
        $this->enTantQue($this->compte('employe', $autre));
        $this->getJson("/api/v1/employes/{$e->id}/documents")->assertNotFound();
    }

    public function test_cv_postes_tires_du_parcours_et_lignes_saisies_par_l_employe(): void
    {
        [$e, $emploi2] = $this->dans(function () {
            $j1 = Emploi::create(['code' => 'COM-02', 'intitule' => ['fr' => 'Chargée de clientèle']]);
            $j2 = Emploi::create(['code' => 'COM-03', 'intitule' => ['fr' => 'Chargée de clientèle senior']]);
            $e = Employe::create(['matricule' => 'M1', 'nom' => 'NGO', 'prenoms' => 'Marie', 'date_embauche' => '2020-03-01', 'emploi_id' => $j1->id]);
            Parcours::create(['employe_id' => $e->id, 'date_effet' => '2020-03-01', 'evenement' => 'embauche', 'details' => ['emploi_id' => $j1->id]]);
            Parcours::create(['employe_id' => $e->id, 'date_effet' => '2024-01-01', 'evenement' => 'promotion', 'details' => ['avant' => ['emploi_id' => $j1->id], 'apres' => ['emploi_id' => $j2->id]]]);
            return [$e, $j2];
        });
        $this->enTantQue($this->compte('employe', $e));
        $this->postJson("/api/v1/employes/{$e->id}/cv/lignes", ['type' => 'competence', 'titre' => 'Analyse crédit PME', 'niveau' => 4])->assertCreated();
        $this->postJson("/api/v1/employes/{$e->id}/cv/lignes", ['type' => 'experience', 'titre' => 'Conseillère', 'date_debut' => '2017-01-01', 'date_fin' => '2016-01-01'])->assertStatus(422);
        $this->putJson("/api/v1/employes/{$e->id}/cv", ['resume' => 'Six ans de relation client.'])->assertOk();

        $cv = $this->getJson("/api/v1/employes/{$e->id}/cv")->assertOk()->json();
        $this->assertSame('Six ans de relation client.', $cv['resume']);
        $this->assertCount(2, $cv['entreprise']);
        $this->assertSame('COM-03', $cv['entreprise'][0]['code']);
        $this->assertNull($cv['entreprise'][0]['date_fin']);
        $this->assertSame('2024-01-01', $cv['entreprise'][1]['date_fin']);

        $this->enTantQue($this->compte('rh'));
        $r = $this->getJson('/api/v1/cv/recherche?q=crédit')->assertOk()->json();
        $this->assertSame($e->id, $r['resultats'][0]['id']);
        $this->assertSame(1, $r['avec_cv']);
    }

    public function test_import_employes_analyse_puis_application_tout_ou_rien(): void
    {
        $this->dans(function () {
            UniteOrg::create(['type' => 'direction', 'code' => 'DAF', 'libelle' => ['fr' => 'Direction financière'], 'date_debut' => '2020-01-01']);
            Employe::create(['matricule' => 'EXIST-1', 'nom' => 'ANCIEN', 'prenoms' => 'Paul', 'date_embauche' => '2019-05-01']);
        });
        $this->enTantQue($this->compte('rh'));

        $modele = $this->get('/api/v1/imports/modele/employes')->assertOk();
        $tmp = tempnam(sys_get_temp_dir(), 'm').'.xlsx';
        file_put_contents($tmp, $modele->getContent());
        $entetes = Xlsx::lire($tmp)[0];
        $this->assertSame('Matricule', $entetes[0]);

        $fichier = function (array $lignes) use ($entetes) {
            $p = tempnam(sys_get_temp_dir(), 'i').'.xlsx';
            file_put_contents($p, Xlsx::ecrire([['nom' => 'E', 'lignes' => array_merge([$entetes], $lignes)]]));
            return new UploadedFile($p, 'employes.xlsx', null, null, true);
        };
        $ligne = fn (array $v) => array_map(fn ($k) => $v[$k] ?? '', array_keys(\App\Http\Controllers\Api\ImportController::COLONNES));

        // Erreurs : nom manquant, date invalide, unité inconnue, manager inconnu.
        $mauvais = $fichier([
            $ligne(['prenoms' => 'Sans nom', 'date_embauche' => '01/02/2024']),
            $ligne(['nom' => 'BETA', 'prenoms' => 'B', 'date_embauche' => '31/02/2024', 'unite_code' => 'XXX', 'manager_matricule' => 'NOPE']),
        ]);
        $r = $this->post('/api/v1/imports/employes', ['fichier' => $mauvais, 'simulation' => 0], ['Accept' => 'application/json'])->assertStatus(422)->json();
        $this->assertSame(4, $r['nb_erreurs']);
        $this->assertSame(['nom', 'date_embauche', 'unite_code', 'manager_matricule'], array_column($r['erreurs'], 'champ'));
        $this->assertSame(1, $this->dans(fn () => Employe::count()));

        // Fichier valide : une création (avec manager dans le même fichier) et une mise à jour.
        $bon = $fichier([
            $ligne(['matricule' => 'N-1', 'nom' => 'kamga', 'prenoms' => 'Aïcha', 'date_embauche' => '15/01/2024', 'unite_code' => 'daf', 'sexe' => 'F', 'situation_familiale' => 'Mariée', 'manager_matricule' => 'EXIST-1']),
            $ligne(['matricule' => 'EXIST-1', 'telephone' => '+237 600 00 00 00', 'manager_matricule' => '']),
            $ligne(['matricule' => 'N-2', 'nom' => 'ETOUNDI', 'prenoms' => 'Paul', 'date_embauche' => '45306', 'manager_matricule' => 'N-1']),
        ]);
        $sim = $this->post('/api/v1/imports/employes', ['fichier' => $bon], ['Accept' => 'application/json'])->assertOk()->json();
        $this->assertSame([2, 1, 0], [$sim['a_creer'], $sim['a_modifier'], $sim['nb_erreurs']]);
        $this->assertSame(1, $this->dans(fn () => Employe::count()), 'la simulation n\'écrit rien');

        $bon = $fichier([
            $ligne(['matricule' => 'N-1', 'nom' => 'kamga', 'prenoms' => 'Aïcha', 'date_embauche' => '15/01/2024', 'unite_code' => 'daf', 'sexe' => 'F', 'situation_familiale' => 'Mariée', 'manager_matricule' => 'EXIST-1']),
            $ligne(['matricule' => 'EXIST-1', 'telephone' => '+237 600 00 00 00']),
            $ligne(['matricule' => 'N-2', 'nom' => 'ETOUNDI', 'prenoms' => 'Paul', 'date_embauche' => '45306', 'manager_matricule' => 'N-1']),
        ]);
        $this->post('/api/v1/imports/employes', ['fichier' => $bon, 'simulation' => 0], ['Accept' => 'application/json'])
            ->assertOk()->assertJson(['nb_crees' => 2, 'nb_modifies' => 1]);
        $this->dans(function () {
            $k = Employe::where('matricule', 'N-1')->first();
            $this->assertSame('KAMGA', $k->nom);
            $this->assertSame('marie', $k->situation_familiale);
            $this->assertSame(Employe::where('matricule', 'EXIST-1')->value('id'), $k->manager_id);
            $this->assertSame($k->id, Employe::where('matricule', 'N-2')->value('manager_id'));
            $this->assertSame('2024-01-15', Employe::where('matricule', 'N-2')->first()->date_embauche->toDateString());
            $this->assertSame('+237 600 00 00 00', Employe::where('matricule', 'EXIST-1')->value('telephone'));
            $this->assertSame(1, Parcours::where('employe_id', $k->id)->where('evenement', 'embauche')->count());
        });
        $this->assertCount(2, $this->getJson('/api/v1/imports')->assertOk()->json());

        // Un manager (périmètre équipe) ne peut pas importer ; l'export ne contient pas les données sensibles.
        $this->enTantQue($this->compte('manager'));
        $this->post('/api/v1/imports/employes', ['fichier' => $bon], ['Accept' => 'application/json'])->assertStatus(403);
        $this->enTantQue($this->compte('rh'));
        $x = $this->get('/api/v1/exports/employes')->assertOk();
        $p = tempnam(sys_get_temp_dir(), 'x').'.xlsx';
        file_put_contents($p, $x->getContent());
        $l = Xlsx::lire($p);
        $this->assertCount(4, $l);
    }

    public function test_import_csv_point_virgule_et_entetes_anglais(): void
    {
        $this->enTantQue($this->compte('rh'));
        $p = tempnam(sys_get_temp_dir(), 'c');
        file_put_contents($p, "\xEF\xBB\xBFLast name *;First names *;Hire date *\nDOE;John;2024-02-01\n");
        $f = new UploadedFile($p, 'import.csv', 'text/csv', null, true);
        $this->post('/api/v1/imports/employes', ['fichier' => $f, 'simulation' => 0], ['Accept' => 'application/json'])
            ->assertOk()->assertJson(['nb_crees' => 1]);
    }
}
