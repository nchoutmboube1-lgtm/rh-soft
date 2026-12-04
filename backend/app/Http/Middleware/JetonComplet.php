<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

/** Refuse les jetons restreints (configuration 2FA) sur toutes les routes métier. */
class JetonComplet
{
    public function handle(Request $request, Closure $next)
    {
        if (! $request->user()?->tokenCan('*')) {
            return response()->json(['erreur' => '2fa_a_configurer'], 403);
        }
        return $next($request);
    }
}
