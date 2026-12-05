<?php

namespace App\Models;

use App\Models\Concerns\BelongsToEntreprise;
use App\Models\Concerns\HasUuid;
use Illuminate\Database\Eloquent\Model;

class Import extends Model
{
    use HasUuid, BelongsToEntreprise;

    protected $table = 'imports';
    protected $guarded = [];

    protected function casts(): array
    {
        return ['erreurs' => 'array'];
    }
}
