<?php

namespace Tests\Feature;

use App\Models\Employe;
use App\Models\Entreprise;
use App\Models\Role;
use App\Models\Utilisateur;
use App\Support\EntrepriseContext;
use Database\Seeders\RolesLivresSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ParametresEtComptesTest extends TestCase
{
    use RefreshDatabase;

    const MDP = 'Un-mot-de-passe-solide-1';

    private Entreprise $ent;

    protected function setUp(): void
    {
        parent::setUp();
        config(['rhsoft.deux_facteurs_obligatoire' => false]);
        $this->seed(RolesLivresSeeder::class);
        $this->ent = Entreprise::create(['code' => 'acme', 'raison_sociale' => 'ACME', 'pays_code' => 'CM', 'devise' => 'XAF']);
    }

    protected function tearDown(): void
    {
        EntrepriseContext::clear();
        parent::tearDown();
    }

    private function compte(string $role, string $email = null): Utilisateur
    {
        return EntrepriseContext::runAs($this->ent->id, function () use ($role, $email) {
            $u = Utilisateur::create(['email' => $email ?? "$role@acme.test", 'mot_de_passe' => self::MDP]);
            $u->roles()->attach(Role::where('code', $role)->whereNull('entreprise_id')->value('id'));
            return $u;
        });
    }

    public function test_code_entreprise_insensible_a_la_casse_et_entreprise_suspendue_refusee(): void
    {
        $this->compte('employe');
        $this->postJson('/api/v1/auth/connexion', ['entreprise' => ' ACME ', 'email' => 'employe@acme.test', 'mot_de_passe' => self::MDP])
            ->assertOk()->assertJson(['etape' => 'connecte']);

        $this->ent->update(['statut' => 'suspendu']);
        $this->postJson('/api/v1/auth/connexion', ['entreprise' => 'acme', 'email' => 'employe@acme.test', 'mot_de_passe' => self::MDP])
            ->assertStatus(403)->assertJson(['erreur' => 'entreprise_suspendue']);
    }

    public function test_jeton_refuse_quand_l_entreprise_est_suspendue(): void
    {
        Sanctum::actingAs($this->compte('administrateur'), ['*']);
        $this->getJson('/api/v1/auth/moi')->assertOk();
        $this->ent->update(['statut' => 'suspendu']);
        $this->getJson('/api/v1/auth/moi')->assertStatus(403);
    }

    public function test_changer_son_mot_de_passe(): void
    {
        $u = $this->compte('employe');
        Sanctum::actingAs($u, ['*']);
        $this->putJson('/api/v1/auth/mot-de-passe', ['ancien' => 'faux', 'nouveau' => 'Nouveau-mdp-2026', 'nouveau_confirmation' => 'Nouveau-mdp-2026'])
            ->assertStatus(422)->assertJson(['erreur' => 'ancien_mot_de_passe_invalide']);
        $this->putJson('/api/v1/auth/mot-de-passe', ['ancien' => self::MDP, 'nouveau' => 'court', 'nouveau_confirmation' => 'court'])->assertStatus(422);
        $this->putJson('/api/v1/auth/mot-de-passe', ['ancien' => self::MDP, 'nouveau' => 'Nouveau-mdp-2026', 'nouveau_confirmation' => 'Nouveau-mdp-2026'])->assertNoContent();
        $this->postJson('/api/v1/auth/connexion', ['entreprise' => 'acme', 'email' => 'employe@acme.test', 'mot_de_passe' => 'Nouveau-mdp-2026'])->assertOk();
    }

    public function test_parametres_entreprise_et_logo(): void
    {
        Storage::fake('local');
        Sanctum::actingAs($this->compte('administrateur'), ['*']);
        $this->putJson('/api/v1/entreprise', ['sigle' => 'AC', 'theme' => 'vif', 'langue_defaut' => 'en'])->assertOk()->assertJson(['sigle' => 'AC', 'theme' => 'vif']);
        $this->putJson('/api/v1/entreprise', ['theme' => 'inconnu'])->assertStatus(422);

        $this->post('/api/v1/entreprise/logo', ['logo' => UploadedFile::fake()->image('logo.png', 120, 120)], ['Accept' => 'application/json'])->assertOk();
        $logo = $this->ent->fresh()->logo;
        $this->assertStringStartsWith('/api/v1/auth/entreprise/acme/logo', $logo);
        $this->get('/api/v1/auth/entreprise/acme/logo')->assertOk();
        $this->post('/api/v1/entreprise/logo', ['logo' => UploadedFile::fake()->create('x.svg', 3, 'image/svg+xml')], ['Accept' => 'application/json'])->assertStatus(422);
        $this->deleteJson('/api/v1/entreprise/logo')->assertOk()->assertJson(['logo' => null]);
        $this->get('/api/v1/auth/entreprise/acme/logo')->assertNotFound();
    }

    public function test_la_rh_ne_modifie_pas_les_parametres(): void
    {
        Sanctum::actingAs($this->compte('rh'), ['*']);
        $this->getJson('/api/v1/entreprise')->assertOk();
        $this->putJson('/api/v1/entreprise', ['theme' => 'vif'])->assertForbidden();
    }

    public function test_desactiver_reinitialiser_et_lier_un_compte(): void
    {
        $admin = $this->compte('administrateur');
        $emp = $this->compte('employe');
        $autre = Entreprise::create(['code' => 'beta', 'raison_sociale' => 'B', 'pays_code' => 'CM', 'devise' => 'XAF']);
        $etranger = EntrepriseContext::runAs($autre->id, fn () => Employe::create(['matricule' => 'X1', 'nom' => 'X', 'prenoms' => 'Y', 'date_embauche' => '2024-01-01']));
        Sanctum::actingAs($admin, ['*']);

        $this->putJson("/api/v1/acces/utilisateurs/{$emp->id}", ['employe_id' => $etranger->id])->assertStatus(422);
        $this->putJson("/api/v1/acces/utilisateurs/{$admin->id}", ['actif' => false])->assertStatus(422);
        $this->putJson("/api/v1/acces/utilisateurs/{$emp->id}", ['actif' => false])->assertOk();
        $this->postJson('/api/v1/auth/connexion', ['entreprise' => 'acme', 'email' => 'employe@acme.test', 'mot_de_passe' => self::MDP])->assertStatus(401);

        $this->putJson("/api/v1/acces/utilisateurs/{$emp->id}", ['actif' => true])->assertOk();
        $this->postJson("/api/v1/acces/utilisateurs/{$emp->id}/mot-de-passe", ['mot_de_passe' => 'Provisoire-2026-ok'])->assertNoContent();
        $this->postJson('/api/v1/auth/connexion', ['entreprise' => 'acme', 'email' => 'employe@acme.test', 'mot_de_passe' => 'Provisoire-2026-ok'])->assertOk();
    }

    public function test_pas_de_boucle_de_managers(): void
    {
        Sanctum::actingAs($this->compte('rh'), ['*']);
        $a = $this->postJson('/api/v1/employes', ['nom' => 'A', 'prenoms' => 'a', 'date_embauche' => '2024-01-01'])->assertCreated()->json('id');
        $b = $this->postJson('/api/v1/employes', ['nom' => 'B', 'prenoms' => 'b', 'date_embauche' => '2024-01-01', 'manager_id' => $a])->assertCreated()->json('id');
        $this->putJson("/api/v1/employes/$a", ['nom' => 'A', 'prenoms' => 'a', 'date_embauche' => '2024-01-01', 'manager_id' => $b])
            ->assertStatus(422)->assertJson(['message' => 'boucle_manager']);
    }

    public function test_installation_refuse_un_pays_sans_pack(): void
    {
        $sa = Utilisateur::create(['entreprise_id' => null, 'email' => 'sa@x.test', 'mot_de_passe' => self::MDP]);
        $sa->roles()->attach(Role::where('code', 'super_admin')->value('id'));
        Sanctum::actingAs($sa, ['*']);
        $base = ['code' => 'gamma', 'raison_sociale' => 'G', 'langue_defaut' => 'fr', 'admin_email' => 'a@g.test', 'admin_mot_de_passe' => self::MDP];
        $this->postJson('/api/v1/plateforme/entreprises', $base + ['pays_code' => 'SN'])->assertStatus(422);
        $this->postJson('/api/v1/plateforme/entreprises', $base + ['pays_code' => 'CM', 'theme' => 'clair'])->assertCreated()->assertJson(['devise' => 'XAF', 'theme' => 'clair']);
        $this->getJson('/api/v1/plateforme/pays')->assertOk()->assertJsonFragment(['code' => 'CM']);
        $id = Entreprise::where('code', 'gamma')->value('id');
        $this->putJson("/api/v1/plateforme/entreprises/$id", ['statut' => 'suspendu'])->assertOk();
        $this->getJson('/api/v1/plateforme/entreprises')->assertOk()->assertJsonFragment(['code' => 'gamma', 'statut' => 'suspendu']);
    }
}
