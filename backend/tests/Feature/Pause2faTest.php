<?php

namespace Tests\Feature;

use App\Models\Entreprise;
use App\Models\Role;
use App\Models\Utilisateur;
use Database\Seeders\RolesLivresSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class Pause2faTest extends TestCase
{
    use RefreshDatabase;

    private function admin(): void
    {
        $this->seed(RolesLivresSeeder::class);
        $e = Entreprise::create(['code' => 'demo', 'raison_sociale' => 'Demo', 'pays_code' => 'CM', 'devise' => 'XAF']);
        $u = Utilisateur::create(['entreprise_id' => $e->id, 'email' => 'a@demo.test', 'mot_de_passe' => 'Mot-de-passe-2026x']);
        $u->roles()->attach(Role::withoutGlobalScopes()->where('code', 'administrateur')->whereNull('entreprise_id')->value('id'));
    }

    public function test_2fa_obligatoire_par_defaut_et_en_pause_si_desactivee(): void
    {
        $this->admin();
        $corps = ['entreprise' => 'demo', 'email' => 'a@demo.test', 'mot_de_passe' => 'Mot-de-passe-2026x'];
        $this->postJson('/api/v1/auth/connexion', $corps)->assertJson(['etape' => '2fa_a_configurer']);
        config(['rhsoft.deux_facteurs_obligatoire' => false]);
        $this->postJson('/api/v1/auth/connexion', $corps)->assertJson(['etape' => 'connecte']);
    }
}
