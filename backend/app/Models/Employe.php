<?php

namespace App\Models;

use App\Models\Concerns\Audite;
use App\Models\Concerns\BelongsToEntreprise;
use App\Models\Concerns\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class Employe extends Model
{
    use HasUuid, SoftDeletes, BelongsToEntreprise, Audite;

    /** Champs chiffrés en base : jamais copiés en clair dans le journal. */
    public const SENSIBLES = ['n_cnps', 'niu', 'rib'];

    protected $table = 'employes';
    protected $guarded = [];
    protected $auditMasques = ['n_cnps', 'niu', 'rib'];

    protected function casts(): array
    {
        return [
            'n_cnps' => 'encrypted', 'niu' => 'encrypted', 'rib' => 'encrypted',
            'date_naissance' => 'date:Y-m-d', 'date_embauche' => 'date:Y-m-d', 'date_sortie' => 'date:Y-m-d',
        ];
    }

    public function contrats()
    {
        return $this->hasMany(Contrat::class);
    }

    public function parcours()
    {
        return $this->hasMany(Parcours::class)->orderBy('date_effet')->orderBy('created_at');
    }

    public function emploi()
    {
        return $this->belongsTo(Emploi::class);
    }
}
