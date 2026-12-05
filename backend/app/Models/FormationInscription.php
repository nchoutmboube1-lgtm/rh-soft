<?php

namespace App\Models;

use App\Models\Concerns\Audite;
use App\Models\Concerns\BelongsToEntreprise;
use App\Models\Concerns\HasUuid;
use Illuminate\Database\Eloquent\Model;

class FormationInscription extends Model
{
    use HasUuid, BelongsToEntreprise, Audite;

    protected $table = 'formation_inscriptions';
    protected $guarded = [];

    protected function casts(): array
    {
        return ['satisfaction' => 'integer'];
    }
}
