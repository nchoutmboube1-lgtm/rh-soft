<?php

namespace Tests\Feature;

use App\Models\Contrat;
use App\Models\Employe;
use App\Models\Entreprise;
use App\Models\Notification;
use App\Models\Role;
use App\Models\Utilisateur;
use App\Support\EntrepriseContext;
use Database\Seeders\RolesLivresSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class TalentsRapportsTest extends TestCase
{
    use RefreshDatabase;

    private Entreprise $ent;
    private Employe $chef;
    private Employe $emp;
    private Utilisateur $uRh;
    private Utilisateur $uChef;
    private Utilisateur $uEmp;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now()->setDate(2026, 12, 5)->setTime(9, 0));
        config(['rhsoft.deux_facteurs_obligatoire' => false]);
        $this->seed(RolesLivresSeeder::class);
        $this->ent = Entreprise::create(['code' => 'acme', 'raison_sociale' => 'ACME SARL', 'pays_code' => 'CM', 'devise' => 'XAF', 'langue_defaut' => 'fr']);
        $this->chef = $this->dans(fn () => Employe::create(['matricule' => 'M-1', 'nom' => 'CHEF', 'prenoms' => 'Paul', 'sexe' => 'M', 'date_naissance' => '1980-01-01', 'date_embauche' => '2015-01-01', 'statut' => 'actif']));
        $this->emp = $this->dans(fn () => Employe::create(['matricule' => 'M-2', 'nom' => 'NGO', 'prenoms' => 'Marie', 'sexe' => 'F', 'date_naissance' => '1995-05-01', 'date_embauche' => '2022-03-01', 'statut' => 'actif', 'manager_id' => $this->chef->id]));
        $this->uRh = $this->compte('rh');
        $this->uChef = $this->compte('manager', $this->chef);
        $this->uEmp = $this->compte('employe', $this->emp);
    }

    protected function tearDown(): void
    {
        EntrepriseContext::clear();
        parent::tearDown();
    }

    private function dans(callable $fn) { return EntrepriseContext::runAs($this->ent->id, $fn); }

    private function compte(string $role, ?Employe $e = null): Utilisateur
    {
        return $this->dans(function () use ($role, $e) {
            $u = Utilisateur::create(['email' => $role.uniqid().'@acme.test', 'mot_de_passe' => 'Un-mot-de-passe-solide-1', 'employe_id' => $e?->id]);
            $u->roles()->attach(Role::where('code', $role)->whereNull('entreprise_id')->value('id'));
            return $u;
        });
    }

    public function test_recrutement_du_candidat_a_l_embauche(): void
    {
        Sanctum::actingAs($this->uRh, ['*']);
        $o = $this->postJson('/api/v1/recrutement/offres', ['intitule' => 'Chargé de clientèle', 'type_contrat' => 'CDI', 'nb_postes' => 1, 'statut' => 'ouverte'])->assertCreated()->json();
        $this->assertStringStartsWith('OFF-26-', $o['reference']);
        $c = $this->postJson("/api/v1/recrutement/offres/{$o['id']}/candidats", ['nom' => 'Mbida', 'prenoms' => 'Alain', 'email' => 'a@x.cm', 'source' => 'cooptation'])->assertCreated()->json();
        $this->postJson("/api/v1/recrutement/offres/{$o['id']}/candidats", ['nom' => 'Mbida', 'email' => 'a@x.cm', 'source' => 'site'])->assertStatus(422)->assertJson(['message' => 'candidat_existe']);
        $this->putJson("/api/v1/recrutement/candidats/{$c['id']}/etape", ['etape' => 'entretien'])->assertOk();
        // Le manager voit les candidats et donne son avis, mais ne change pas l'étape
        Sanctum::actingAs($this->uChef, ['*']);
        $this->postJson("/api/v1/recrutement/candidats/{$c['id']}/avis", ['note' => 4, 'commentaire' => 'Bon entretien'])->assertOk()->assertJsonPath('note', 4);
        $this->putJson("/api/v1/recrutement/candidats/{$c['id']}/etape", ['etape' => 'offre'])->assertForbidden();
        Sanctum::actingAs($this->uRh, ['*']);
        $this->putJson("/api/v1/recrutement/candidats/{$c['id']}/etape", ['etape' => 'refuse'])->assertStatus(422);
        $e = $this->postJson("/api/v1/recrutement/candidats/{$c['id']}/embaucher", ['date_embauche' => '2027-01-02'])->assertCreated()->json();
        $this->assertSame('MBIDA', $this->dans(fn () => Employe::find($e['employe_id'])->nom));
        $this->assertSame('pourvue', $this->getJson('/api/v1/recrutement/offres')->json('offres.0.statut'));
        // L'employé n'a pas accès au recrutement
        Sanctum::actingAs($this->uEmp, ['*']);
        $this->getJson('/api/v1/recrutement/offres')->assertForbidden();
    }

    public function test_formation_demande_acceptee_et_presence(): void
    {
        Sanctum::actingAs($this->uRh, ['*']);
        $f = $this->postJson('/api/v1/formations', ['intitule' => 'Sécurité routière', 'domaine' => 'securite', 'modalite' => 'presentiel', 'date_debut' => '2026-12-15', 'date_fin' => '2026-12-16',
            'duree_heures' => 14, 'cout' => 350000, 'places' => 1, 'statut' => 'planifiee'])->assertCreated()->json();
        Sanctum::actingAs($this->uEmp, ['*']);
        $this->getJson('/api/v1/formations')->assertOk()->assertJsonPath('formations.0.intitule', 'Sécurité routière');
        $this->postJson("/api/v1/formations/{$f['id']}/demander")->assertCreated();
        $this->postJson("/api/v1/formations/{$f['id']}/demander")->assertStatus(422);
        $this->postJson('/api/v1/formations', [])->assertForbidden();
        $this->assertTrue($this->dans(fn () => Notification::where('utilisateur_id', $this->uRh->id)->where('cle', 'formation_demandee')->exists()));
        Sanctum::actingAs($this->uRh, ['*']);
        $ins = $this->getJson("/api/v1/formations/{$f['id']}")->json('inscriptions.0');
        $this->assertSame('demandee', $ins['statut']);
        $this->putJson("/api/v1/formations/inscriptions/{$ins['id']}", ['statut' => 'inscrit'])->assertOk();
        $this->postJson("/api/v1/formations/{$f['id']}/inscriptions", ['employe_ids' => [$this->chef->id]])->assertStatus(422)->assertJson(['message' => 'formation_complete']);
        $this->putJson("/api/v1/formations/inscriptions/{$ins['id']}", ['statut' => 'present', 'satisfaction' => 5])->assertOk();
        $this->assertEquals(14, $this->getJson('/api/v1/formations')->json('stats.heures'));
        Sanctum::actingAs($this->uEmp, ['*']);
        $this->getJson('/api/v1/formations/employes/'.$this->emp->id)->assertOk()->assertJsonPath('0.inscription', 'present');
    }

    public function test_campagne_evaluation_auto_manager_signature(): void
    {
        Sanctum::actingAs($this->uChef, ['*']);
        $this->postJson('/api/v1/evaluations/campagnes', ['intitule' => 'Entretiens 2026', 'annee' => 2026, 'date_debut' => '2026-12-01', 'date_fin' => '2027-01-31'])->assertForbidden();
        Sanctum::actingAs($this->uRh, ['*']);
        $c = $this->postJson('/api/v1/evaluations/campagnes', ['intitule' => 'Entretiens 2026', 'annee' => 2026, 'date_debut' => '2026-12-01', 'date_fin' => '2027-01-31'])->assertCreated()->json();
        Sanctum::actingAs($this->uEmp, ['*']);
        $liste = $this->getJson("/api/v1/evaluations/campagnes/{$c['id']}")->assertOk()->json('evaluations');
        $this->assertCount(1, $liste); // l'employé ne voit que la sienne
        $id = $liste[0]['id'];
        $this->putJson("/api/v1/evaluations/$id", ['objectifs' => [['libelle' => 'Zéro retard de livraison', 'poids' => 60, 'resultat' => 'Atteint'], ['libelle' => 'Former un collègue', 'poids' => 40]], 'competences' => ['qualite' => 4], 'commentaire' => 'Bonne année'])
            ->assertOk()->assertJsonPath('competences.qualite.auto', 4);
        $this->postJson("/api/v1/evaluations/$id/etape", ['action' => 'transmettre'])->assertOk()->assertJsonPath('statut', 'manager');
        $this->putJson("/api/v1/evaluations/$id", ['commentaire' => 'x'])->assertStatus(422);
        Sanctum::actingAs($this->uChef, ['*']);
        $this->assertCount(2, $this->getJson("/api/v1/evaluations/campagnes/{$c['id']}")->json('evaluations')); // la sienne et celle de son équipe
        $this->postJson("/api/v1/evaluations/$id/etape", ['action' => 'valider'])->assertStatus(422)->assertJson(['message' => 'objectifs_non_notes']);
        $r = $this->putJson("/api/v1/evaluations/$id", ['objectifs' => [['libelle' => 'Zéro retard de livraison', 'poids' => 60, 'resultat' => 'Atteint', 'note' => 5], ['libelle' => 'Former un collègue', 'poids' => 40, 'note' => 3]],
            'competences' => ['qualite' => 4, 'equipe' => 4], 'commentaire' => 'Très bien'])->assertOk()->json();
        $this->assertEquals(round((5 * 60 + 3 * 40) / 100 * 0.6 + 4 * 0.4, 2), $r['note_globale']);
        $this->postJson("/api/v1/evaluations/$id/etape", ['action' => 'valider'])->assertOk()->assertJsonPath('statut', 'a_signer');
        Sanctum::actingAs($this->uEmp, ['*']);
        $this->postJson("/api/v1/evaluations/$id/etape", ['action' => 'signer'])->assertOk()->assertJsonPath('statut', 'signee');
        $this->assertTrue($this->dans(fn () => Notification::where('utilisateur_id', $this->uChef->id)->where('cle', 'evaluation_signee')->exists()));
    }

    public function test_rapports_et_exports(): void
    {
        $this->dans(fn () => Contrat::create(['employe_id' => $this->emp->id, 'type' => 'CDI', 'date_debut' => '2022-03-01', 'salaire_base' => '300000', 'statut' => 'actif']));
        Sanctum::actingAs($this->uRh, ['*']);
        $e = $this->getJson('/api/v1/rapports/effectifs')->assertOk()->json();
        $this->assertSame(2, $e['effectif']);
        $this->assertSame(1, $e['femmes']);
        $this->assertSame(1, $e['contrats']['CDI']);
        $this->getJson('/api/v1/rapports/absences')->assertOk()->assertJsonCount(12, 'par_mois');
        $this->getJson('/api/v1/rapports/talents')->assertOk();
        $this->getJson('/api/v1/rapports/paie')->assertForbidden();           // RH : pas de droit paie
        $this->get('/api/v1/rapports/export/personnel')->assertOk()->assertHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        $this->get('/api/v1/rapports/export/cnps?periode=2026-12')->assertForbidden();
        $paie = $this->compte('paie');
        Sanctum::actingAs($paie, ['*']);
        $this->postJson('/api/v1/paie/periodes/2026-12/calculer')->assertOk();
        $p = $this->getJson('/api/v1/rapports/paie?annee=2026')->assertOk()->json();
        $this->assertGreaterThanOrEqual(300000, $p['mois'][0]['brut']);
        foreach (['livre-paie', 'cnps', 'virements'] as $t) $this->get("/api/v1/rapports/export/$t?periode=2026-12")->assertOk();
        // Le manager ne voit que son équipe ; l'employé n'a pas de rapports
        Sanctum::actingAs($this->uChef, ['*']);
        $this->assertSame(2, $this->getJson('/api/v1/rapports/effectifs')->json('effectif'));
        Sanctum::actingAs($this->uEmp, ['*']);
        $this->getJson('/api/v1/rapports/effectifs')->assertForbidden();
    }
}
