<?php

namespace App\Models;

use App\Models\Concerns\Audite;
use App\Models\Concerns\BelongsToEntreprise;
use App\Models\Concerns\HasUuid;
use Illuminate\Database\Eloquent\Model;

class OffreEmploi extends Model
{
    use HasUuid, BelongsToEntreprise, Audite;

    protected $table = 'offres_emploi';
    protected $guarded = [];

    protected function casts(): array
    {
        return ['date_limite' => 'date:Y-m-d', 'nb_postes' => 'integer'];
    }
}
