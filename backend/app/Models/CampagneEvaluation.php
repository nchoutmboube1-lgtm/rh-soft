<?php

namespace App\Models;

use App\Models\Concerns\Audite;
use App\Models\Concerns\BelongsToEntreprise;
use App\Models\Concerns\HasUuid;
use Illuminate\Database\Eloquent\Model;

class CampagneEvaluation extends Model
{
    use HasUuid, BelongsToEntreprise, Audite;

    protected $table = 'campagnes_evaluation';
    protected $guarded = [];

    protected function casts(): array
    {
        return ['competences' => 'array', 'date_debut' => 'date:Y-m-d', 'date_fin' => 'date:Y-m-d', 'annee' => 'integer'];
    }
}
