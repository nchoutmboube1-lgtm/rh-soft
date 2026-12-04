<?php

namespace App\Models;

use App\Models\Concerns\Audite;
use App\Models\Concerns\HasUuid;
use App\Support\EntrepriseContext;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Rôle livré (entreprise_id NULL, commun) ou créé par une entreprise. */
class Role extends Model
{
    use HasUuid, Audite;

    protected $guarded = [];
    protected $casts = ['libelle' => 'array', 'systeme' => 'boolean'];

    protected static function booted(): void
    {
        // Une entreprise voit les rôles livrés et les siens, jamais ceux d'une autre.
        static::addGlobalScope('entreprise', function (Builder $q) {
            if ($id = EntrepriseContext::id()) {
                $q->where(fn ($w) => $w->whereNull('roles.entreprise_id')->orWhere('roles.entreprise_id', $id));
            }
        });
        static::creating(function (Role $role) {
            if ($id = EntrepriseContext::id()) {
                $role->entreprise_id = $id;
            }
        });
    }

    public function permissions(): HasMany
    {
        return $this->hasMany(Permission::class);
    }
}
