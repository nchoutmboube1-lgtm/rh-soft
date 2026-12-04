<?php

namespace App\Http\Middleware;

use App\Acces\Droits;
use Closure;
use Illuminate\Http\Request;

/** Contrôle côté serveur sur chaque requête : `droit:employes,ecriture`. */
class DroitModule
{
    public function handle(Request $request, Closure $next, string $module, string $niveau = 'lecture')
    {
        abort_unless($request->user() && Droits::peut($request->user(), $module, $niveau), 403, 'acces_refuse');
        return $next($request);
    }
}
