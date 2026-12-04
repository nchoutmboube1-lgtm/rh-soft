<?php

namespace App\Models\Concerns;

use App\Models\Entreprise;
use App\Support\EntrepriseContext;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Séparation des clients : filtre global sur `entreprise_id` et remplissage
 * automatique à la création. À utiliser sur chaque table métier.
 */
trait BelongsToEntreprise
{
    public static function bootBelongsToEntreprise(): void
    {
        static::addGlobalScope('entreprise', function (Builder $query) {
            if ($id = EntrepriseContext::id()) {
                $query->where($query->getModel()->getTable().'.entreprise_id', $id);
            }
        });

        static::creating(function ($model) {
            if ($id = EntrepriseContext::id()) {
                // Dans une entreprise, on ne peut jamais écrire pour une autre.
                $model->entreprise_id = $id;
            }
        });
    }

    public function entreprise(): BelongsTo
    {
        return $this->belongsTo(Entreprise::class);
    }
}
