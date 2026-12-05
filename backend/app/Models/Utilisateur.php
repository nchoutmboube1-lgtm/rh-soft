<?php

namespace App\Models;

use App\Models\Concerns\Audite;
use App\Models\Concerns\BelongsToEntreprise;
use App\Models\Concerns\HasUuid;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Laravel\Sanctum\HasApiTokens;

class Utilisateur extends Authenticatable
{
    use HasApiTokens, HasUuid, SoftDeletes, BelongsToEntreprise, Audite;

    protected $table = 'utilisateurs';
    protected $guarded = [];
    protected $hidden = ['mot_de_passe', 'remember_token', 'deux_facteurs_secret'];

    protected function casts(): array
    {
        return [
            'mot_de_passe' => 'hashed',
            'preferences_notif' => 'array',
            'deux_facteurs_secret' => 'encrypted',
            'deux_facteurs_actif' => 'boolean',
            'actif' => 'boolean',
            'bloque_jusqu_a' => 'datetime',
            'derniere_connexion' => 'datetime',
        ];
    }

    public function setEmailAttribute(string $v): void
    {
        $this->attributes['email'] = mb_strtolower(trim($v));
    }

    public function getAuthPasswordName(): string
    {
        return 'mot_de_passe';
    }

    public function getAuthPassword(): string
    {
        return $this->mot_de_passe;
    }

    public function employe()
    {
        return $this->belongsTo(Employe::class);
    }

    public function roles(): BelongsToMany
    {
        return $this->belongsToMany(Role::class, 'utilisateur_role', 'utilisateur_id', 'role_id')->withPivot('unite_org_id');
    }

    public function estBloque(): bool
    {
        return $this->bloque_jusqu_a !== null && $this->bloque_jusqu_a->isFuture();
    }
}
