<?php

namespace App\Models;

use App\Models\Concerns\Audite;
use App\Models\Concerns\BelongsToEntreprise;
use App\Models\Concerns\HasUuid;
use Illuminate\Database\Eloquent\Model;

class Circuit extends Model
{
    use HasUuid, BelongsToEntreprise, Audite;

    protected $table = 'circuits';
    protected $guarded = [];

    protected function casts(): array
    {
        return ['libelle' => 'array', 'etapes' => 'array', 'actif' => 'boolean'];
    }

    public function employe()
    {
        return $this->belongsTo(Employe::class);
    }
}
