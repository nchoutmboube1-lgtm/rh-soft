<?php

namespace Tests\Feature;

use App\Models\Conge;
use App\Models\Employe;
use App\Models\Entreprise;
use App\Models\FeuilleTemps;
use App\Models\Notification;
use App\Models\Role;
use App\Models\Utilisateur;
use App\Support\EntrepriseContext;
use Database\Seeders\RolesLivresSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class TempsCongesWorkflowsTest extends TestCase
{
    use RefreshDatabase;

    private Entreprise $ent;
    private Employe $chef;
    private Employe $emp;
    private Utilisateur $uChef;
    private Utilisateur $uEmp;
    private Utilisateur $uRh;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now()->setDate(2026, 12, 5)->setTime(9, 0));
        config(['rhsoft.deux_facteurs_obligatoire' => false]);
        $this->seed(RolesLivresSeeder::class);
        $this->ent = Entreprise::create(['code' => 'acme', 'raison_sociale' => 'ACME SARL', 'pays_code' => 'CM', 'devise' => 'XAF', 'langue_defaut' => 'fr']);
        $this->chef = $this->employe('CHEF');
        $this->emp = $this->employe('EMPLOYE', ['manager_id' => $this->chef->id]);
        $this->uChef = $this->compte('manager', $this->chef);
        $this->uEmp = $this->compte('employe', $this->emp);
        $this->uRh = $this->compte('rh');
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
        return $this->dans(fn () => Employe::create(['matricule' => 'M-'.$nom, 'nom' => $nom, 'prenoms' => 'Test', 'date_embauche' => '2022-01-10', 'statut' => 'actif'] + $plus));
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

    public function test_demande_de_conge_validee_par_le_manager_puis_les_rh(): void
    {
        $this->enTantQue($this->uEmp);
        $sim = $this->postJson('/api/v1/conges/simuler', ['type' => 'annuel', 'date_debut' => '2026-12-14', 'date_fin' => '2026-12-19'])->assertOk()->json();
        $this->assertEquals(6, $sim['jours']); // lundi → samedi, jours ouvrables
        $this->assertSame(['manager', 'role'], collect($sim['circuit'])->pluck('type')->all());
        $this->assertEquals(16.5, $sim['solde_actuel']);

        $c = $this->postJson('/api/v1/conges', ['type' => 'annuel', 'date_debut' => '2026-12-14', 'date_fin' => '2026-12-19'])->assertCreated()->json();
        $this->postJson('/api/v1/conges', ['type' => 'annuel', 'date_debut' => '2026-12-18', 'date_fin' => '2026-12-21'])->assertStatus(422)->assertJson(['message' => 'conge_chevauchement']);
        $this->getJson('/api/v1/demandes/a-valider')->assertOk()->assertJsonCount(0);
        $this->postJson("/api/v1/demandes/{$c['demande_id']}/valider")->assertForbidden();

        $this->enTantQue($this->uChef);
        $liste = $this->getJson('/api/v1/demandes/a-valider')->assertOk()->assertJsonCount(1)->json();
        $this->assertEquals(10.5, $liste[0]['solde_apres']);
        $this->postJson("/api/v1/demandes/{$c['demande_id']}/valider")->assertOk()->assertJson(['statut' => 'en_attente', 'etape' => 1]);
        $this->getJson('/api/v1/demandes/a-valider')->assertJsonCount(0);

        $this->enTantQue($this->uRh);
        $this->getJson('/api/v1/demandes/a-valider')->assertJsonCount(1);
        $this->postJson("/api/v1/demandes/{$c['demande_id']}/valider", ['commentaire' => 'Bon congé'])->assertOk()->assertJson(['statut' => 'validee']);
        $this->assertSame('valide', $this->dans(fn () => Conge::find($c['id'])->statut));
        $hist = $this->getJson("/api/v1/demandes/{$c['demande_id']}")->assertOk()->json('historique');
        $this->assertSame(['creee', 'validee', 'validee'], array_column($hist, 'action'));

        $this->enTantQue($this->uEmp);
        $this->getJson('/api/v1/conges/solde')->assertOk()->assertJson(['pris' => 6, 'solde' => 10.5]);
        $n = $this->getJson('/api/v1/notifications')->assertOk()->json();
        $this->assertSame('demande_validee', $n['liste'][0]['cle']);
        $this->assertSame(1, $n['non_lues']);
        $this->postJson('/api/v1/notifications/tout-lire')->assertOk()->assertJson(['nb' => 1]);
        $this->getJson('/api/v1/notifications/compte')->assertJson(['non_lues' => 0]);
    }

    public function test_refus_avec_motif_et_annulation_par_le_demandeur(): void
    {
        $this->enTantQue($this->uEmp);
        $c1 = $this->postJson('/api/v1/conges', ['type' => 'permission', 'date_debut' => '2026-12-08', 'date_fin' => '2026-12-09'])->assertCreated()->json();
        $c2 = $this->postJson('/api/v1/conges', ['type' => 'annuel', 'date_debut' => '2026-12-28', 'date_fin' => '2026-12-29'])->assertCreated()->json();
        $this->postJson('/api/v1/conges', ['type' => 'permission', 'date_debut' => '2027-01-04', 'date_fin' => '2027-01-20'])->assertStatus(422)->assertJson(['message' => 'conge_trop_long']);
        $this->postJson('/api/v1/conges', ['type' => 'annuel', 'date_debut' => '2026-12-21', 'date_fin' => '2026-12-26'])->assertCreated();
        // Solde disponible épuisé : 16,5 − 2 − 6 en attente ; une demande de 10 jours est refusée.
        $this->postJson('/api/v1/conges', ['type' => 'annuel', 'date_debut' => '2026-11-02', 'date_fin' => '2026-11-13'])->assertStatus(422)->assertJson(['message' => 'solde_insuffisant']);

        $this->enTantQue($this->uChef);
        $this->postJson("/api/v1/demandes/{$c1['demande_id']}/refuser")->assertStatus(422);
        $this->postJson("/api/v1/demandes/{$c1['demande_id']}/refuser", ['commentaire' => 'Inventaire ce jour-là'])->assertOk()->assertJson(['statut' => 'refusee']);
        $this->assertSame('refuse', $this->dans(fn () => Conge::find($c1['id'])->statut));

        $this->enTantQue($this->uEmp);
        $this->postJson("/api/v1/conges/{$c2['id']}/annuler")->assertOk()->assertJson(['statut' => 'annule']);
        $this->postJson("/api/v1/conges/{$c1['id']}/annuler")->assertStatus(422);
        $this->getJson('/api/v1/demandes/miennes')->assertOk()->assertJsonCount(3);
    }

    public function test_feuille_de_temps_avec_heures_supplementaires(): void
    {
        $this->enTantQue($this->uEmp);
        $f = $this->getJson('/api/v1/temps/feuille?semaine=2026-11-30')->assertOk()->json();
        $this->assertSame('nouvelle', $f['statut']);
        $this->assertSame('2026-11-30', $f['jours'][0]);
        $lignes = [['activite' => 'Projet Port', 'sous' => 'Quai 2', 'heures' => [9, 9, 9, 9, 9, 0, 0]]];
        $this->putJson('/api/v1/temps/feuille', ['semaine' => '2026-12-02', 'lignes' => [['activite' => 'X', 'heures' => [25, 0, 0, 0, 0, 0, 0]]]])->assertStatus(422);
        $s = $this->putJson('/api/v1/temps/feuille', ['semaine' => '2026-12-02', 'lignes' => $lignes])->assertOk()->json();
        $this->assertEquals(45, $s['total']);
        $this->assertEquals(5, $s['heures_sup']);
        $s = $this->postJson("/api/v1/temps/feuilles/{$s['id']}/soumettre")->assertOk()->assertJson(['statut' => 'soumise'])->json();
        $this->putJson('/api/v1/temps/feuille', ['semaine' => '2026-11-30', 'lignes' => $lignes])->assertStatus(422)->assertJson(['message' => 'feuille_verrouillee']);

        $this->enTantQue($this->uChef);
        $d = $this->getJson('/api/v1/demandes/a-valider')->assertJsonCount(1)->json()[0];
        $this->assertSame('heures_sup', $d['type']);
        $this->postJson("/api/v1/demandes/{$d['id']}/valider")->assertOk();
        $this->assertSame('soumise', $this->dans(fn () => FeuilleTemps::find($s['id'])->statut));
        $this->enTantQue($this->uRh);
        $this->postJson("/api/v1/demandes/{$d['id']}/valider")->assertOk();
        $this->assertSame('validee', $this->dans(fn () => FeuilleTemps::find($s['id'])->statut));
        $this->getJson('/api/v1/temps/feuilles?semaine=2026-11-30')->assertOk()->assertJsonCount(1);
    }

    public function test_planning_affectations_pointages_et_conges_pre_remplis(): void
    {
        $this->enTantQue($this->uRh);
        $this->putJson('/api/v1/temps/affectations', ['employe_id' => $this->emp->id, 'jours' => ['2026-12-07', '2026-12-08'], 'horaire' => 'matin'])->assertOk();
        $this->postJson('/api/v1/temps/pointages', ['employe_id' => $this->emp->id, 'jour' => '2026-12-07', 'arrivee' => '07:25', 'depart' => '15:05'])->assertOk();
        $this->dans(fn () => Conge::create(['employe_id' => $this->emp->id, 'type' => 'annuel', 'date_debut' => '2026-12-09', 'date_fin' => '2026-12-10', 'nb_jours' => 2, 'statut' => 'valide']));
        $p = $this->getJson('/api/v1/temps/planning?semaine=2026-12-07')->assertOk()->json();
        $l = collect($p['lignes'])->firstWhere('employe.id', $this->emp->id);
        $this->assertSame('matin', $l['jours'][0]['horaire']);
        $this->assertTrue($l['jours'][0]['retard']);
        $this->assertFalse($l['jours'][1]['retard']);
        $this->assertSame('annuel', $l['jours'][2]['conge']['type']);
        $this->assertEquals(16, $p['stats']['heures_planifiees']);

        // La feuille de temps reprend le congé validé (8 h les jours ouvrés).
        $this->enTantQue($this->uEmp);
        $f = $this->getJson('/api/v1/temps/feuille?semaine=2026-12-07')->assertOk()->json();
        $this->assertSame('conge:annuel', $f['lignes'][0]['activite']);
        $this->assertSame([0, 0, 8, 8, 0, 0, 0], $f['lignes'][0]['heures']);
        // L'employé ne planifie pas et ne pointe pas pour un autre jour.
        $this->putJson('/api/v1/temps/affectations', ['employe_id' => $this->emp->id, 'jours' => ['2026-12-07'], 'horaire' => 'soir'])->assertForbidden();
        $this->postJson('/api/v1/temps/pointages', ['jour' => '2026-12-04', 'maintenant' => 'arrivee'])->assertStatus(422);
        $this->postJson('/api/v1/temps/pointages', ['maintenant' => 'arrivee'])->assertOk()->assertJson(['arrivee' => '09:00']);
    }

    public function test_espaces_attestation_circuits_et_preferences(): void
    {
        $this->enTantQue($this->uEmp);
        $e = $this->getJson('/api/v1/espace')->assertOk()->json();
        $this->assertSame('Test CHEF', $e['employe']['manager']);
        $pdf = $this->get('/api/v1/espace/attestation')->assertOk();
        $this->assertStringStartsWith('%PDF-1.4', $pdf->getContent());
        $this->getJson('/api/v1/equipe')->assertForbidden();
        $this->get('/api/v1/espace/attestation?employe_id='.$this->chef->id)->assertForbidden();
        $this->putJson('/api/v1/notifications/preferences', ['reponses' => ['appli' => false]])->assertOk()->assertJsonPath('reponses.appli', false);

        $this->enTantQue($this->uChef);
        $eq = $this->getJson('/api/v1/equipe')->assertOk()->json();
        $this->assertSame(['EMPLOYE'], array_column($eq['membres'], 'nom'));

        $this->enTantQue($this->uRh);
        $this->getJson('/api/v1/circuits')->assertOk()->assertJsonCount(3);
        $this->putJson('/api/v1/circuits/conge', ['etapes' => [['type' => 'role', 'role' => 'rh', 'delai_heures' => 24]]])->assertOk();
        $ap = $this->getJson("/api/v1/circuits/conge/apercu?employe_id={$this->emp->id}")->assertOk()->json();
        $this->assertSame(['role'], collect($ap['etapes'])->pluck('type')->all());
        $this->get('/api/v1/espace/attestation?langue=en&employe_id='.$this->emp->id)->assertOk();

        // Refusé par les RH : l'employé a coupé les notifications « réponses » dans l'appli.
        $this->enTantQue($this->uEmp);
        $c = $this->postJson('/api/v1/conges', ['type' => 'permission', 'date_debut' => '2026-12-08', 'date_fin' => '2026-12-08'])->assertCreated()->json();
        $this->enTantQue($this->uRh);
        $this->postJson("/api/v1/demandes/{$c['demande_id']}/refuser", ['commentaire' => 'Non'])->assertOk();
        $this->assertSame(0, Notification::where('utilisateur_id', $this->uEmp->id)->count());
    }
}
