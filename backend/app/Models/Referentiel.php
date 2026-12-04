<?php

namespace App\Models;

use App\Models\Concerns\Audite;
use App\Models\Concerns\BelongsToEntreprise;
use App\Models\Concerns\HasUuid;
use Illuminate\Database\Eloquent\Model;

class Referentiel extends Model
{
    use HasUuid, BelongsToEntreprise, Audite;

    protected $table = 'referentiels';
    protected $guarded = [];
    protected $casts = ['libelle' => 'array', 'valeur' => 'array', 'actif' => 'boolean', 'date_debut' => 'date:Y-m-d', 'date_fin' => 'date:Y-m-d'];
}
