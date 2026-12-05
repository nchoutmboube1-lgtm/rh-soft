<?php

namespace App\Models;

use App\Models\Concerns\Audite;
use App\Models\Concerns\BelongsToEntreprise;
use App\Models\Concerns\HasUuid;
use Illuminate\Database\Eloquent\Model;

class PeriodePaie extends Model
{
    use HasUuid, BelongsToEntreprise, Audite;

    protected $table = 'periodes_paie';
    protected $guarded = [];

    protected function casts(): array
    {
        return ['calcule_le' => 'datetime', 'cloture_le' => 'datetime'];
    }
}
