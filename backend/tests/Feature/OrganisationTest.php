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

class OrganisationTest extends TestCase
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

    private function acteur(string $code, string $role = 'rh'): Utilisateur
    {
        $e = Entreprise::where('code', $code)->first()
            ?? Entreprise::create(['code' => $code, 'raison_sociale' => $code, 'pays_code' => 'CM', 'devise' => 'XAF']);
        return EntrepriseContext::runAs($e->id, function () use ($role, $code) {
            $u = Utilisateur::create(['email' => "$role@$code.test", 'mot_de_passe' => 'Un-mot-de-passe-solide-1']);
            $u->roles()->attach(Role::where('code', $role)->whereNull('entreprise_id')->value('id'));
            return $u;
        });
    }

    private function unite(array $extra = [])
    {
        return $this->postJson('/api/v1/organisation/unites', $extra + [
            'type' => 'direction', 'code' => 'DG', 'libelle' => ['fr' => 'Direction générale'], 'date_debut' => '2026-01-01',
        ]);
    }

    public function test_arbre_organigramme_et_historisation(): void
    {
        Sanctum::actingAs($this->acteur('alpha'), ['*']);
        $dg = $this->unite()->assertCreated()->json('id');
        $drh = $this->unite(['type' => 'departement', 'code' => 'DRH', 'libelle' => ['fr' => 'Ressources humaines'], 'parent_id' => $dg])->assertCreated()->json('id');
        $this->unite(['type' => 'service', 'code' => 'PAIE', 'libelle' => ['fr' => 'Paie'], 'parent_id' => $drh])->assertCreated();

        $arbre = $this->getJson('/api/v1/organisation/arbre')->assertOk()->json();
        $this->assertSame('DG', $arbre[0]['code']);
        $this->assertSame('DRH', $arbre[0]['enfants'][0]['code']);
        $this->assertSame('PAIE', $arbre[0]['enfants'][0]['enfants'][0]['code']);

        // On ne ferme pas une unité qui a encore des enfants actifs
        $this->postJson("/api/v1/organisation/unites/$dg/fermer", ['date_fin' => '2026-06-30'])->assertStatus(422);
    }

    public function test_fermer_une_unite_la_retire_de_l_organigramme_courant_mais_pas_de_l_historique(): void
    {
        Sanctum::actingAs($this->acteur('alpha'), ['*']);
        $id = $this->unite(['code' => 'DX'])->json('id');
        $this->postJson("/api/v1/organisation/unites/$id/fermer", ['date_fin' => '2026-03-31'])->assertOk();

        $this->assertCount(0, $this->getJson('/api/v1/organisation/arbre')->json());
        $this->assertCount(1, $this->getJson('/api/v1/organisation/arbre?date=2026-02-01')->json());
        $this->assertCount(1, $this->getJson('/api/v1/organisation/unites?historique=1')->json());
    }

    public function test_pas_de_boucle_dans_l_organigramme(): void
    {
        Sanctum::actingAs($this->acteur('alpha'), ['*']);
        $a = $this->unite(['code' => 'A'])->json('id');
        $b = $this->unite(['code' => 'B', 'type' => 'service', 'parent_id' => $a])->json('id');

        $this->putJson("/api/v1/organisation/unites/$a", [
            'type' => 'direction', 'code' => 'A', 'libelle' => ['fr' => 'A'], 'date_debut' => '2026-01-01', 'parent_id' => $b,
        ])->assertStatus(422);
    }

    public function test_etablissement_avec_numero_cnps_emploi_et_referentiel(): void
    {
        Sanctum::actingAs($this->acteur('alpha'), ['*']);

        $this->postJson('/api/v1/organisation/etablissements', ['nom' => 'Siège Douala', 'ville' => 'Douala', 'n_employeur_cnps' => '123456789'])
            ->assertCreated()->assertJsonPath('n_employeur_cnps', '123456789');
        $this->postJson('/api/v1/organisation/emplois', ['code' => 'COMPTA', 'intitule' => ['fr' => 'Comptable'], 'categorie' => '8', 'echelon' => 'B', 'salaire_minimum' => 150000])
            ->assertCreated();
        $this->postJson('/api/v1/organisation/emplois', ['code' => 'COMPTA', 'intitule' => ['fr' => 'Autre']])->assertStatus(422); // code unique
        $this->postJson('/api/v1/organisation/referentiels', ['type' => 'ferie', 'code' => 'FETE_NAT', 'libelle' => ['fr' => 'Fête nationale', 'en' => 'National Day'], 'valeur' => ['mois' => 5, 'jour' => 20]])
            ->assertCreated();
        $this->postJson('/api/v1/organisation/referentiels', ['type' => 'inconnu', 'code' => 'X', 'libelle' => ['fr' => 'X']])->assertStatus(422);

        $this->assertCount(1, $this->getJson('/api/v1/organisation/referentiels?type=ferie')->json());
    }

    public function test_deux_entreprises_ne_voient_pas_leur_organisation(): void
    {
        Sanctum::actingAs($this->acteur('alpha'), ['*']);
        $this->unite(['code' => 'DG'])->assertCreated();
        $this->postJson('/api/v1/organisation/etablissements', ['nom' => 'Siège alpha'])->assertCreated();

        $this->app['auth']->forgetGuards();
        Sanctum::actingAs($this->acteur('beta'), ['*']);
        $this->assertCount(0, $this->getJson('/api/v1/organisation/unites')->json());
        $this->assertCount(0, $this->getJson('/api/v1/organisation/etablissements')->json());
        // même code d'unité autorisé chez beta
        $this->unite(['code' => 'DG'])->assertCreated();
    }

    public function test_manager_lit_l_organigramme_mais_ne_peut_pas_le_modifier(): void
    {
        Sanctum::actingAs($this->acteur('alpha', 'manager'), ['*']);
        $this->getJson('/api/v1/organisation/arbre')->assertOk();
        $this->unite()->assertStatus(403);
        $this->postJson('/api/v1/organisation/etablissements', ['nom' => 'X'])->assertStatus(403);
    }

    public function test_employe_n_a_pas_acces_a_l_organisation(): void
    {
        Sanctum::actingAs($this->acteur('alpha', 'employe'), ['*']);
        $this->getJson('/api/v1/organisation/arbre')->assertStatus(403);
    }

    public function test_les_modifications_sont_dans_le_journal_d_audit(): void
    {
        Sanctum::actingAs($this->acteur('alpha'), ['*']);
        $id = $this->postJson('/api/v1/organisation/etablissements', ['nom' => 'Siège', 'n_employeur_cnps' => '111'])->json('id');
        $this->putJson("/api/v1/organisation/etablissements/$id", ['nom' => 'Siège', 'n_employeur_cnps' => '222'])->assertOk();

        $ligne = \App\Models\JournalAudit::where('table_cible', 'etablissements')->where('action', 'modification')->first();
        $this->assertSame(['n_employeur_cnps' => '111'], $ligne->avant);
        $this->assertSame(['n_employeur_cnps' => '222'], $ligne->apres);
        $this->assertNotNull($ligne->utilisateur_id);
    }
}
