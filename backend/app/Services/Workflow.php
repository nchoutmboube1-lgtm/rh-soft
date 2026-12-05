<?php

namespace App\Services;

use App\Acces\Droits;
use App\Models\Circuit;
use App\Models\Conge;
use App\Models\Demande;
use App\Models\DemandeAction;
use App\Models\Employe;
use App\Models\FeuilleTemps;
use App\Models\Utilisateur;
use Illuminate\Support\Facades\DB;

/**
 * Circuits de validation. Les étapes suivent l'organigramme au moment de la demande :
 * manager (N+1), directeur (N+2, éventuellement seulement au-delà d'un nombre de jours) ou rôle (ex. RH).
 * Une étape sans valideur (pas de manager, ou valideur = demandeur) est sautée.
 * Les personnes ayant le niveau « validation » sur toute l'entreprise peuvent décider à toute étape.
 */
class Workflow
{
    public const TYPES = ['conge', 'feuille_temps', 'heures_sup'];
    public const MODULE = ['conge' => 'conges', 'feuille_temps' => 'temps', 'heures_sup' => 'temps'];
    public const LIBELLES = [
        'conge' => ['fr' => 'Congé et absence', 'en' => 'Leave and absence', 'es' => 'Vacaciones y ausencias'],
        'feuille_temps' => ['fr' => 'Feuille de temps', 'en' => 'Timesheet', 'es' => 'Hoja de horas'],
        'heures_sup' => ['fr' => 'Heures supplémentaires', 'en' => 'Overtime', 'es' => 'Horas extra'],
    ];

    public static function circuit(string $type): Circuit
    {
        return Circuit::firstOrCreate(['type_demande' => $type], [
            'libelle' => self::LIBELLES[$type], 'etapes' => config("temps.circuits.$type", [['type' => 'manager']]), 'actif' => true,
        ]);
    }

    /** Étapes résolues pour un employé (contexte : jours demandés). */
    public static function resoudre(string $type, Employe $e, array $contexte = []): array
    {
        $etapes = [];
        $demandeur = Utilisateur::where('employe_id', $e->id)->value('id');
        $manager = $e->manager_id ? Employe::find($e->manager_id) : null;
        foreach (self::circuit($type)->etapes as $i => $def) {
            if (! empty($def['jours_min']) && ($contexte['jours'] ?? 0) < $def['jours_min']) {
                continue;
            }
            $cible = null;
            $users = [];
            if ($def['type'] === 'manager' || $def['type'] === 'n2') {
                $cible = $def['type'] === 'manager' ? $manager : ($manager?->manager_id ? Employe::find($manager->manager_id) : null);
                if ($cible) {
                    $users = Utilisateur::where('employe_id', $cible->id)->where('actif', true)->pluck('id')->all();
                }
            } elseif ($def['type'] === 'role') {
                $users = Utilisateur::where('actif', true)->whereHas('roles', fn ($q) => $q->withoutGlobalScopes()->where('code', $def['role'] ?? 'rh'))->pluck('id')->all();
            }
            $users = array_values(array_diff($users, [$demandeur]));
            if (! $users) {
                continue;
            }
            $etapes[] = [
                'type' => $def['type'], 'role' => $def['role'] ?? null, 'delai_heures' => $def['delai_heures'] ?? null,
                'valideurs' => $users,
                'nom' => $cible ? trim($cible->prenoms.' '.$cible->nom) : null,
            ];
        }
        return $etapes;
    }

    public static function creer(string $type, Employe $e, ?string $objetId, string $resume, array $contexte = []): Demande
    {
        return DB::transaction(function () use ($type, $e, $objetId, $resume, $contexte) {
            $etapes = self::resoudre($type, $e, $contexte);
            $d = Demande::create([
                'type' => $type, 'employe_id' => $e->id, 'objet_id' => $objetId, 'statut' => 'en_attente', 'etape' => 0,
                'circuit' => $etapes, 'resume' => mb_substr($resume, 0, 255), 'cree_par' => auth()->id(), 'etape_depuis' => now(),
            ]);
            self::journal($d, 'creee');
            if (! $etapes) {
                self::finaliser($d, 'validee');
            } else {
                self::prevenirValideurs($d);
            }
            return $d;
        });
    }

