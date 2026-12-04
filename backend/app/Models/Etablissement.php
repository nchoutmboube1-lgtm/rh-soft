<?php

namespace App\Models;

use App\Models\Concerns\Audite;
use App\Models\Concerns\BelongsToEntreprise;
use App\Models\Concerns\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class Etablissement extends Model
{
    use HasUuid, BelongsToEntreprise, Audite, SoftDeletes;

    protected $table = 'etablissements';
    protected $guarded = [];
    protected $casts = [];
}
