<?php

namespace App\Http\Controllers\Api;

use App\Acces\Authentification;
use App\Acces\Droits;
use App\Http\Controllers\Controller;
use Illuminate\Http\Request;

class AuthController extends Controller
{
    public function __construct(private Authentification $auth)
    {
    }

    public function connexion(Request $r)
    {
        $d = $r->validate([
            'entreprise' => 'nullable|string|max:40',
            'email' => 'required|email',
            'mot_de_passe' => 'required|string',
        ]);

        return $this->auth->connecter($d['entreprise'] ?? null, $d['email'], $d['mot_de_passe']);
    }

    public function verifier2fa(Request $r)
    {
        $d = $r->validate(['defi' => 'required|string', 'code' => 'required|digits:6']);
        return $this->auth->verifier2fa($d['defi'], $d['code']);
    }

    public function preparer2fa(Request $r)
    {
        return $this->auth->preparer2fa($r->user());
    }

    public function confirmer2fa(Request $r)
    {
        $d = $r->validate(['code' => 'required|digits:6']);
        return $this->auth->confirmer2fa($r->user(), $d['code']);
    }

    public function deconnexion(Request $r)
    {
        $r->user()->currentAccessToken()->delete();
        return response()->noContent();
    }

    public function changerMotDePasse(Request $r)
    {
        $d = $r->validate([
            'ancien' => 'required|string',
            'nouveau' => ['required', 'confirmed', \Illuminate\Validation\Rules\Password::min(12)->letters()->numbers()],
        ]);
        $this->auth->changerMotDePasse($r->user(), $d['ancien'], $d['nouveau']);
        return response()->noContent();
    }

    /** Préférences personnelles : langue de l'interface. */
    public function preferences(Request $r)
    {
        $d = $r->validate(['langue' => 'required|in:fr,en,es']);
        $r->user()->forceFill(['langue' => $d['langue']])->save();
        return $r->user()->only(['id', 'langue']);
    }

    public function moi(Request $r)
    {
        $u = $r->user();
        return [
            'entreprise' => ($e = \App\Models\Entreprise::withoutGlobalScopes()->find(\App\Support\EntrepriseContext::id()))
                ? ['code' => $e->code, 'raison_sociale' => $e->raison_sociale, 'sigle' => $e->sigle, 'pays_code' => $e->pays_code, 'devise' => $e->devise, 'theme' => $e->theme, 'langue_defaut' => $e->langue_defaut,
                    'logo' => $e->logo && preg_match('#^(https://|/)#', $e->logo) ? $e->logo : null, 'statut' => $e->statut]
                : null,
            'utilisateur' => $u->only(['id', 'email', 'entreprise_id', 'employe_id', 'langue', 'deux_facteurs_actif']),
            'roles' => $u->roles()->withoutGlobalScopes()->pluck('code'),
            'droits' => Droits::matrice($u),
        ];
    }

    /** Identité visuelle publique d'une entreprise (page de connexion) : nom, logo, langue. Aucune donnée sensible. */
    public function entreprisePublique(string $code)
    {
        $e = \App\Models\Entreprise::withoutGlobalScopes()->where('code', strtolower($code))->first();
        abort_if(! $e || $e->statut === 'suspendu', 404, 'entreprise_inconnue');
        $logo = $e->logo && preg_match('#^(https://|/)#', $e->logo) ? $e->logo : null;
        return ['raison_sociale' => $e->raison_sociale, 'sigle' => $e->sigle, 'logo' => $logo, 'langue_defaut' => $e->langue_defaut, 'theme' => $e->theme];
    }

    /** Logo de l'entreprise, servi par l'API (pas de lien symbolique de stockage sur l'hébergement mutualisé). */
    public function logo(string $code)
    {
        $e = \App\Models\Entreprise::withoutGlobalScopes()->where('code', strtolower($code))->first();
        $chemin = $e ? \App\Http\Controllers\Api\ParametresController::cheminLogo($e) : null;
        abort_unless($chemin && \Illuminate\Support\Facades\Storage::disk('local')->exists($chemin), 404);
        return \Illuminate\Support\Facades\Storage::disk('local')->response($chemin, null, [
            'Cache-Control' => 'public, max-age=86400',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
