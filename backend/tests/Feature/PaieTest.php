<?php

namespace Tests\Feature;

use App\Models\Bulletin;
use App\Models\Conge;
use App\Models\Contrat;
use App\Models\Employe;
use App\Models\Entreprise;
use App\Models\FeuilleTemps;
use App\Models\Notification;
use App\Models\Role;
use App\Models\Rubrique;
use App\Models\Utilisateur;
use App\Paie\Formule;
use App\Paie\Moteur;
use App\Support\EntrepriseContext;
use Database\Seeders\RolesLivresSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PaieTest extends TestCase
{
    use RefreshDatabase;

    private Entreprise $ent;
    private Employe $emp;
    private Utilisateur $uPaie;
    private Utilisateur $uEmp;
    private Utilisateur $uRh;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now()->setDate(2026, 12, 5)->setTime(9, 0));
        config(['rhsoft.deux_facteurs_obligatoire' => false]);
        $this->seed(RolesLivresSeeder::class);
        $this->ent = Entreprise::create(['code' => 'acme', 'raison_sociale' => 'ACME SARL', 'pays_code' => 'CM', 'devise' => 'XAF', 'langue_defaut' => 'fr']);
        $this->emp = $this->dans(fn () => Employe::create(['matricule' => 'M-1', 'nom' => 'NGO', 'prenoms' => 'Marie', 'date_embauche' => '2020-03-01', 'statut' => 'actif']));
        $this->dans(fn () => Contrat::create(['employe_id' => $this->emp->id, 'type' => 'CDI', 'date_debut' => '2020-03-01', 'salaire_base' => '450000', 'statut' => 'actif']));
        $this->uPaie = $this->compte('paie');
        $this->uRh = $this->compte('rh');
        $this->uEmp = $this->compte('employe', $this->emp);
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

    private function compte(string $role, ?Employe $e = null): Utilisateur
    {
        return $this->dans(function () use ($role, $e) {
            $u = Utilisateur::create(['email' => $role.uniqid().'@acme.test', 'mot_de_passe' => 'Un-mot-de-passe-solide-1', 'employe_id' => $e?->id]);
            $u->roles()->attach(Role::where('code', $role)->whereNull('entreprise_id')->value('id'));
            return $u;
        });
    }

    public function test_formules_et_baremes(): void
    {
        $f = new Formule(['A' => 10, 'B' => 4], ['t' => [[100, 0.1], [null, 0.2]], 'm' => [[50, 0], [null, 750]]]);
        $this->assertEquals(17, $f->evaluer('A + B * 2 - 1'));
        $this->assertEquals(4, $f->evaluer('SI(A > 5, B, 0)'));
        $this->assertEquals(1000, $f->evaluer('ARRONDI_INF(1999, 1000)'));
        $this->assertEquals(30, $f->evaluer("BAREME_PROGRESSIF('t', 200)"));
        $this->assertEquals(750, $f->evaluer("BAREME('m', 51)"));
        $this->assertSame('variable_inconnue:C', Formule::valider('A + C', ['A'], []));
        $this->assertSame('formule_invalide', Formule::valider('A +', ['A'], []));
        $this->assertSame('formule_invalide', Formule::valider('system("ls")', [], []));
    }

    public function test_calcul_cameroun_450000_logement_transport(): void
    {
        $pack = require base_path('config/packs/CM.php');
        $m = new Moteur($pack, $pack['rubriques']);
        $r = $m->calculer(['SALAIRE_BASE' => 450000, 'elements' => ['1200' => 60000, '1300' => 25000]]);
        $l = collect($r['lignes'])->pluck('montant', 'code');
        $this->assertEquals(535000, $r['totaux']['brut']);
        $this->assertEquals(510000, $r['totaux']['brut_fiscal']);
        $this->assertEquals(21420, $l['3000']);   // CNPS 4,2 %
        $this->assertEquals(5100, $l['3100']);    // CFC 1 %
        // IRPP : (510 000 × 12 × 70 % − 21 420 × 12 − 500 000) = 3 526 960 → 3 526 000 ; 200 000 + 150 000 + 131 500 = 481 500 / 12
        $this->assertEquals(40125, $l['3200']);
        $this->assertEquals(4013, $l['3210']);    // CAC 10 %
        $this->assertEquals(6500, $l['3300']);    // RAV 500 001 – 600 000
        $this->assertEquals(2500, $l['3400']);    // TDL > 300 000
        $this->assertEquals(35700, $l['5000']);   // AF 7 %
        $this->assertEquals(8925, $l['5020']);    // AT 1,75 %
        $this->assertEquals(455342, $r['totaux']['net']);

        // Plafond CNPS et IRPP nul sous 62 000
        $haut = $m->calculer(['SALAIRE_BASE' => 1200000]);
        $this->assertEquals(31500, collect($haut['lignes'])->firstWhere('code', '3000')['montant']);
        $bas = $m->calculer(['SALAIRE_BASE' => 60000]);
        $this->assertNull(collect($bas['lignes'])->firstWhere('code', '3200'));
    }

    public function test_valeur_cible_net_vers_brut(): void
    {
        $pack = require base_path('config/packs/CM.php');
        $m = new Moteur($pack, $pack['rubriques']);
        $r = $m->netVersBrut(452071, ['elements' => ['1200' => 60000, '1300' => 25000]]);
        $this->assertGreaterThanOrEqual(452071, $r['totaux']['net']);
        $moinsUn = $m->calculer(['SALAIRE_BASE' => $r['salaire_base'] - 1, 'elements' => ['1200' => 60000, '1300' => 25000]]);
        $this->assertLessThan(452071, $moinsUn['totaux']['net']);
    }

    public function test_rubriques_code_unique_et_pack_verrouille(): void
    {
        Sanctum::actingAs($this->uPaie, ['*']);
        $liste = $this->getJson('/api/v1/paie/rubriques')->assertOk()->json();
        $this->assertCount(19, $liste['rubriques']);
        $irpp = collect($liste['rubriques'])->firstWhere('code', '3200');
        $this->assertTrue($irpp['verrouille']);
        $this->putJson('/api/v1/paie/rubriques/'.$irpp['id'], ['libelle' => ['fr' => 'X'], 'type' => 'retenue', 'mode' => 'formule', 'formule' => '0'])
            ->assertStatus(422)->assertJson(['message' => 'rubrique_verrouillee']);
        $nouvelle = ['code' => '1700', 'libelle' => ['fr' => 'Prime de panier'], 'type' => 'gain', 'imposable' => true, 'cotisable' => true, 'mode' => 'formule', 'formule' => 'ARRONDI(SALAIRE_BASE * 0.05)'];
        $this->postJson('/api/v1/paie/rubriques', $nouvelle)->assertCreated();
        $this->postJson('/api/v1/paie/rubriques', $nouvelle)->assertStatus(422)->assertJson(['message' => 'code_rubrique_existe']);
        $this->postJson('/api/v1/paie/rubriques', ['code' => '1800'] + $nouvelle)->assertCreated();
        $this->postJson('/api/v1/paie/rubriques', ['code' => '1900', 'formule' => 'INCONNUE * 2'] + $nouvelle)
            ->assertStatus(422)->assertJson(['message' => 'formule_invalide:formule:variable_inconnue:INCONNUE']);
        $test = $this->postJson('/api/v1/paie/rubriques/tester', ['formule' => 'BASE * TAUX', 'base_formule' => 'SALAIRE_BASE', 'taux_formule' => '0.1'])->assertOk()->json();
        $this->assertEquals(45000, $test['valeur']);
        // Le RH n'a pas accès aux rubriques (module paie : aucun) ; l'employé non plus
        Sanctum::actingAs($this->uRh, ['*']);
        $this->getJson('/api/v1/paie/rubriques')->assertForbidden();
    }

    public function test_periode_calcul_cloture_et_bulletin_employe(): void
    {
        Sanctum::actingAs($this->uPaie, ['*']);
        $this->getJson('/api/v1/paie/elements')->assertOk();
        $rubs = collect($this->getJson('/api/v1/paie/rubriques')->json('rubriques'))->keyBy('code');
        $this->putJson('/api/v1/paie/elements/'.$this->emp->id, ['elements' => [$rubs['1200']['id'] => 60000, $rubs['1300']['id'] => 25000]])->assertOk();
        // Prime du mois, heures sup validées (10 h la semaine du 7/12 : 8 h à 120 %, 2 h à 130 %), avance de congé
        $this->postJson('/api/v1/paie/periodes/2026-12/variables', ['employe_id' => $this->emp->id, 'rubrique_id' => $rubs['1400']['id'], 'montant' => 20000])->assertCreated();
        $this->dans(fn () => FeuilleTemps::create(['employe_id' => $this->emp->id, 'semaine' => '2026-12-07', 'statut' => 'validee', 'lignes' => [], 'total' => 50, 'heures_sup' => 10]));
        $conge = $this->dans(fn () => Conge::create(['employe_id' => $this->emp->id, 'type' => 'annuel', 'date_debut' => '2026-12-21', 'date_fin' => '2026-12-29', 'nb_jours' => 8, 'statut' => 'valide']));
        $this->getJson('/api/v1/paie/periodes/2026-12/conges')->assertOk()->assertJsonCount(1);
        $this->postJson('/api/v1/paie/periodes/2026-12/avance-conge', ['conge_id' => $conge->id])->assertCreated()->assertJson(['quantite' => 8]);

        $res = $this->postJson('/api/v1/paie/periodes/2026-12/calculer')->assertOk()->json();
        $this->assertSame(1, $res['calcules']);
        $this->assertSame('calculee', $res['periode']['statut']);
        $id = $res['bulletins'][0]['id'];
        $b = $this->getJson('/api/v1/paie/bulletins/'.$id)->assertOk()->json();
        $l = collect($b['lignes'])->keyBy('code');
        $this->assertEquals(450000, $l['1000']['montant']);
        $this->assertEquals(54000, $l['1010']['montant']);            // 6 ans × 2 %
        $this->assertEquals(0.12, $l['1010']['taux']);
        $this->assertEquals(20000, $l['1400']['montant']);
        $this->assertEquals(8, $l['1500']['taux']);                   // 8 jours
        $this->assertEquals(round(450000 / 26 * 8), $l['1500']['montant']);
        $th = round(450000 / 173.33, 2);
        $this->assertEquals(round($th * (8 * 1.2 + 2 * 1.3)), $l['1600']['montant']);
        $this->assertEquals('virement' === $b['employe']['mode_paiement'] ? 'virement' : 'especes', $b['employe']['mode_paiement']);
        $this->assertEquals($b['totaux']['brut_fiscal'], $b['cumuls']['brut_fiscal']);
        $pdf = $this->get('/api/v1/paie/bulletins/'.$id.'/pdf')->assertOk();
        $this->assertStringStartsWith('%PDF', $pdf->getContent());

        // L'employé ne voit pas le bulletin tant que la période n'est pas clôturée
        Sanctum::actingAs($this->uEmp, ['*']);
        $this->getJson('/api/v1/paie/mes-bulletins')->assertOk()->assertJsonCount(0);
        $this->getJson('/api/v1/paie/bulletins/'.$id)->assertNotFound();

        Sanctum::actingAs($this->uPaie, ['*']);
        $this->postJson('/api/v1/paie/periodes/2026-12/cloturer')->assertOk()->assertJsonPath('periode.statut', 'cloturee');
        $this->postJson('/api/v1/paie/periodes/2026-12/variables', ['employe_id' => $this->emp->id, 'rubrique_id' => $rubs['1400']['id'], 'montant' => 1])
            ->assertStatus(422)->assertJson(['message' => 'periode_cloturee']);
        $this->postJson('/api/v1/paie/periodes/2026-12/calculer')->assertStatus(422);
        $this->assertTrue($this->dans(fn () => Notification::where('utilisateur_id', $this->uEmp->id)->where('cle', 'bulletin_disponible')->exists()));

        Sanctum::actingAs($this->uEmp, ['*']);
        $this->getJson('/api/v1/paie/mes-bulletins')->assertOk()->assertJsonCount(1);
        $this->getJson('/api/v1/paie/bulletins/'.$id)->assertOk();
        $this->getJson('/api/v1/paie/periodes/2026-12')->assertForbidden();
    }

    public function test_simulation_et_application_au_contrat(): void
    {
        Sanctum::actingAs($this->uRh, ['*']);
        $s = $this->postJson('/api/v1/paie/simulation', ['sens' => 'brut_net', 'salaire_base' => 450000, 'elements' => ['1200' => 60000, '1300' => 25000]])->assertOk()->json();
        $this->assertEquals(455342, $s['totaux']['net']);
        $this->assertEquals($s['totaux']['cout'] * 12, $s['totaux']['cout_annuel']);
        $n = $this->postJson('/api/v1/paie/simulation', ['sens' => 'net_brut', 'net_cible' => 500000, 'elements' => ['1200' => 60000]])->assertOk()->json();
        $this->assertGreaterThanOrEqual(500000, $n['totaux']['net']);
        $this->assertLessThan(500100, $n['totaux']['net']);
        // RH : rémunération en lecture seulement, pas d'application
        $this->postJson('/api/v1/paie/simulation/appliquer', ['employe_id' => $this->emp->id, 'salaire_base' => 500000, 'date_effet' => '2026-12-01'])->assertForbidden();
        $admin = $this->compte('administrateur');
        Sanctum::actingAs($admin, ['*']);
        $this->postJson('/api/v1/paie/simulation/appliquer', ['employe_id' => $this->emp->id, 'salaire_base' => 500000, 'date_effet' => '2026-12-01', 'elements' => ['1200' => 70000]])->assertOk();
        $this->assertEquals(500000, (float) $this->dans(fn () => Contrat::where('employe_id', $this->emp->id)->first()->salaire_base));
        $this->assertEquals(70000, $this->getJson('/api/v1/paie/elements?employe_id='.$this->emp->id)->json('employes.0.elements.'.$this->dans(fn () => Rubrique::where('code', '1200')->value('id'))));
    }
}
