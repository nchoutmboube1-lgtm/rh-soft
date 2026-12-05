<?php

namespace App\Models;

use App\Models\Concerns\BelongsToEntreprise;
use App\Models\Concerns\HasUuid;
use Illuminate\Database\Eloquent\Model;

class Bulletin extends Model
{
    use HasUuid, BelongsToEntreprise;

    protected $table = 'bulletins';
    protected $guarded = [];

    protected function casts(): array
    {
        return ['donnees' => 'encrypted:array'];
    }
}
