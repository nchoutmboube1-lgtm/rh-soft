<?php

namespace App\Models\Concerns;

use Illuminate\Support\Str;

/** Clé primaire UUID v7 (triable dans le temps), générée par l'application. */
trait HasUuid
{
    public static function bootHasUuid(): void
    {
        static::creating(function ($model) {
            if (! $model->getKey()) {
                $model->setAttribute($model->getKeyName(), (string) Str::uuid7());
            }
        });
    }

    public function initializeHasUuid(): void
    {
        $this->incrementing = false;
        $this->keyType = 'string';
    }
}
