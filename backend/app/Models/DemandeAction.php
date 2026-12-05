<?php

namespace App\Models;

use App\Models\Concerns\BelongsToEntreprise;
use App\Models\Concerns\HasUuid;
use Illuminate\Database\Eloquent\Model;

/** Historique des circuits : ajout seul. */
class DemandeAction extends Model
{
    use HasUuid, BelongsToEntreprise;

    public const UPDATED_AT = null;
    protected $table = 'demande_actions';
    protected $guarded = [];
    protected $casts = ['etape' => 'integer'];
}
