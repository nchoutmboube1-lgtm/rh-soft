<?php

namespace Tests\Feature;

use App\Models\Entreprise;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class Connexion2Test extends TestCase
{
    use RefreshDatabase;

    public function test_identite_publique_de_l_entreprise_sans_donnee_sensible(): void
    {
        Entreprise::create(['code' => 'demo', 'raison_sociale' => 'Demo SARL', 'pays_code' => 'CM', 'devise' => 'XAF', 'logo' => 'https://exemple.test/logo.png']);
        $r = $this->getJson('/api/v1/auth/entreprise/DEMO')->assertOk();
        $r->assertJson(['raison_sociale' => 'Demo SARL', 'logo' => 'https://exemple.test/logo.png']);
        $this->assertArrayNotHasKey('n_contribuable', $r->json());
        $this->getJson('/api/v1/auth/entreprise/inconnue')->assertNotFound();
    }
}
