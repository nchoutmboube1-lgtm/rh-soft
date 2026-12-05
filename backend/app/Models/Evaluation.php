<?php

namespace App\Models;

use App\Models\Concerns\Audite;
use App\Models\Concerns\BelongsToEntreprise;
use App\Models\Concerns\HasUuid;
use Illuminate\Database\Eloquent\Model;

class Evaluation extends Model
{
    use HasUuid, BelongsToEntreprise, Audite;

    protected $table = 'evaluations';
    protected $guarded = [];

    protected function casts(): array
    {
        return ['objectifs' => 'array', 'competences' => 'array', 'note_globale' => 'float', 'signee_employe_le' => 'datetime', 'signee_manager_le' => 'datetime'];
    }
}
