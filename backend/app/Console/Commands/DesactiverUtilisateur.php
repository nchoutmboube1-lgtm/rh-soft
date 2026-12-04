<?php

namespace App\Console\Commands;

use App\Models\Utilisateur;
use Illuminate\Console\Command;

class DesactiverUtilisateur extends Command
{
    protected $signature = 'rhsoft:desactiver-utilisateur {email : E-mail du compte} {--code= : Code entreprise (vide = compte éditeur sans entreprise)}';
    protected $description = "Désactive un compte et révoque tous ses jetons (ex. compte de test)";

    public function handle(): int
    {
        $q = Utilisateur::withoutGlobalScopes()->where('email', strtolower($this->argument('email')));
        $code = $this->option('code');
        $code
            ? $q->whereIn('entreprise_id', \App\Models\Entreprise::withoutGlobalScopes()->where('code', $code)->pluck('id'))
            : $q->whereNull('entreprise_id');
        $u = $q->first();
        if (! $u) {
            $this->error('Compte introuvable.');
            return self::FAILURE;
        }
        $u->forceFill(['actif' => false])->save();
        $u->tokens()->delete();
        $this->info('Compte désactivé et jetons révoqués.');
        return self::SUCCESS;
    }
}
