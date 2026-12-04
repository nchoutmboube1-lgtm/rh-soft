<?php

namespace App\Models;

use App\Models\Concerns\Audite;
use App\Models\Concerns\BelongsToEntreprise;
use App\Models\Concerns\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class Emploi extends Model
{
    use HasUuid, BelongsToEntreprise, Audite, SoftDeletes;

    protected $table = 'emplois';
    protected $guarded = [];
    protected $casts = ['intitule' => 'array', 'salaire_minimum' => 'decimal:2'];
}
