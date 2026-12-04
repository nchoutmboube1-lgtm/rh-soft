<?php

namespace Tests\Feature;

use App\Models\Employe;
use App\Models\Entreprise;
use App\Models\Role;
use App\Models\Utilisateur;
use Database\Seeders\RolesLivresSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class TableauDeBordTest extends TestCase
{
    use RefreshDatabase;

    public function test_indicateurs_limites_au_perimetre(): void
    {
        $this->seed(RolesLivresSeeder::class);
        $e = Entreprise::create(['code' => 'demo', 'raison_sociale' => 'Demo', 'pays_code' => 'CM', 'devise' => 'XAF']);
        \App\Support\EntrepriseContext::set($e->id);
        foreach (['A', 'B', 'C'] as $n) {
            Employe::create(['matricule' => $n, 'nom' => $n, 'prenoms' => 'x', 'date_embauche' => now()->subDays(5)->toDateString()]);
        }
        $u = Utilisateur::create(['entreprise_id' => $e->id, 'email' => 'rh@demo.test', 'mot_de_passe' => 'Mot-de-passe-2026x']);
        $u->roles()->attach(Role::withoutGlobalScopes()->where('code', 'rh')->whereNull('entreprise_id')->value('id'));
        Sanctum::actingAs($u, ['*']);
        $this->getJson('/api/v1/tableau-de-bord')->assertOk()->assertJson(['effectif_actif' => 3, 'entrees_30j' => 3]);
    }
}
