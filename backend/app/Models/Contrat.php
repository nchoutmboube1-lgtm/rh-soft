<?php

namespace App\Models;

use App\Models\Concerns\Audite;
use App\Models\Concerns\BelongsToEntreprise;
use App\Models\Concerns\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class Contrat extends Model
{
    use HasUuid, SoftDeletes, BelongsToEntreprise, Audite;

    protected $table = 'contrats';
    protected $guarded = [];
    protected $auditMasques = ['salaire_base'];

    protected function casts(): array
    {
        return [
            'salaire_base' => 'encrypted',
            'temps_travail_hebdo' => 'decimal:2',
            'date_debut' => 'date:Y-m-d', 'date_fin' => 'date:Y-m-d', 'fin_essai' => 'date:Y-m-d',
        ];
    }

    public function employe()
    {
        return $this->belongsTo(Employe::class);
    }

    public function avenants()
    {
        return $this->hasMany(Avenant::class)->orderBy('date_effet');
    }
}
