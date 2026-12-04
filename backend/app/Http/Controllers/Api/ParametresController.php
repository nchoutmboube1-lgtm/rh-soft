<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Entreprise;
use App\Support\EntrepriseContext;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;

/** Paramètres de l'entreprise courante : identité, langue, thème, logo. Le pays ne change qu'avec l'éditeur. */
class ParametresController extends Controller
{
    public const THEMES = ['corporate', 'clair', 'vif'];

    public function show()
    {
        return $this->presenter($this->entreprise());
    }

    public function modifier(Request $r)
    {
        $e = $this->entreprise();
        $d = $r->validate([
            'raison_sociale' => 'sometimes|required|string|max:200',
            'sigle' => 'sometimes|nullable|string|max:50',
            'adresse' => 'sometimes|nullable|string|max:500',
            'n_contribuable' => 'sometimes|nullable|string|max:50',
            'langue_defaut' => 'sometimes|required|in:fr,en,es',
            'theme' => ['sometimes', 'required', Rule::in(self::THEMES)],
        ]);
        $e->update($d);
        return $this->presenter($e->fresh());
    }

    /** Logo : PNG, JPEG ou WebP, 1 Mo au plus. Le SVG est refusé (il peut contenir du script). */
    public function televerserLogo(Request $r)
    {
        $r->validate(['logo' => 'required|file|mimes:png,jpg,jpeg,webp|mimetypes:image/png,image/jpeg,image/webp|max:1024']);
        $e = $this->entreprise();
        if ($ancien = self::cheminLogo($e)) {
            Storage::disk('local')->delete($ancien);
        }
        $ext = strtolower($r->file('logo')->extension()) === 'jpeg' ? 'jpg' : strtolower($r->file('logo')->extension());
        $r->file('logo')->storeAs('logos', $e->id.'.'.$ext, 'local');
        $e->update(['logo' => '/api/v1/auth/entreprise/'.$e->code.'/logo?v='.time()]);
        return $this->presenter($e->fresh());
    }

    public function supprimerLogo()
    {
        $e = $this->entreprise();
        if ($chemin = self::cheminLogo($e)) {
            Storage::disk('local')->delete($chemin);
        }
        $e->update(['logo' => null]);
        return $this->presenter($e->fresh());
    }

    /** Pays proposés (pack disponible ou à venir). */
    public function pays()
    {
        return collect(config('pays'))->map(fn ($p, $code) => ['code' => $code] + $p)->values();
    }

    public static function cheminLogo(Entreprise $e): ?string
    {
        foreach (['png', 'jpg', 'webp'] as $ext) {
            if (Storage::disk('local')->exists("logos/{$e->id}.$ext")) {
                return "logos/{$e->id}.$ext";
            }
        }
        return null;
    }

    private function entreprise(): Entreprise
    {
        return Entreprise::findOrFail(EntrepriseContext::id());
    }

    private function presenter(Entreprise $e): array
    {
        $pays = config('pays.'.$e->pays_code);
        return $e->only(['id', 'code', 'raison_sociale', 'sigle', 'pays_code', 'devise', 'langue_defaut', 'theme', 'adresse', 'n_contribuable', 'logo', 'statut'])
            + ['pays' => $pays ? ['nom' => $pays['nom'], 'pack' => $pays['pack']] : null];
    }
}