    public static function peutAgir(Utilisateur $u, Demande $d): bool
    {
        if ($d->statut !== 'en_attente') {
            return false;
        }
        if (in_array($u->id, $d->circuit[$d->etape]['valideurs'] ?? [], true)) {
            return true;
        }
        $droit = Droits::pour($u, self::MODULE[$d->type]);
        return $droit['niveau'] === 'validation' && $droit['perimetre'] === 'entreprise' && $u->employe_id !== $d->employe_id;
    }

    public static function decider(Demande $d, Utilisateur $u, bool $valider, ?string $commentaire = null): Demande
    {
        abort_unless(self::peutAgir($u, $d), 403, 'droit_insuffisant');
        return DB::transaction(function () use ($d, $valider, $commentaire) {
            self::journal($d, $valider ? 'validee' : 'refusee', $commentaire);
            if (! $valider) {
                return self::finaliser($d, 'refusee', $commentaire);
            }
            if ($d->etape + 1 < count($d->circuit)) {
                $d->update(['etape' => $d->etape + 1, 'etape_depuis' => now(), 'relance_le' => null]);
                self::prevenirValideurs($d);
                return $d;
            }
            return self::finaliser($d, 'validee');
        });
    }

    public static function annuler(Demande $d): void
    {
        if ($d->statut === 'en_attente') {
            self::journal($d, 'annulee');
            self::finaliser($d, 'annulee', null, false);
        }
    }

    /** Relance les valideurs dont le délai est dépassé (tâche planifiée). */
    public static function relancer(): int
    {
        $n = 0;
        foreach (Demande::where('statut', 'en_attente')->get() as $d) {
            $delai = $d->circuit[$d->etape]['delai_heures'] ?? null;
            if (! $delai || ! $d->etape_depuis || $d->etape_depuis->gt(now()->subHours($delai))) {
                continue;
            }
            if ($d->relance_le && $d->relance_le->gt(now()->subHours($delai))) {
                continue;
            }
            self::journal($d, 'relance', null, null);
            $d->update(['relance_le' => now()]);
            self::prevenirValideurs($d, true);
            $n++;
        }
        return $n;
    }

    // ---------------------------------------------------------------------

    private static function finaliser(Demande $d, string $statut, ?string $commentaire = null, bool $prevenir = true): Demande
    {
        $d->update(['statut' => $statut]);
        if ($d->type === 'conge' && $d->objet_id) {
            Conge::whereKey($d->objet_id)->update(['statut' => ['validee' => 'valide', 'refusee' => 'refuse', 'annulee' => 'annule'][$statut]]);
        }
        if (in_array($d->type, ['feuille_temps', 'heures_sup'], true) && $d->objet_id) {
            FeuilleTemps::whereKey($d->objet_id)->update(['statut' => ['validee' => 'validee', 'refusee' => 'refusee', 'annulee' => 'brouillon'][$statut]]);
        }
        if ($prevenir) {
            $u = Utilisateur::where('employe_id', $d->employe_id)->value('id');
            Notifier::envoyer([$u], 'reponses', "demande_$statut", ['type' => $d->type, 'resume' => $d->resume, 'commentaire' => $commentaire], self::lien($d));
        }
        return $d;
    }

    private static function prevenirValideurs(Demande $d, bool $relance = false): void
    {
        $e = Employe::find($d->employe_id);
        Notifier::envoyer($d->circuit[$d->etape]['valideurs'] ?? [], 'validations', $relance ? 'demande_relance' : 'demande_a_valider',
            ['type' => $d->type, 'nom' => $e ? trim($e->prenoms.' '.$e->nom) : '', 'resume' => $d->resume], '/equipe');
    }

    private static function lien(Demande $d): string
    {
        return $d->type === 'conge' ? '/conges' : '/feuilles-de-temps';
    }

    private static function journal(Demande $d, string $action, ?string $commentaire = null, ?string $userId = 'auth'): void
    {
        DemandeAction::create([
            'demande_id' => $d->id, 'etape' => $d->etape, 'action' => $action,
            'utilisateur_id' => $userId === 'auth' ? auth()->id() : $userId, 'commentaire' => $commentaire, 'created_at' => now(),
        ]);
    }
}
