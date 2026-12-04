<?php

namespace App\Http\Middleware;

use App\Models\Entreprise;
use App\Support\EntrepriseContext;
use Closure;
use Illuminate\Http\Request;

/**
 * Pose l'entreprise courante d'après l'utilisateur connecté : toutes les requêtes
 * suivantes sont filtrées. Le super-administrateur (sans entreprise) en choisit une
 * avec l'en-tête X-Entreprise (code de l'entreprise).
 */
class ContexteEntreprise
{
    public function handle(Request $request, Closure $next)
    {
        $user = $request->user();
        $id = $user?->entreprise_id;

        if ($user && $id === null && $request->hasHeader('X-Entreprise')) {
            $id = Entreprise::where('code', $request->header('X-Entreprise'))->value('id');
            abort_if($id === null, 404, 'entreprise_inconnue');
        }

        // Sans entreprise choisie, le super-administrateur n'accède qu'à la plateforme : sinon
        // les données de toutes les entreprises seraient mélangées (et aucune écriture n'aurait de sens).
        if ($user && $id === null && ! $request->is('api/v1/plateforme/*', 'api/v1/auth/*')) {
            return response()->json(['erreur' => 'entreprise_requise'], 400);
        }

        // Entreprise suspendue : plus aucun accès, même avec un jeton encore valide.
        if ($user && $user->entreprise_id !== null && Entreprise::where('id', $id)->value('statut') === 'suspendu') {
            return response()->json(['erreur' => 'entreprise_suspendue'], 403);
        }

        EntrepriseContext::set($id);
        try {
            return $next($request);
        } finally {
            EntrepriseContext::clear();
        }
    }
}
