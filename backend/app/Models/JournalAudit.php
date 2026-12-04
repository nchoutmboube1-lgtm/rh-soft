<?php

namespace App\Models;

use App\Support\EntrepriseContext;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Auth;
use LogicException;

/** Journal d'audit en ajout seul : aucune ligne n'est modifiable ni supprimable. */
class JournalAudit extends Model
{
    protected $table = 'journal_audit';
    public $timestamps = false;
    protected $guarded = [];
    protected $casts = ['avant' => 'array', 'apres' => 'array', 'created_at' => 'datetime'];

    protected static function booted(): void
    {
        static::updating(fn () => throw new LogicException("Le journal d'audit est en ajout seul."));
        static::deleting(fn () => throw new LogicException("Le journal d'audit est en ajout seul."));

        static::addGlobalScope('entreprise', function ($query) {
            if ($id = EntrepriseContext::id()) {
                $query->where('journal_audit.entreprise_id', $id);
            }
        });
    }

    public static function enregistrer(string $action, ?Model $cible = null, ?array $avant = null, ?array $apres = null): self
    {
        $requete = app()->runningInConsole() ? null : request();

        return static::create([
            'entreprise_id' => $cible?->getAttribute('entreprise_id') ?? EntrepriseContext::id(),
            'utilisateur_id' => Auth::id(),
            'action' => $action,
            'table_cible' => $cible?->getTable(),
            'cible_id' => $cible?->getKey(),
            'avant' => $avant,
            'apres' => $apres,
            'ip' => $requete?->ip(),
            'user_agent' => $requete ? mb_substr((string) $requete->userAgent(), 0, 255) : null,
            'created_at' => now(),
        ]);
    }
}
