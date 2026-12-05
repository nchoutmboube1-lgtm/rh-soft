<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Notification;
use App\Services\Notifier;
use App\Support\EntrepriseContext;
use Illuminate\Http\Request;

/** Centre de notifications de l'utilisateur connecté et préférences par catégorie. */
class NotificationController extends Controller
{
    private function base(Request $r)
    {
        return Notification::where('utilisateur_id', $r->user()->id)
            ->where(fn ($q) => $q->whereNull('entreprise_id')->orWhere('entreprise_id', EntrepriseContext::id()));
    }

    public function index(Request $r)
    {
        $q = $this->base($r)->orderByDesc('created_at')
            ->when($r->filled('categorie'), fn ($q) => $q->where('categorie', $r->input('categorie')))
            ->when($r->boolean('non_lues'), fn ($q) => $q->whereNull('lue_le'));
        $parCat = $this->base($r)->whereNull('lue_le')->selectRaw('categorie, count(*) n')->groupBy('categorie')->pluck('n', 'categorie');
        return [
            'liste' => $q->limit(min((int) $r->input('limite', 50), 200))->get(['id', 'categorie', 'cle', 'params', 'lien', 'lue_le', 'created_at']),
            'non_lues' => (int) $parCat->sum(), 'par_categorie' => $parCat,
        ];
    }

    public function compte(Request $r)
    {
        return ['non_lues' => $this->base($r)->whereNull('lue_le')->count()];
    }

    public function lire(Request $r, string $id)
    {
        $n = $this->base($r)->findOrFail($id);
        $n->update(['lue_le' => $n->lue_le ?? now()]);
        return $n;
    }

    public function toutLire(Request $r)
    {
        return ['nb' => $this->base($r)->whereNull('lue_le')->update(['lue_le' => now()])];
    }

    public function preferences(Request $r)
    {
        return Notifier::preferences($r->user());
    }

    public function modifierPreferences(Request $r)
    {
        $regles = [];
        foreach (Notifier::CATEGORIES as $c) {
            foreach (['appli', 'email', 'sms'] as $canal) {
                $regles["$c.$canal"] = 'nullable|boolean';
            }
        }
        $d = $r->validate($regles);
        $prefs = Notifier::preferences($r->user());
        foreach (Notifier::CATEGORIES as $c) {
            foreach (['appli', 'email', 'sms'] as $canal) {
                if (isset($d[$c][$canal])) {
                    $prefs[$c][$canal] = (bool) $d[$c][$canal];
                }
            }
        }
        $r->user()->update(['preferences_notif' => $prefs]);
        return $prefs;
    }
}
