<?php

namespace App\Models;

use App\Models\Concerns\Audite;
use App\Models\Concerns\BelongsToEntreprise;
use App\Models\Concerns\HasUuid;
use Illuminate\Database\Eloquent\Model;

class CompteurConge extends Model
{
    use HasUuid, BelongsToEntreprise, Audite;

    protected $table = 'compteurs_conges';
    protected $guarded = [];

    protected function casts(): array
    {
        return ['report' => 'float', 'ajustement' => 'float'];
    }

    public function employe()
    {
        return $this->belongsTo(Employe::class);
    }
}
