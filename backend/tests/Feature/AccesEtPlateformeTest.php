<?php

namespace Tests\Feature;

use App\Models\Entreprise;
use App\Models\Role;
use App\Models\Utilisateur;
use App\Support\EntrepriseContext;
use Database\Seeders\RolesLivresSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AccesEtPlateformeTest extends TestCase
{
    use RefreshDatabase;

    const MDP = 'Un-mot-de-passe-solide-1';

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

    private function superAdmin(): Utilisateur
    {
        $u = Utilisateur::create(['entreprise_id' => null, 'email' => 'editeur@rhsoft.test', 'mot_de_passe' => self::MDP]);
        $u->roles()->attach(Role::where('code', 'super_admin')->value('id'));
        return $u;
    }

    private function nouvelleEntreprise(string $code): void
    {
        Sanctum::actingAs($this->superAdmin(), ['*']);
        $this->postJson('/api/v1/plateforme/entreprises', [
            'code' => $code, 'raison_sociale' => strtoupper($code), 'pays_code' => 'CM', 'devise' => 'XAF',
            'langue_defaut' => 'fr', 'admin_email' => "admin@$code.test", 'admin_mot_de_passe' => self::MDP,
        ])->assertCreated();
    }

    public function test_le_super_admin_cree_deux_entreprises_qui_ne_se_voient_pas(): void
    {
        $this->nouvelleEntreprise('alpha');
        $this->nouvelleEntreprise('beta');

        $jeton = $this->postJson('/api/v1/auth/connexion', ['entreprise' => 'alpha', 'email' => 'admin@alpha.test', 'mot_de_passe' => self::MDP])
            ->assertJson(['etape' => '2fa_a_configurer']); // un administrateur doit avoir la 2FA

        // On teste l'isolation avec un jeton complet posé directement.
        $adminAlpha = Utilisateur::withoutGlobalScopes()->where('email', 'admin@alpha.test')->first();
        Sanctum::actingAs($adminAlpha, ['*']);

        $liste = $this->getJson('/api/v1/acces/utilisateurs')->assertOk()->json('data');
        $this->assertCount(1, $liste);
        $this->assertSame('admin@alpha.test', $liste[0]['email']);

        // Un administrateur de client ne peut pas lister ni créer d'entreprise.
        $this->getJson('/api/v1/plateforme/entreprises')->assertStatus(403);
        $this->postJson('/api/v1/plateforme/entreprises', [])->assertStatus(403);
    }

    public function test_l_administrateur_cree_un_utilisateur_avec_mot_de_passe_de_12_caracteres(): void
    {
        $this->nouvelleEntreprise('alpha');
        Sanctum::actingAs(Utilisateur::withoutGlobalScopes()->where('email', 'admin@alpha.test')->first(), ['*']);
        $roleEmploye = Role::where('code', 'employe')->value('id');

        $this->postJson('/api/v1/acces/utilisateurs', ['email' => 'a@alpha.test', 'mot_de_passe' => 'court1', 'roles' => [$roleEmploye]])
            ->assertStatus(422);
        $this->postJson('/api/v1/acces/utilisateurs', ['email' => 'a@alpha.test', 'mot_de_passe' => self::MDP, 'roles' => [$roleEmploye]])
            ->assertCreated();
    }

    public function test_un_administrateur_de_client_ne_peut_pas_donner_le_role_super_admin(): void
    {
        $this->nouvelleEntreprise('alpha');
        Sanctum::actingAs(Utilisateur::withoutGlobalScopes()->where('email', 'admin@alpha.test')->first(), ['*']);

        $this->postJson('/api/v1/acces/utilisateurs', [
            'email' => 'x@alpha.test', 'mot_de_passe' => self::MDP, 'roles' => [Role::where('code', 'super_admin')->value('id')],
        ])->assertStatus(403);
    }

    public function test_roles_livres_non_modifiables_et_role_personnalise_cloisonne(): void
    {
        $this->nouvelleEntreprise('alpha');
        $this->nouvelleEntreprise('beta');
        Sanctum::actingAs(Utilisateur::withoutGlobalScopes()->where('email', 'admin@alpha.test')->first(), ['*']);

        $livre = Role::where('code', 'rh')->value('id');
        $this->putJson("/api/v1/acces/roles/$livre/permissions", ['permissions' => [['module' => 'paie', 'niveau' => 'lecture', 'perimetre' => 'entreprise']]])
            ->assertStatus(403);

        $role = $this->postJson('/api/v1/acces/roles', ['code' => 'assistant_rh', 'libelle' => ['fr' => 'Assistant RH']])->assertCreated()->json();
        $this->putJson("/api/v1/acces/roles/{$role['id']}/permissions", ['permissions' => [['module' => 'employes', 'niveau' => 'lecture', 'perimetre' => 'direction']]])
            ->assertOk();

        // Beta ne voit pas le rôle d'Alpha
        Sanctum::actingAs(Utilisateur::withoutGlobalScopes()->where('email', 'admin@beta.test')->first(), ['*']);
        $codes = collect($this->getJson('/api/v1/acces/roles')->assertOk()->json())->pluck('code');
        $this->assertNotContains('assistant_rh', $codes);
        $this->assertContains('rh', $codes);
    }

    public function test_le_journal_d_audit_est_lisible_par_le_rh_et_limite_a_son_entreprise(): void
    {
        $this->nouvelleEntreprise('alpha');
        $this->nouvelleEntreprise('beta');
        $rh = EntrepriseContext::runAs(Entreprise::where('code', 'alpha')->value('id'), function () {
            $u = Utilisateur::create(['email' => 'rh@alpha.test', 'mot_de_passe' => self::MDP]);
            $u->roles()->attach(Role::where('code', 'rh')->value('id'));
            return $u;
        });
        Sanctum::actingAs($rh, ['*']);

        $lignes = $this->getJson('/api/v1/audit')->assertOk()->json('data');
        $this->assertNotEmpty($lignes);
        $alpha = Entreprise::where('code', 'alpha')->value('id');
        foreach ($lignes as $l) {
            $this->assertSame($alpha, $l['entreprise_id']);
        }
    }

    public function test_le_super_admin_doit_choisir_une_entreprise_pour_les_modules_metier(): void
    {
        $this->nouvelleEntreprise('alpha');
        Sanctum::actingAs($this->superAdmin2(), ['*']);

        $this->getJson('/api/v1/employes')->assertStatus(400)->assertJson(['erreur' => 'entreprise_requise']);
        $this->getJson('/api/v1/employes', ['X-Entreprise' => 'alpha'])->assertOk();
        $this->getJson('/api/v1/plateforme/entreprises')->assertOk();
    }

    private function superAdmin2(): Utilisateur
    {
        return Utilisateur::withoutGlobalScopes()->where('email', 'editeur@rhsoft.test')->first();
    }

    public function test_le_super_admin_dans_une_entreprise_ne_peut_pas_creer_de_doublon_d_e_mail_ni_de_role(): void
    {
        $this->nouvelleEntreprise('alpha');
        Sanctum::actingAs($this->superAdmin2(), ['*']);
        $role = Role::where('code', 'employe')->value('id');
        $corps = ['email' => 'dup@alpha.test', 'mot_de_passe' => self::MDP, 'roles' => [$role]];

        $this->postJson('/api/v1/acces/utilisateurs', $corps, ['X-Entreprise' => 'alpha'])->assertCreated();
        $this->postJson('/api/v1/acces/utilisateurs', $corps, ['X-Entreprise' => 'alpha'])->assertStatus(422);

        $r = ['code' => 'assistant', 'libelle' => ['fr' => 'Assistant']];
        $this->postJson('/api/v1/acces/roles', $r, ['X-Entreprise' => 'alpha'])->assertCreated();
        $this->postJson('/api/v1/acces/roles', $r, ['X-Entreprise' => 'alpha'])->assertStatus(422);
    }
}
