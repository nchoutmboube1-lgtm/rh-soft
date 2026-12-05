<?php

namespace App\Console\Commands;

use App\Acces\Droits;
use App\Acces\Modules;
use App\Models\Contrat;
use App\Models\Document;
use App\Models\Employe;
use App\Models\Entreprise;
use App\Models\Notification;
use App\Models\Utilisateur;
use App\Services\Notifier;
use App\Services\Workflow;
use App\Support\EntrepriseContext;
use Illuminate\Console\Command;

/**
 * Relances des validations en retard (chaque heure) et, avec --echeances (chaque matin),
 * alertes RH sur les fins de contrat, fins de période d'essai et documents qui expirent.
 */
class Rappels extends Command
{
    protected $signature = 'rhsoft:rappels {--echeances}';
    protected $description = 'Relance les valideurs et prévient des échéances';

    public function handle(): int
    {
        foreach (Entreprise::where('statut', '!=', 'suspendue')->pluck('id') as $id) {
            EntrepriseContext::runAs($id, function () {
                $n = Workflow::relancer();
                $m = $this->option('echeances') ? $this->echeances() : 0;
                if ($n || $m) {
                    $this->line(EntrepriseContext::id()." : $n relance(s), $m alerte(s)");
                }
            });
        }
        return self::SUCCESS;
    }

    private function echeances(): int
    {
        $auj = now()->toDateString();
        $rh = Utilisateur::where('actif', true)->get()->filter(fn ($u) => Droits::peut($u, Modules::CONTRATS, 'ecriture'))->pluck('id')->all();
        $rhDocs = Utilisateur::where('actif', true)->get()->filter(fn ($u) => Droits::peut($u, Modules::DOCUMENTS, 'ecriture'))->pluck('id')->all();
        $nom = fn ($id) => ($e = Employe::find($id)) ? trim($e->prenoms.' '.$e->nom) : '';
        $n = 0;
        // Une seule alerte par objet et par échéance (on regarde si elle a déjà été envoyée).
        $deja = fn (string $cle, string $id) => Notification::where('cle', $cle)->where('params->id', $id)->exists();
        foreach (Contrat::where('statut', 'actif')->whereBetween('date_fin', [$auj, now()->addDays(30)->toDateString()])->get() as $c) {
            if (! $deja('echeance_fin_contrat', $c->id)) {
                Notifier::envoyer($rh, 'echeances', 'echeance_fin_contrat', ['id' => $c->id, 'nom' => $nom($c->employe_id), 'date' => $c->date_fin->toDateString()], '/contrats/'.$c->id);
                $n++;
            }
        }
        foreach (Contrat::where('statut', 'actif')->whereBetween('fin_essai', [$auj, now()->addDays(15)->toDateString()])->get() as $c) {
            if (! $deja('echeance_fin_essai', $c->id)) {
                Notifier::envoyer($rh, 'echeances', 'echeance_fin_essai', ['id' => $c->id, 'nom' => $nom($c->employe_id), 'date' => \Carbon\Carbon::parse($c->fin_essai)->toDateString()], '/contrats/'.$c->id);
                $n++;
            }
        }
        foreach (Document::where('derniere', true)->whereBetween('valide_jusqu_a', [$auj, now()->addDays(30)->toDateString()])->get() as $d) {
            if (! $deja('echeance_document', $d->id)) {
                Notifier::envoyer($rhDocs, 'echeances', 'echeance_document', ['id' => $d->id, 'nom' => $nom($d->employe_id), 'document' => $d->nom, 'date' => \Carbon\Carbon::parse($d->valide_jusqu_a)->toDateString()], '/documents');
                $n++;
            }
        }
        return $n;
    }
}
