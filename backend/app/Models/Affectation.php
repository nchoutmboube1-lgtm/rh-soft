<?php

namespace App\Models;

use App\Models\Concerns\Audite;
use App\Models\Concerns\BelongsToEntreprise;
use App\Models\Concerns\HasUuid;
use Illuminate\Database\Eloquent\Model;

class Affectation extends Model
{
    use HasUuid, BelongsToEntreprise, Audite;

    protected $table = 'affectations';
    protected $guarded = [];

    protected function casts(): array
    {
        return ['jour' => 'date:Y-m-d'];
    }

    public function employe()
    {
        return $this->belongsTo(Employe::class);
    }
}
