<?php

namespace App\Models;

use App\Models\Concerns\Audite;
use App\Models\Concerns\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class Entreprise extends Model
{
    use HasUuid, SoftDeletes, Audite;

    protected $guarded = [];
    protected $casts = ['theme_couleurs' => 'array', 'parametres_paie' => 'array'];
}
