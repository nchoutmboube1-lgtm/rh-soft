<?php

namespace Tests\Feature;

use App\Models\Employe;
use App\Models\Entreprise;
use App\Models\JournalAudit;
use App\Models\Role;
use App\Models\Utilisateur;
use App\Support\EntrepriseContext;
use Database\Seeders\RolesLivresSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PersonnelTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RolesLivresSeeder::class);
    }

    protected function tearDown(): void
    {
        EntrepriseContext::clear();
        parent::tearDown();
    }

    private function entreprise(string $code): Entreprise
    {
        return Entreprise::where('code', $code)->first()
            ?? Entreprise::create(['code' => $code, 'raison_sociale' => $code, 'pays_code' => 'CM', 'devise' => 'XAF']);
    }

    private function employe(string $code, string $nom, array $extra = []): Employe
    {
        return EntrepriseContext::runAs($this->entreprise($code)->id, fn () => Employe::create([
            'nom' => $nom, 'prenoms' => 'Test', 'matricule' => strtoupper($nom), 'date_embauche' => '2025-01-01',
        ] + $extra));
    }

    private function acteur(string $code, string $role, ?Employe $employe = null): Utilisateur
    {
        return EntrepriseContext::runAs($this->entreprise($code)->id, function () use ($role, $employe, $code) {
            $u = Utilisateur::create(['email' => "$role-".uniqid()."@$code.test", 'mot_de_passe' => 'Un-mot-de-passe-solide-1', 'employe_id' => $employe?->id]);
            $u->roles()->attach(Role::where('code', $role)->whereNull('entreprise_id')->value('id'));
            return $u;
        });
    }

    private function agir(Utilisateur $u): void
    {
        $this->app['auth']->forgetGuards();
        Sanctum::actingAs($u, ['*']);
    }

    public function test_manager_ne_voit_que_son_equipe_et_employe_que_lui_meme(): void
    {
        $chef = $this->employe('alpha', 'CHEF');
        $a = $this->employe('alpha', 'ALICE', ['manager_id' => $chef->id]);
        $sousA = $this->employe('alpha', 'SOUSALICE', ['manager_id' => $a->id]); // indirect
        $autre = $this->employe('alpha', 'AUTRE');

        $this->agir($this->acteur('alpha', 'manager', $chef));
        $noms = collect($this->getJson('/api/v1/employes')->assertOk()->json('data'))->pluck('nom')->sort()->values()->all();
        $this->assertSame(['ALICE', 'CHEF', 'SOUSALICE'], $noms);
        $this->getJson("/api/v1/employes/{$autre->id}")->assertStatus(404);

        $this->agir($this->acteur('alpha', 'employe', $a));
        $noms = collect($this->getJson('/api/v1/employes')->json('data'))->pluck('nom')->all();
        $this->assertSame(['ALICE'], $noms);
        $this->getJson("/api/v1/employes/{$chef->id}")->assertStatus(404);
    }

    public function test_manager_ne_voit_pas_les_donnees_sensibles_ni_les_contrats(): void
    {
        $chef = $this->employe('alpha', 'CHEF');
        $a = $this->employe('alpha', 'ALICE', ['manager_id' => $chef->id, 'n_cnps' => '12345', 'niu' => 'M0001', 'rib' => 'RIB123']);

        $this->agir($this->acteur('alpha', 'manager', $chef));
        $fiche = $this->getJson("/api/v1/employes/{$a->id}")->assertOk()->json();
        $this->assertArrayNotHasKey('n_cnps', $fiche);
        $this->assertArrayNotHasKey('niu', $fiche);
        $this->assertArrayNotHasKey('rib', $fiche);
        $this->getJson("/api/v1/employes/{$a->id}/contrats")->assertStatus(403);

        // RH et employé concerné voient ses données
        $this->agir($this->acteur('alpha', 'rh'));
        $this->getJson("/api/v1/employes/{$a->id}")->assertJsonPath('n_cnps', '12345');
        $this->agir($this->acteur('alpha', 'employe', $a));
        $this->getJson("/api/v1/employes/{$a->id}")->assertJsonPath('niu', 'M0001');
    }

    public function test_donnees_sensibles_chiffrees_en_base_et_absentes_du_journal(): void
    {
        $rh = $this->acteur('alpha', 'rh');
        $this->agir($rh);
        $id = $this->postJson('/api/v1/employes', ['nom' => 'KAMGA', 'prenoms' => 'Paul', 'date_embauche' => '2026-01-05', 'n_cnps' => '987654321', 'rib' => 'CM21 1000'])
            ->assertCreated()->json('id');

        $brut = DB::table('employes')->where('id', $id)->first();
        $this->assertStringNotContainsString('987654321', $brut->n_cnps);
        $this->assertStringNotContainsString('CM21', $brut->rib);

        $journal = json_encode(JournalAudit::where('table_cible', 'employes')->get()->toArray());
        $this->assertStringNotContainsString('987654321', $journal);
        $this->assertStringContainsString('***', $journal);
    }

    public function test_matricule_unique_par_entreprise_et_genere_si_absent(): void
    {
        $this->agir($this->acteur('alpha', 'rh'));
        $a = $this->postJson('/api/v1/employes', ['nom' => 'A', 'prenoms' => 'A', 'date_embauche' => '2026-01-01', 'matricule' => 'M001'])->assertCreated();
        $this->postJson('/api/v1/employes', ['nom' => 'B', 'prenoms' => 'B', 'date_embauche' => '2026-01-01', 'matricule' => 'M001'])->assertStatus(422);
        $auto = $this->postJson('/api/v1/employes', ['nom' => 'C', 'prenoms' => 'C', 'date_embauche' => '2026-01-01'])->assertCreated()->json('matricule');
        $this->assertStringStartsWith('EMP-', $auto);

        $this->agir($this->acteur('beta', 'rh'));
        $this->postJson('/api/v1/employes', ['nom' => 'D', 'prenoms' => 'D', 'date_embauche' => '2026-01-01', 'matricule' => 'M001'])->assertCreated();
    }

    public function test_pas_de_reference_vers_une_autre_entreprise(): void
    {
        $this->agir($this->acteur('beta', 'rh'));
        $uniteBeta = $this->postJson('/api/v1/organisation/unites', ['type' => 'direction', 'code' => 'DG', 'libelle' => ['fr' => 'DG'], 'date_debut' => '2026-01-01'])->json('id');

        $this->agir($this->acteur('alpha', 'rh'));
        $this->postJson('/api/v1/employes', ['nom' => 'X', 'prenoms' => 'X', 'date_embauche' => '2026-01-01', 'unite_org_id' => $uniteBeta])->assertStatus(422);
    }

    public function test_changement_d_unite_ou_d_emploi_alimente_le_parcours(): void
    {
        $this->agir($this->acteur('alpha', 'rh'));
        $u1 = $this->postJson('/api/v1/organisation/unites', ['type' => 'direction', 'code' => 'D1', 'libelle' => ['fr' => 'D1'], 'date_debut' => '2026-01-01'])->json('id');
        $u2 = $this->postJson('/api/v1/organisation/unites', ['type' => 'direction', 'code' => 'D2', 'libelle' => ['fr' => 'D2'], 'date_debut' => '2026-01-01'])->json('id');
        $id = $this->postJson('/api/v1/employes', ['nom' => 'A', 'prenoms' => 'A', 'date_embauche' => '2026-01-01', 'unite_org_id' => $u1])->json('id');

        $this->putJson("/api/v1/employes/$id", ['nom' => 'A', 'prenoms' => 'A', 'date_embauche' => '2026-01-01', 'unite_org_id' => $u2])->assertOk();
        $events = collect($this->getJson("/api/v1/employes/$id/parcours")->assertOk()->json())->pluck('evenement')->all();
        $this->assertSame(['embauche', 'mutation'], $events);
    }

    private function nouveauContrat(string $employeId, array $extra = [])
    {
        return $this->postJson("/api/v1/employes/$employeId/contrats", $extra + [
            'type' => 'CDI', 'date_debut' => '2026-01-01', 'salaire_base' => 300000,
        ]);
    }

    public function test_un_seul_contrat_actif_par_employe(): void
    {
        $e = $this->employe('alpha', 'A');
        $this->agir($this->acteur('alpha', 'rh'));

        $c1 = $this->nouveauContrat($e->id)->assertCreated()->json('id');
        $c2 = $this->nouveauContrat($e->id, ['date_debut' => '2026-06-01'])->assertCreated()->json('id');
        $this->postJson("/api/v1/contrats/$c1/activer")->assertOk();
        $this->postJson("/api/v1/contrats/$c2/activer")->assertStatus(422);
        $this->postJson("/api/v1/contrats/$c1/clore", ['date_fin' => '2026-05-31'])->assertOk();
        $this->postJson("/api/v1/contrats/$c2/activer")->assertOk();
    }

    public function test_regles_de_type_de_contrat(): void
    {
        $e = $this->employe('alpha', 'A');
        $this->agir($this->acteur('alpha', 'rh'));

        $this->nouveauContrat($e->id, ['type' => 'CDD'])->assertStatus(422);                       // CDD sans date de fin
        $this->nouveauContrat($e->id, ['type' => 'CDI', 'date_fin' => '2027-01-01'])->assertStatus(422);
        $this->nouveauContrat($e->id, ['type' => 'CDD', 'date_fin' => '2026-12-31'])->assertCreated();
    }

    public function test_avenant_conserve_avant_et_apres_et_modifie_le_contrat(): void
    {
        $e = $this->employe('alpha', 'A');
        $this->agir($this->acteur('alpha', 'rh'));
        $c = $this->nouveauContrat($e->id, ['categorie' => '7'])->json('id');
        $this->postJson("/api/v1/contrats/$c/avenants", ['date_effet' => '2026-03-01', 'objet' => 'x', 'modifications' => ['salaire_base' => 1]])->assertStatus(422); // brouillon
        $this->postJson("/api/v1/contrats/$c/activer")->assertOk();

        $a = $this->postJson("/api/v1/contrats/$c/avenants", [
            'date_effet' => '2026-03-01', 'objet' => 'Augmentation', 'modifications' => ['salaire_base' => 350000, 'categorie' => '8'],
        ])->assertCreated()->json();
        $this->assertEquals(300000, $a['avant']['salaire_base']);
        $this->assertEquals(350000, $a['apres']['salaire_base']);
        $this->assertSame('7', $a['avant']['categorie']);

        $contrat = $this->getJson("/api/v1/contrats/$c")->assertOk()->json();
        $this->assertEquals(350000, $contrat['salaire_base']);
        $this->assertSame('8', $contrat['categorie']);
        $this->assertCount(1, $contrat['avenants']);
        $this->assertStringNotContainsString('350000', DB::table('avenants')->value('apres'));
    }

    public function test_avenant_futur_appliqué_par_la_commande_planifiée(): void
    {
        $e = $this->employe('alpha', 'A');
        $this->agir($this->acteur('alpha', 'rh'));
        $c = $this->nouveauContrat($e->id)->json('id');
        $this->postJson("/api/v1/contrats/$c/activer");
        $this->postJson("/api/v1/contrats/$c/avenants", ['date_effet' => now()->addDays(10)->toDateString(), 'objet' => 'Futur', 'modifications' => ['salaire_base' => 400000]])->assertCreated();
        $this->assertEquals(300000, $this->getJson("/api/v1/contrats/$c")->json('salaire_base'));

        $this->travel(11)->days();
        $this->artisan('rhsoft:appliquer-avenants')->assertSuccessful();
        $this->assertEquals(400000, $this->getJson("/api/v1/contrats/$c")->json('salaire_base'));
    }

    public function test_alertes_fin_de_cdd_et_fin_d_essai(): void
    {
        $e1 = $this->employe('alpha', 'A');
        $e2 = $this->employe('alpha', 'B');
        $e3 = $this->employe('alpha', 'C');
        $this->agir($this->acteur('alpha', 'rh'));

        $cdd = $this->nouveauContrat($e1->id, ['type' => 'CDD', 'date_debut' => now()->subMonths(5)->toDateString(), 'date_fin' => now()->addDays(20)->toDateString()])->json('id');
        $essai = $this->nouveauContrat($e2->id, ['type' => 'CDI', 'date_debut' => now()->subMonths(2)->toDateString(), 'fin_essai' => now()->addDays(10)->toDateString()])->json('id');
        $loin = $this->nouveauContrat($e3->id, ['type' => 'CDD', 'date_debut' => now()->toDateString(), 'date_fin' => now()->addDays(300)->toDateString()])->json('id');
        foreach ([$cdd, $essai, $loin] as $id) {
            $this->postJson("/api/v1/contrats/$id/activer")->assertOk();
        }

        $alertes = $this->getJson('/api/v1/contrats/alertes?jours=60')->assertOk()->json();
        $this->assertSame(['fin_essai', 'fin_cdd'], array_column($alertes, 'type'));
        $this->assertSame(10, $alertes[0]['jours_restants']);
    }

    public function test_paie_voit_les_salaires_manager_et_employe_non(): void
    {
        $e = $this->employe('alpha', 'A');
        $this->agir($this->acteur('alpha', 'rh'));
        $c = $this->nouveauContrat($e->id)->json('id');

        $this->agir($this->acteur('alpha', 'paie'));
        $this->assertEquals(300000, $this->getJson("/api/v1/contrats/$c")->assertOk()->json('salaire_base'));

        // l'employé voit son propre contrat, salaire compris, mais pas celui d'un collègue
        $this->agir($this->acteur('alpha', 'employe', $e));
        $this->assertEquals(300000, $this->getJson("/api/v1/contrats/$c")->assertOk()->json('salaire_base'));
        $autre = $this->employe('alpha', 'B');
        $this->agir($this->acteur('alpha', 'employe', $autre));
        $this->getJson("/api/v1/contrats/$c")->assertStatus(404);
    }

    public function test_sortie_ferme_le_contrat_et_isolation_entre_entreprises(): void
    {
        $e = $this->employe('alpha', 'A');
        $this->agir($this->acteur('alpha', 'rh'));
        $c = $this->nouveauContrat($e->id)->json('id');
        $this->postJson("/api/v1/contrats/$c/activer");
        $this->postJson("/api/v1/employes/{$e->id}/sortie", ['date_sortie' => '2026-09-30', 'motif_sortie' => 'Démission'])->assertOk()->assertJsonPath('statut', 'sorti');
        $this->getJson("/api/v1/contrats/$c")->assertJsonPath('statut', 'clos')->assertJsonPath('date_fin', '2026-09-30');
        $this->nouveauContrat($e->id)->assertStatus(422);

        $this->agir($this->acteur('beta', 'rh'));
        $this->assertCount(0, $this->getJson('/api/v1/employes')->json('data'));
        $this->getJson("/api/v1/employes/{$e->id}")->assertStatus(404);
        $this->getJson("/api/v1/contrats/$c")->assertStatus(404);
    }
}
