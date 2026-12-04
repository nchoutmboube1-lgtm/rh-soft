<?php

namespace App\Console\Commands;

use App\Http\Controllers\Api\ContratController;
use App\Models\Avenant;
use Illuminate\Console\Command;

class AppliquerAvenants extends Command
{
    protected $signature = 'rhsoft:appliquer-avenants';
    protected $description = "Applique les avenants dont la date d'effet est atteinte";

    public function handle(): int
    {
        $n = 0;
        Avenant::withoutGlobalScopes()->whereNull('applique_le')->whereDate('date_effet', '<=', now())->get()->each(function ($a) use (&$n) {
            ContratController::appliquer($a);
            $n++;
        });
        $this->info("$n avenant(s) appliqué(s).");
        return self::SUCCESS;
    }
}
