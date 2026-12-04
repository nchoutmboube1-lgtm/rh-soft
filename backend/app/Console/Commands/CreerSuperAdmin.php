<?php

namespace App\Console\Commands;

use App\Models\Role;
use App\Models\Utilisateur;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rules\Password;

class CreerSuperAdmin extends Command
{
    protected $signature = 'rhsoft:super-admin {email} {--mot-de-passe= : Mot de passe (sinon demandé; pour usage non interactif)}';
    protected $description = "Crée le compte super-administrateur éditeur (sans entreprise)";

    public function handle(): int
    {
        $email = $this->argument('email');
        $mdp = $this->option('mot-de-passe') ?: $this->secret('Mot de passe (12 caractères minimum, lettres et chiffres)');

        $v = Validator::make(['email' => $email, 'mdp' => $mdp], ['email' => 'email', 'mdp' => [Password::min(12)->letters()->numbers()]]);
        if ($v->fails()) {
            $this->error($v->errors()->first());
            return self::FAILURE;
        }
        if (Utilisateur::withoutGlobalScopes()->whereNull('entreprise_id')->where('email', strtolower($email))->exists()) {
            $this->error('Ce compte existe déjà.');
            return self::FAILURE;
        }

        $u = Utilisateur::create(['entreprise_id' => null, 'email' => $email, 'mot_de_passe' => $mdp]);
        $u->roles()->attach(Role::withoutGlobalScopes()->where('code', 'super_admin')->whereNull('entreprise_id')->value('id'));
        $this->info("Super-administrateur créé : $email (la double authentification sera demandée à la première connexion).");
        return self::SUCCESS;
    }
}
