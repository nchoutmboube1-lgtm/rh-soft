<?php

namespace App\Models;

use App\Models\Concerns\Audite;
use App\Models\Concerns\BelongsToEntreprise;
use App\Models\Concerns\HasUuid;
use Illuminate\Database\Eloquent\Model;

class Candidat extends Model
{
    use HasUuid, BelongsToEntreprise, Audite;

    protected $table = 'candidats';
    protected $guarded = [];

    protected function casts(): array
    {
        return ['note' => 'float'];
    }
}
