<?php

namespace App\Acces;

use App\Models\Entreprise;
use App\Models\JournalAudit;
use App\Models\Utilisateur;
use App\Support\EntrepriseContext;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use PragmaRX\Google2FA\Google2FA;

/** Connexion : mot de passe, blocage après 3 échecs, double authentification. */
class Authentification
{
    public const MAX_ECHECS = 3;
    public const BLOCAGE_MINUTES = 15;
    public const INACTIVITE_MINUTES = 30;

    /**
     * @return array{etape:string, ...}  etape = connecte | 2fa_requise | 2fa_a_configurer
     * @throws ErreurConnexion
     */
    public function connecter(?string $codeEntreprise, string $email, string $motDePasse): array
    {
        $user = $this->trouver($codeEntreprise, $email);

        if ($user?->estBloque()) {
            throw new ErreurConnexion('compte_bloque', 423);
        }

        if (! $user || ! $user->actif || ! Hash::check($motDePasse, $user->mot_de_passe)) {
            if ($user) {
                $this->enregistrerEchec($user);
            }
            // Même réponse que l'utilisateur existe ou non : pas d'énumération des comptes.
            throw new ErreurConnexion('identifiants_invalides', 401);
        }

        $user->forceFill(['tentatives_echouees' => 0, 'bloque_jusqu_a' => null])->saveQuietly();

        if ($user->deux_facteurs_actif) {
            $defi = (string) Str::uuid();
            Cache::put("defi2fa:$defi", $user->id, now()->addMinutes(5));
            return ['etape' => '2fa_requise', 'defi' => $defi];
        }

        if (Droits::deuxFacteursObligatoire($user)) {
            // Jeton restreint : sert uniquement à configurer la double authentification.
            return ['etape' => '2fa_a_configurer', 'jeton' => $user->createToken('config-2fa', ['2fa:config'])->plainTextToken];
        }

        return $this->ouvrirSession($user);
    }

    public function verifier2fa(string $defi, string $code): array
    {
        $userId = Cache::get("defi2fa:$defi");
        $user = $userId ? Utilisateur::withoutGlobalScopes()->find($userId) : null;
        if (! $user) {
            throw new ErreurConnexion('defi_expire', 401);
        }
        if ($user->estBloque()) {
            throw new ErreurConnexion('compte_bloque', 423);
        }

        if (! (new Google2FA())->verifyKey($user->deux_facteurs_secret, $code)) {
            $this->enregistrerEchec($user);
            throw new ErreurConnexion('code_invalide', 401);
        }

        Cache::forget("defi2fa:$defi");
        return $this->ouvrirSession($user);
    }

    /** Étape 1 de l'activation : génère un secret (non encore actif). */
    public function preparer2fa(Utilisateur $user): array
    {
        $g = new Google2FA();
        $secret = $g->generateSecretKey();
        $user->forceFill(['deux_facteurs_secret' => $secret, 'deux_facteurs_actif' => false])->save();

        return [
            'secret' => $secret,
            'uri' => $g->getQRCodeUrl(config('app.name'), $user->email, $secret),
        ];
    }

    /** Étape 2 : l'utilisateur prouve qu'il a configuré son application ; renvoie un jeton complet. */
    public function confirmer2fa(Utilisateur $user, string $code): array
    {
        if (! $user->deux_facteurs_secret || ! (new Google2FA())->verifyKey($user->deux_facteurs_secret, $code)) {
            throw new ErreurConnexion('code_invalide', 422);
        }
        $user->forceFill(['deux_facteurs_actif' => true])->save();
        $user->currentAccessToken()?->delete();

        return $this->ouvrirSession($user);
    }

    /** Changement de mot de passe par l'utilisateur lui-même : les autres sessions sont fermées. */
    public function changerMotDePasse(Utilisateur $user, string $ancien, string $nouveau): void
    {
        if (! Hash::check($ancien, $user->mot_de_passe)) {
            throw new ErreurConnexion('ancien_mot_de_passe_invalide', 422);
        }
        if (Hash::check($nouveau, $user->mot_de_passe)) {
            throw new ErreurConnexion('mot_de_passe_identique', 422);
        }
        $user->forceFill(['mot_de_passe' => $nouveau])->save();
        $courant = $user->currentAccessToken()?->id;
        $user->tokens()->when($courant, fn ($q) => $q->where('id', '!=', $courant))->delete();
    }

    private function ouvrirSession(Utilisateur $user): array
    {
        $user->forceFill(['derniere_connexion' => now()])->saveQuietly();
        EntrepriseContext::runAs($user->entreprise_id, fn () => JournalAudit::enregistrer('connexion', $user));

        return ['etape' => 'connecte', 'jeton' => $user->createToken('session', ['*'])->plainTextToken];
    }

    private function trouver(?string $codeEntreprise, string $email): ?Utilisateur
    {
        $q = Utilisateur::withoutGlobalScopes()->where('email', mb_strtolower($email));

        if ($codeEntreprise === null || $codeEntreprise === '') {
            return $q->whereNull('entreprise_id')->first(); // super-administrateur éditeur
        }

        $entreprise = Entreprise::where('code', mb_strtolower(trim($codeEntreprise)))->first();
        if ($entreprise?->statut === 'suspendu') {
            throw new ErreurConnexion('entreprise_suspendue', 403);
        }
        return $entreprise ? $q->where('entreprise_id', $entreprise->id)->first() : null;
    }

    private function enregistrerEchec(Utilisateur $user): void
    {
        $echecs = $user->tentatives_echouees + 1;
        $user->forceFill(['tentatives_echouees' => $echecs]);
        if ($echecs >= self::MAX_ECHECS) {
            $user->bloque_jusqu_a = now()->addMinutes(self::BLOCAGE_MINUTES);
            $user->tentatives_echouees = 0;
        }
        $user->saveQuietly();
        EntrepriseContext::runAs($user->entreprise_id, fn () => JournalAudit::enregistrer(
            $echecs >= self::MAX_ECHECS ? 'blocage' : 'echec_connexion', $user,
        ));
    }
}
