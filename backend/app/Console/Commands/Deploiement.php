<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\Artisan;

/**
 * Déploiement sans SSH : l'hébergement mutualisé lance `schedule:run` chaque minute.
 * Quand le fichier storage/app/deploiement/migrer est présent, cette commande applique les migrations
 * en attente une seule fois, écrit le résultat dans storage/app/deploiement/resultat.txt puis supprime le drapeau.
 * Sans drapeau, elle ne fait rien.
 */
class Deploiement extends Command
{
    protected $signature = 'rhsoft:deploiement';
    protected $description = 'Applique les migrations si le drapeau de déploiement est présent';

    public function handle(): int
    {
        $dossier = storage_path('app/deploiement');
        $drapeau = $dossier.'/migrer';
        if (! is_file($drapeau)) {
            return self::SUCCESS;
        }
        @unlink($drapeau); // supprimé avant d'agir : jamais deux exécutions
        $debut = now()->toIso8601String();
        try {
            $code = Artisan::call('migrate', ['--force' => true]);
            $sortie = Artisan::output();
            Artisan::call('optimize:clear');
        } catch (\Throwable $e) {
            $code = 1;
            $sortie = get_class($e).': '.$e->getMessage();
        }
        file_put_contents($dossier.'/resultat.txt', "debut: $debut\nfin: ".now()->toIso8601String()."\ncode: $code\n\n".$sortie);
        return $code === 0 ? self::SUCCESS : self::FAILURE;
    }
}
