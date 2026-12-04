<?php

namespace App\Models;

use App\Models\Concerns\BelongsToEntreprise;
use App\Models\Concerns\HasUuid;
use Illuminate\Database\Eloquent\Model;

/** Historique de carrière : ajout seul côté application. */
class Parcours extends Model
{
    use HasUuid, BelongsToEntreprise;

    protected $table = 'parcours';
    protected $guarded = [];
    protected $casts = ['details' => 'array', 'date_effet' => 'date:Y-m-d'];
}
