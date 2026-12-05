<?php

namespace App\Models;

use App\Models\Concerns\Audite;
use App\Models\Concerns\BelongsToEntreprise;
use App\Models\Concerns\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

/** Fichier du dossier de l'employé. Chaque nouvelle version est une ligne ; groupe_id relie les versions. */
class Document extends Model
{
    use HasUuid, SoftDeletes, BelongsToEntreprise, Audite;

    public const DOSSIERS = ['contrats', 'identite', 'diplomes', 'attestations', 'bulletins', 'evaluations', 'medical', 'autres'];
    /** Dossiers dont le contenu n'est vu que par le titulaire et les droits « validation ». */
    public const RESTREINTS = ['medical'];

    protected $table = 'documents';
    protected $guarded = [];
    protected $hidden = ['fichier'];

    protected function casts(): array
    {
        return ['valide_jusqu_a' => 'date:Y-m-d', 'confidentiel' => 'boolean', 'derniere' => 'boolean'];
    }

    public function employe()
    {
        return $this->belongsTo(Employe::class);
    }
}
