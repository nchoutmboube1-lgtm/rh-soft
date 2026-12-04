<?php

namespace Tests\Feature;

use App\Models\Entreprise;
use App\Models\Role;
use App\Models\Utilisateur;
use App\Support\EntrepriseContext;
use Database\Seeders\RolesLivresSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PragmaRX\Google2FA\Google2FA;
use Tests\TestCase;

class ConnexionTest extends TestCase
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

    private function entreprise(string $code): Entreprise
    {
        return Entreprise::create(['code' => $code, 'raison_sociale' => strtoupper($code), 'pays_code' => 'CM', 'devise' => 'XAF']);
    }

    private function utilisateur(Entreprise $e, string $email, string $role, array $extra = []): Utilisateur
    {
        return EntrepriseContext::runAs($e->id, function () use ($email, $role, $extra) {
            $u = Utilisateur::create(['email' => $email, 'mot_de_passe' => self::MDP] + $extra);
            $u->roles()->attach(Role::where('code', $role)->whereNull('entreprise_id')->value('id'));
            return $u;
        });
    }

    private function connexion(string $entreprise, string $email, string $mdp = self::MDP)
    {
        return $this->postJson('/api/v1/auth/connexion', ['entreprise' => $entreprise, 'email' => $email, 'mot_de_passe' => $mdp]);
    }

    public function test_un_employe_se_connecte_sans_2fa_et_lit_ses_droits(): void
    {
        $e = $this->entreprise('acme');
        $this->utilisateur($e, 'emp@acme.test', 'employe');

        $jeton = $this->connexion('acme', 'emp@acme.test')->assertOk()->assertJson(['etape' => 'connecte'])->json('jeton');

        $moi = $this->withToken($jeton)->getJson('/api/v1/auth/moi')->assertOk();
        $moi->assertJsonPath('droits.employes.perimetre', 'soi');
        $moi->assertJsonPath('droits.remuneration.niveau', 'aucun');
    }

    public function test_blocage_apres_trois_echecs(): void
    {
        $e = $this->entreprise('acme');
        $this->utilisateur($e, 'emp@acme.test', 'employe');

        for ($i = 0; $i < 3; $i++) {
            $this->connexion('acme', 'emp@acme.test', 'mauvais')->assertStatus(401);
        }
        // Même avec le bon mot de passe, le compte est bloqué.
        $this->connexion('acme', 'emp@acme.test')->assertStatus(423)->assertJson(['erreur' => 'compte_bloque']);

        $this->travel(16)->minutes();
        $this->connexion('acme', 'emp@acme.test')->assertOk();
    }

    public function test_utilisateur_inconnu_meme_reponse_que_mauvais_mot_de_passe(): void
    {
        $e = $this->entreprise('acme');
        $this->utilisateur($e, 'emp@acme.test', 'employe');

        $a = $this->connexion('acme', 'inconnu@acme.test');
        $b = $this->connexion('acme', 'emp@acme.test', 'mauvais');
        $this->assertSame($a->getStatusCode(), $b->getStatusCode());
        $this->assertSame($a->json(), $b->json());
    }

    public function test_un_compte_d_une_entreprise_ne_se_connecte_pas_dans_une_autre(): void
    {
        $this->utilisateur($this->entreprise('acme'), 'emp@acme.test', 'employe');
        $this->entreprise('autre');

        $this->connexion('autre', 'emp@acme.test')->assertStatus(401);
    }

    public function test_le_rh_doit_configurer_puis_utiliser_la_double_authentification(): void
    {
        $e = $this->entreprise('acme');
        $this->utilisateur($e, 'rh@acme.test', 'rh');

        // 1. Connexion : jeton restreint
        $r = $this->connexion('acme', 'rh@acme.test')->assertOk()->assertJson(['etape' => '2fa_a_configurer']);
        $restreint = $r->json('jeton');
        $this->withToken($restreint)->getJson('/api/v1/auth/moi')->assertStatus(403)->assertJson(['erreur' => '2fa_a_configurer']);

        // 2. Préparation et confirmation
        $secret = $this->withToken($restreint)->postJson('/api/v1/auth/2fa/preparer')->assertOk()->json('secret');
        $code = (new Google2FA())->getCurrentOtp($secret);
        $complet = $this->withToken($restreint)->postJson('/api/v1/auth/2fa/confirmer', ['code' => $code])
            ->assertOk()->assertJson(['etape' => 'connecte'])->json('jeton');
        $this->app['auth']->forgetGuards(); // chaque requête réelle repart d'un état vierge
        $this->withToken($complet)->getJson('/api/v1/auth/moi')->assertOk();

        // 3. Connexions suivantes : code demandé
        $defi = $this->connexion('acme', 'rh@acme.test')->assertJson(['etape' => '2fa_requise'])->json('defi');
        $this->postJson('/api/v1/auth/2fa/verifier', ['defi' => $defi, 'code' => '000000'])->assertStatus(401);
        $this->postJson('/api/v1/auth/2fa/verifier', ['defi' => $defi, 'code' => (new Google2FA())->getCurrentOtp($secret)])
            ->assertOk()->assertJson(['etape' => 'connecte']);
    }

    public function test_deconnexion_apres_30_minutes_d_inactivite(): void
    {
        $e = $this->entreprise('acme');
        $this->utilisateur($e, 'emp@acme.test', 'employe');
        $jeton = $this->connexion('acme', 'emp@acme.test')->json('jeton');

        $this->withToken($jeton)->getJson('/api/v1/auth/moi')->assertOk();
        $this->app['auth']->forgetGuards();
        $this->travel(31)->minutes();
        $this->withToken($jeton)->getJson('/api/v1/auth/moi')->assertStatus(401);
    }

    public function test_un_manager_n_a_aucun_droit_sur_la_remuneration_ni_l_acces(): void
    {
        $e = $this->entreprise('acme');
        $this->utilisateur($e, 'm@acme.test', 'manager');
        $jeton = $this->connexion('acme', 'm@acme.test')->json('jeton');

        $this->withToken($jeton)->getJson('/api/v1/acces/utilisateurs')->assertStatus(403);
        $this->withToken($jeton)->getJson('/api/v1/audit')->assertStatus(403);
        $this->withToken($jeton)->getJson('/api/v1/auth/moi')
            ->assertJsonPath('droits.remuneration.niveau', 'aucun')
            ->assertJsonPath('droits.employes.perimetre', 'equipe');
    }
}
