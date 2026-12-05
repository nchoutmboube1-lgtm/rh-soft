<?php

namespace App\Models;

use App\Models\Concerns\Audite;
use App\Models\Concerns\BelongsToEntreprise;
use App\Models\Concerns\HasUuid;
use Illuminate\Database\Eloquent\Model;

class FeuilleTemps extends Model
{
    use HasUuid, BelongsToEntreprise, Audite;

    protected $table = 'feuilles_temps';
    protected $guarded = [];

    protected function casts(): array
    {
        return ['semaine' => 'date:Y-m-d', 'lignes' => 'array', 'total' => 'float', 'heures_sup' => 'float'];
    }

    public function employe()
    {
        return $this->belongsTo(Employe::class);
    }
}
