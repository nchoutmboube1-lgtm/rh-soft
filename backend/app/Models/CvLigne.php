<?php

namespace App\Models;

use App\Models\Concerns\Audite;
use App\Models\Concerns\BelongsToEntreprise;
use App\Models\Concerns\HasUuid;
use Illuminate\Database\Eloquent\Model;

class CvLigne extends Model
{
    use HasUuid, BelongsToEntreprise, Audite;

    public const TYPES = ['experience', 'formation', 'certification', 'competence', 'langue'];

    protected $table = 'cv_lignes';
    protected $guarded = [];

    protected function casts(): array
    {
        return ['date_debut' => 'date:Y-m-d', 'date_fin' => 'date:Y-m-d', 'niveau' => 'integer', 'ordre' => 'integer'];
    }
}
