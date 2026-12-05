<?php

namespace App\Models;

use App\Models\Concerns\Audite;
use App\Models\Concerns\BelongsToEntreprise;
use App\Models\Concerns\HasUuid;
use Illuminate\Database\Eloquent\Model;

class VariablePaie extends Model
{
    use HasUuid, BelongsToEntreprise, Audite;

    protected $table = 'variables_paie';
    protected $guarded = [];
    protected $auditMasques = ['montant'];

    protected function casts(): array
    {
        return ['montant' => 'encrypted', 'quantite' => 'float'];
    }
}
