<?php

namespace App\Models;

use App\Models\Concerns\Audite;
use App\Models\Concerns\BelongsToEntreprise;
use App\Models\Concerns\HasUuid;
use Illuminate\Database\Eloquent\Model;

class Avenant extends Model
{
    use HasUuid, BelongsToEntreprise, Audite;

    protected $table = 'avenants';
    protected $guarded = [];
    protected $auditMasques = ['avant', 'apres'];

    protected function casts(): array
    {
        return ['avant' => 'encrypted:array', 'apres' => 'encrypted:array', 'date_effet' => 'date:Y-m-d', 'applique_le' => 'datetime'];
    }
}
