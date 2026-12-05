<?php

namespace App\Models;

use App\Models\Concerns\HasUuid;
use Illuminate\Database\Eloquent\Model;

/** Notification dans l'application : filtrée par utilisateur (pas par le filtre d'entreprise). */
class Notification extends Model
{
    use HasUuid;

    public const UPDATED_AT = null;
    protected $table = 'notifications';
    protected $guarded = [];
    protected $casts = ['params' => 'array', 'lue_le' => 'datetime'];
}
