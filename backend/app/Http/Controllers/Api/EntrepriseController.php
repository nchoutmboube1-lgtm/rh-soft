<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Entreprise;
use App\Models\Role;
use App\Models\Utilisateur;
use App\Support\EntrepriseContext;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rules\Password;

/** Réservé au super-administrateur éditeur : crée une entreprise et son administrateur. */
class EntrepriseController extends Controller
{
    public function index(Request $r)
    {
        abort_unless($r->user()->entreprise_id === null, 403, 'acces_refuse');
        return Entreprise::orderBy('raison_sociale')->get();
    }

    public function creer(Request $r)
    {
        abort_unless($r->user()->entreprise_id === null, 403, 'acces_refuse');

        $d = $r->validate([
            'code' => 'required|alpha_dash|max:40|unique:entreprises,code',
            'raison_sociale' => 'required|string|max:200',
            'sigle' => 'nullable|string|max:50',
            'pays_code' => 'required|alpha|size:2',
            'devise' => 'required|alpha|size:3',
            'langue_defaut' => 'required|in:fr,en,es',
            'theme' => 'nullable|string|max:30',
            'admin_email' => 'required|email',
            'admin_mot_de_passe' => ['required', Password::min(12)->letters()->numbers()],
        ]);

        return DB::transaction(function () use ($d) {
            $e = Entreprise::create([
                'code' => strtolower($d['code']),
                'raison_sociale' => $d['raison_sociale'],
                'sigle' => $d['sigle'] ?? null,
                'pays_code' => strtoupper($d['pays_code']),
                'devise' => strtoupper($d['devise']),
                'langue_defaut' => $d['langue_defaut'],
                'theme' => $d['theme'] ?? 'corporate',
            ]);
            EntrepriseContext::runAs($e->id, function () use ($e, $d) {
                $admin = Utilisateur::create([
                    'email' => $d['admin_email'],
                    'mot_de_passe' => $d['admin_mot_de_passe'],
                    'langue' => $d['langue_defaut'],
                ]);
                $admin->roles()->attach(Role::where('code', 'administrateur')->whereNull('entreprise_id')->value('id'));
            });
            return response()->json($e, 201);
        });
    }
}
