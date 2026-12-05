<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Sur l'hébergement Business, une tâche planifiée Hostinger lance `schedule:run` chaque minute.
\Illuminate\Support\Facades\Schedule::command('rhsoft:appliquer-avenants')->dailyAt('00:10');
\Illuminate\Support\Facades\Schedule::command('rhsoft:deploiement')->everyMinute()->withoutOverlapping(10);
\Illuminate\Support\Facades\Schedule::command('rhsoft:rappels')->hourly()->withoutOverlapping(30);
\Illuminate\Support\Facades\Schedule::command('rhsoft:rappels --echeances')->dailyAt('07:00');
