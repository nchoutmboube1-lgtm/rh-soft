<?php

namespace App\Models;

use App\Models\Concerns\BelongsToEntreprise;
use App\Models\Concerns\HasUuid;
use Illuminate\Database\Eloquent\Model;

class CandidatAvis extends Model
{
    use HasUuid, BelongsToEntreprise;

    protected $table = 'candidat_avis';
    protected $guarded = [];
    public $timestamps = false;

    protected function casts(): array
    {
        return ['created_at' => 'datetime', 'note' => 'integer'];
    }
}
