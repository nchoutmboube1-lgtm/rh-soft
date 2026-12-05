<?php

namespace App\Models;

use App\Models\Concerns\Audite;
use App\Models\Concerns\BelongsToEntreprise;
use App\Models\Concerns\HasUuid;
use Illuminate\Database\Eloquent\Model;

class Conge extends Model
{
    use HasUuid, BelongsToEntreprise, Audite;

    protected $table = 'conges';
    protected $guarded = [];

    protected function casts(): array
    {
        return ['date_debut' => 'date:Y-m-d', 'date_fin' => 'date:Y-m-d', 'nb_jours' => 'float'];
    }

    public function employe()
    {
        return $this->belongsTo(Employe::class);
    }
}
