<?php

namespace App\Models;

use App\Models\Concerns\Audite;
use App\Models\Concerns\BelongsToEntreprise;
use App\Models\Concerns\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class UniteOrg extends Model
{
    use HasUuid, BelongsToEntreprise, Audite, SoftDeletes;

    protected $table = 'unites_org';
    protected $guarded = [];
    protected $casts = ['libelle' => 'array', 'date_debut' => 'date:Y-m-d', 'date_fin' => 'date:Y-m-d'];

    public function parent()
    {
        return $this->belongsTo(self::class, 'parent_id');
    }

    public function enfants()
    {
        return $this->hasMany(self::class, 'parent_id');
    }

    /** Ouverte à la date donnée (historisation par dates d'effet). */
    public function scopeActive($q, ?string $date = null)
    {
        $date ??= now()->toDateString();
        return $q->where('date_debut', '<=', $date)->where(fn ($w) => $w->whereNull('date_fin')->orWhere('date_fin', '>=', $date));
    }
}
