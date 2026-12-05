<?php

namespace App\Models;

use App\Models\Concerns\Audite;
use App\Models\Concerns\BelongsToEntreprise;
use App\Models\Concerns\HasUuid;
use Illuminate\Database\Eloquent\Model;

class ElementPaie extends Model
{
    use HasUuid, BelongsToEntreprise, Audite;

    protected $table = 'elements_paie';
    protected $guarded = [];
    protected $auditMasques = ['montant'];

    protected function casts(): array
    {
        return ['montant' => 'encrypted', 'date_debut' => 'date:Y-m-d', 'date_fin' => 'date:Y-m-d'];
    }
}
