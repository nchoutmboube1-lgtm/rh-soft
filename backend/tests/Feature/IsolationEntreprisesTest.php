<?php

namespace Tests\Feature;

use App\Models\Entreprise;
use App\Models\Utilisateur;
use App\Support\EntrepriseContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class IsolationEntreprisesTest extends TestCase
{
    use RefreshDatabase;

    private function entreprise(string $nom): Entreprise
    {
        return Entreprise::create(['code' => uniqid('e'), 'raison_sociale' => $nom, 'pays_code' => 'CM', 'devise' => 'XAF']);
    }

    private function utilisateur(Entreprise $e, string $email): Utilisateur
    {
        return EntrepriseContext::runAs($e->id, fn () => Utilisateur::create([
            'email' => $email,
            'mot_de_passe' => 'un-mot-de-passe-solide',
        ]));
    }

    protected function tearDown(): void
    {
        EntrepriseContext::clear();
        parent::tearDown();
    }

    public function test_une_entreprise_ne_voit_pas_les_donnees_d_une_autre(): void
    {
        $a = $this->entreprise('Entreprise A');
        $b = $this->entreprise('Entreprise B');
        $ua = $this->utilisateur($a, 'rh@a.test');
        $ub = $this->utilisateur($b, 'rh@b.test');

        EntrepriseContext::set($a->id);
        $this->assertSame([$ua->id], Utilisateur::pluck('id')->all());
        $this->assertNull(Utilisateur::find($ub->id));
        $this->assertSame(0, Utilisateur::where('email', 'rh@b.test')->count());

        EntrepriseContext::set($b->id);
        $this->assertSame([$ub->id], Utilisateur::pluck('id')->all());
    }

    public function test_impossible_d_ecrire_pour_une_autre_entreprise(): void
    {
        $a = $this->entreprise('Entreprise A');
        $b = $this->entreprise('Entreprise B');

        EntrepriseContext::set($a->id);
        $u = Utilisateur::create([
            'entreprise_id' => $b->id, // tentative de contournement
            'email' => 'x@a.test',
            'mot_de_passe' => 'un-mot-de-passe-solide',
        ]);

        $this->assertSame($a->id, $u->entreprise_id);
    }

    public function test_la_meme_adresse_e_mail_peut_exister_dans_deux_entreprises(): void
    {
        $a = $this->entreprise('Entreprise A');
        $b = $this->entreprise('Entreprise B');
        $this->utilisateur($a, 'directeur@exemple.test');
        $this->utilisateur($b, 'directeur@exemple.test');

        $this->assertSame(2, Utilisateur::count());
    }

    public function test_les_cles_sont_des_uuid_v7(): void
    {
        $e = $this->entreprise('Entreprise A');
        $this->assertSame(36, strlen($e->id));
        $this->assertSame('7', $e->id[14]);
    }
}
