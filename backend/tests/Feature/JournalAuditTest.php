<?php

namespace Tests\Feature;

use App\Models\Entreprise;
use App\Models\JournalAudit;
use App\Models\Utilisateur;
use App\Support\EntrepriseContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use LogicException;
use Tests\TestCase;

class JournalAuditTest extends TestCase
{
    use RefreshDatabase;

    protected function tearDown(): void
    {
        EntrepriseContext::clear();
        parent::tearDown();
    }

    public function test_creation_et_modification_sont_journalisees_avec_avant_et_apres(): void
    {
        $e = Entreprise::create(['code' => uniqid('e'), 'raison_sociale' => 'Entreprise A', 'pays_code' => 'CM', 'devise' => 'XAF']);
        EntrepriseContext::set($e->id);

        $u = Utilisateur::create(['email' => 'rh@a.test', 'mot_de_passe' => 'un-mot-de-passe-solide', 'langue' => 'fr']);
        $u->update(['langue' => 'en']);

        $creation = JournalAudit::where('action', 'creation')->where('table_cible', 'utilisateurs')->first();
        $this->assertNotNull($creation);
        $this->assertSame($u->id, $creation->cible_id);
        $this->assertSame($e->id, $creation->entreprise_id);
        $this->assertSame('***', $creation->apres['mot_de_passe']);

        $modif = JournalAudit::where('action', 'modification')->first();
        $this->assertSame(['langue' => 'fr'], $modif->avant);
        $this->assertSame(['langue' => 'en'], $modif->apres);
    }

    public function test_une_ligne_du_journal_ne_peut_etre_ni_modifiee_ni_supprimee(): void
    {
        $ligne = JournalAudit::enregistrer('connexion');

        try {
            $ligne->update(['action' => 'autre']);
            $this->fail('La modification aurait dû être refusée.');
        } catch (LogicException) {
        }

        try {
            $ligne->delete();
            $this->fail('La suppression aurait dû être refusée.');
        } catch (LogicException) {
        }

        $this->assertSame('connexion', $ligne->fresh()->action);
    }

    public function test_le_journal_est_cloisonne_par_entreprise(): void
    {
        $a = Entreprise::create(['code' => uniqid('e'), 'raison_sociale' => 'A', 'pays_code' => 'CM', 'devise' => 'XAF']);
        $b = Entreprise::create(['code' => uniqid('e'), 'raison_sociale' => 'B', 'pays_code' => 'CM', 'devise' => 'XAF']);
        EntrepriseContext::runAs($a->id, fn () => Utilisateur::create(['email' => 'a@a.test', 'mot_de_passe' => 'un-mot-de-passe-solide']));
        EntrepriseContext::runAs($b->id, fn () => Utilisateur::create(['email' => 'b@b.test', 'mot_de_passe' => 'un-mot-de-passe-solide']));

        EntrepriseContext::set($a->id);
        $this->assertTrue(JournalAudit::all()->every(fn ($l) => $l->entreprise_id === $a->id));
        $this->assertSame(1, JournalAudit::where('table_cible', 'utilisateurs')->count());
    }
}
