<?php

namespace App\Providers;

use App\Acces\Authentification;
use App\Models\PersonalAccessToken;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
use Laravel\Sanctum\Sanctum;

class AppServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        Sanctum::usePersonalAccessTokenModel(PersonalAccessToken::class);

        // Déconnexion après 30 minutes sans activité.
        Sanctum::authenticateAccessTokensUsing(function ($token, bool $valide) {
            $derniere = $token->last_used_at ?? $token->created_at;
            return $valide && $derniere->gt(now()->subMinutes(Authentification::INACTIVITE_MINUTES));
        });

        RateLimiter::for('connexion', fn (Request $r) => Limit::perMinute(10)->by($r->ip()));
    }
}
