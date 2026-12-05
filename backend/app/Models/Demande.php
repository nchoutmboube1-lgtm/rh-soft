<?php

namespace App\Models;

use App\Models\Concerns\Audite;
use App\Models\Concerns\BelongsToEntreprise;
use App\Models\Concerns\HasUuid;
use Illuminate\Database\Eloquent\Model;

class Demande extends Model
{
    use HasUuid, BelongsToEntreprise, Audite;

    protected $table = 'demandes';
    protected $guarded = [];

    protected function casts(): array
    {
        return ['circuit' => 'array', 'etape' => 'integer', 'etape_depuis' => 'datetime', 'relance_le' => 'datetime'];
    }

    public function employe()
    {
        return $this->belongsTo(Employe::class);
    }
}
