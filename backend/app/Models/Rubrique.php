<?php

namespace App\Models;

use App\Models\Concerns\Audite;
use App\Models\Concerns\BelongsToEntreprise;
use App\Models\Concerns\HasUuid;
use Illuminate\Database\Eloquent\Model;

class Rubrique extends Model
{
    use HasUuid, BelongsToEntreprise, Audite;

    protected $table = 'rubriques';
    protected $guarded = [];

    protected function casts(): array
    {
        return ['libelle' => 'array', 'imposable' => 'boolean', 'cotisable' => 'boolean', 'verrouille' => 'boolean', 'actif' => 'boolean', 'ordre' => 'integer'];
    }
}
