<?php

namespace App\Models\Concerns;

use App\Models\JournalAudit;

/**
 * Chaque création, modification ou suppression écrit une ligne dans le journal d'audit,
 * avec l'état avant et après. Les champs listés dans $auditMasques ne sont jamais copiés.
 */
trait Audite
{
    public static function bootAudite(): void
    {
        static::created(fn ($m) => JournalAudit::enregistrer('creation', $m, null, $m->donneesAudit($m->getAttributes())));

        static::updated(function ($m) {
            $changes = $m->getChanges();
            unset($changes['updated_at']);
            if ($changes === []) {
                return;
            }
            $avant = array_intersect_key($m->getOriginal(), $changes);
            JournalAudit::enregistrer('modification', $m, $m->donneesAudit($avant), $m->donneesAudit($changes));
        });

        static::deleted(fn ($m) => JournalAudit::enregistrer('suppression', $m, $m->donneesAudit($m->getAttributes()), null));
    }

    protected function donneesAudit(array $data): array
    {
        $masques = $this->auditMasques ?? ['mot_de_passe', 'remember_token', 'deux_facteurs_secret'];
        foreach ($masques as $champ) {
            if (array_key_exists($champ, $data)) {
                $data[$champ] = '***';
            }
        }
        return $data;
    }
}
