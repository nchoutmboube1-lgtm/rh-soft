<?php

namespace App\Http\Controllers\Api;

use App\Acces\Droits;
use App\Acces\Modules;
use App\Acces\Perimetre;
use App\Http\Controllers\Controller;
use App\Models\Emploi;
use App\Models\Employe;
use App\Models\Etablissement;
use App\Models\Import;
use App\Models\Parcours;
use App\Models\Referentiel;
use App\Models\UniteOrg;
use App\Models\Utilisateur;
use App\Support\Xlsx;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Imports et exports Excel/CSV. Import des employés en deux temps : analyse (aucune écriture),
 * puis application, tout ou rien, seulement s'il n'y a aucune erreur.
 * Les erreurs sont des codes (requis, invalide, inconnu, doublon, date) traduits par l'interface.
 */
class ImportController extends Controller
{
    /** Colonnes du modèle : clé => libellés fr, en, es (tous acceptés en en-tête). */
    public const COLONNES = [
        'matricule' => ['Matricule', 'Employee ID', 'Matrícula'],
        'civilite' => ['Civilité (M, Mme)', 'Title (M, Mme)', 'Tratamiento (M, Mme)'],
        'nom' => ['Nom *', 'Last name *', 'Apellidos *'],
        'prenoms' => ['Prénoms *', 'First names *', 'Nombres *'],
        'date_naissance' => ['Date de naissance', 'Date of birth', 'Fecha de nacimiento'],
        'lieu_naissance' => ['Lieu de naissance', 'Place of birth', 'Lugar de nacimiento'],
        'sexe' => ['Sexe (M, F)', 'Sex (M, F)', 'Sexo (M, F)'],
        'nationalite' => ['Nationalité (CM, FR…)', 'Nationality (CM, FR…)', 'Nacionalidad (CM, FR…)'],
        'situation_familiale' => ['Situation familiale', 'Marital status', 'Estado civil'],
        'nb_enfants' => ["Nombre d'enfants", 'Number of children', 'Número de hijos'],
        'telephone' => ['Téléphone', 'Phone', 'Teléfono'],
        'email' => ['E-mail', 'Email', 'Correo electrónico'],
        'adresse' => ['Adresse', 'Address', 'Dirección'],
        'date_embauche' => ["Date d'embauche *", 'Hire date *', 'Fecha de contratación *'],
        'unite_code' => ['Code unité', 'Unit code', 'Código de unidad'],
        'etablissement' => ['Établissement', 'Site', 'Establecimiento'],
        'emploi_code' => ['Code emploi', 'Job code', 'Código de puesto'],
        'manager_matricule' => ['Matricule du manager', 'Manager ID', 'Matrícula del gerente'],
        'banque_code' => ['Code banque', 'Bank code', 'Código de banco'],
        'rib' => ['RIB', 'Bank account (RIB)', 'Cuenta bancaria (RIB)'],
        'n_cnps' => ['N° CNPS', 'Social security no.', 'N.º seguridad social'],
        'niu' => ['NIU', 'Tax ID (NIU)', 'NIF (NIU)'],
    ];
    private const LANGUES = ['fr' => 0, 'en' => 1, 'es' => 2];
    private const SITUATIONS = ['celibataire' => 'celibataire', 'single' => 'celibataire', 'soltero' => 'celibataire', 'soltera' => 'celibataire',
        'marie' => 'marie', 'mariee' => 'marie', 'married' => 'marie', 'casado' => 'marie', 'casada' => 'marie',
        'divorce' => 'divorce', 'divorcee' => 'divorce', 'divorced' => 'divorce', 'divorciado' => 'divorce', 'divorciada' => 'divorce',
        'veuf' => 'veuf', 'veuve' => 'veuf', 'widowed' => 'veuf', 'viudo' => 'veuf', 'viuda' => 'veuf'];
    public const LIGNES_MAX = 5000;

    public function modele(Request $r)
    {
        $l = self::LANGUES[$this->langue($r)] ?? 0;
        $entetes = array_map(fn ($libs) => $libs[$l], self::COLONNES);
        $exemple = ['', 'Mme', 'NGO BASSA', 'Marie', '14/03/1990', 'Douala', 'F', 'CM', 'marie', 2, '+237 6 55 01 23 45',
            'm.ngobassa@exemple.cm', 'Douala, Akwa', '01/03/2020', '', '', '', '', '', '', '', ''];
        $aide = [
            ['fr' => 'Une ligne par employé. Les colonnes marquées * sont obligatoires pour un nouvel employé.', 'en' => 'One row per employee. Columns marked * are required for a new employee.', 'es' => 'Una fila por empleado. Las columnas con * son obligatorias para un empleado nuevo.'],
            ['fr' => 'Matricule vide : il est attribué automatiquement. Matricule existant : l\'employé est mis à jour avec les cellules remplies.', 'en' => 'Empty ID: assigned automatically. Existing ID: the employee is updated with the filled cells.', 'es' => 'Matrícula vacía: se asigna automáticamente. Matrícula existente: se actualiza el empleado con las celdas rellenadas.'],
            ['fr' => 'Dates au format JJ/MM/AAAA. Situation familiale : celibataire, marie, divorce ou veuf.', 'en' => 'Dates as DD/MM/YYYY. Marital status: celibataire, marie, divorce or veuf.', 'es' => 'Fechas en formato DD/MM/AAAA. Estado civil: celibataire, marie, divorce o veuf.'],
            ['fr' => 'Unité, emploi et banque : utilisez les codes de l\'organigramme et des référentiels (feuille « Codes »).', 'en' => 'Unit, job and bank: use the codes from the org chart and reference lists ("Codes" sheet).', 'es' => 'Unidad, puesto y banco: use los códigos del organigrama y de las referencias (hoja «Codes»).'],
            ['fr' => 'Supprimez la ligne d\'exemple avant l\'import.', 'en' => 'Delete the example row before importing.', 'es' => 'Elimine la fila de ejemplo antes de importar.'],
        ];
        $lang = $this->langue($r);
        $codes = [['Type', 'Code', $lang === 'en' ? 'Label' : ($lang === 'es' ? 'Nombre' : 'Libellé')]];
        foreach (UniteOrg::orderBy('code')->get() as $u) {
            $codes[] = ['unite', $u->code, $this->libelle($u->libelle, $lang)];
        }
        foreach (Etablissement::orderBy('nom')->get() as $e) {
            $codes[] = ['etablissement', $e->nom, $e->ville];
        }
        foreach (Emploi::orderBy('code')->get() as $e) {
            $codes[] = ['emploi', $e->code, $this->libelle($e->intitule, $lang)];
        }
        foreach (Referentiel::where('type', 'banque')->orderBy('code')->get() as $b) {
            $codes[] = ['banque', $b->code, $this->libelle($b->libelle, $lang)];
        }
        $xlsx = Xlsx::ecrire([
            ['nom' => $lang === 'en' ? 'Employees' : ($lang === 'es' ? 'Empleados' : 'Employés'), 'lignes' => [array_values($entetes), $exemple]],
            ['nom' => 'Codes', 'lignes' => $codes],
            ['nom' => $lang === 'en' ? 'Help' : ($lang === 'es' ? 'Ayuda' : 'Aide'), 'lignes' => array_merge([[$lang === 'en' ? 'How to fill in' : ($lang === 'es' ? 'Cómo rellenar' : 'Comment remplir')]], array_map(fn ($a) => [$a[$lang] ?? $a['fr']], $aide))],
        ]);
        return response($xlsx, 200, [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition' => 'attachment; filename="modele-import-employes.xlsx"',
        ]);
    }

    /** Analyse (simulation=1, par défaut) ou application (simulation=0) d'un fichier d'employés. */
    public function employes(Request $r)
    {
        abort_unless(Perimetre::employeIds($r->user(), Modules::EMPLOYES) === null, 403, 'droit_insuffisant');
        $r->validate(['fichier' => 'required|file|max:10240|extensions:xlsx,csv', 'simulation' => 'nullable|boolean']);
        $f = $r->file('fichier');
        try {
            $lignes = Xlsx::lire($f->getRealPath(), $f->getClientOriginalName());
        } catch (\Throwable) {
            abort(422, 'fichier_illisible');
        }
        abort_if(count($lignes) < 2, 422, 'fichier_vide');
        abort_if(count($lignes) - 1 > self::LIGNES_MAX, 422, 'trop_de_lignes');

        [$colonnes, $inconnues] = $this->lireEntetes($lignes[0]);
        abort_unless(isset($colonnes['nom']) && isset($colonnes['prenoms']), 422, 'entetes_invalides');

        $analyse = $this->analyser(array_slice($lignes, 1), $colonnes);
        $resultat = [
            'nb_lignes' => count($lignes) - 1,
            'a_creer' => count(array_filter($analyse['lignes'], fn ($l) => ! $l['existant'])),
            'a_modifier' => count(array_filter($analyse['lignes'], fn ($l) => $l['existant'])),
            'erreurs' => array_slice($analyse['erreurs'], 0, 200),
            'nb_erreurs' => count($analyse['erreurs']),
            'colonnes_ignorees' => $inconnues,
            'apercu' => array_map(fn ($l) => ['ligne' => $l['ligne'], 'existant' => (bool) $l['existant']] + array_intersect_key($l['donnees'], array_flip(['matricule', 'nom', 'prenoms', 'date_embauche'])), array_slice($analyse['lignes'], 0, 10)),
        ];
        if ($r->boolean('simulation', true)) {
            return $resultat;
        }

        $import = new Import([
            'type' => 'employes', 'nom_fichier' => mb_substr($f->getClientOriginalName(), 0, 190),
            'nb_lignes' => $resultat['nb_lignes'], 'utilisateur_id' => $r->user()->id,
        ]);
        if ($analyse['erreurs']) {
            $import->fill(['statut' => 'rejete', 'erreurs' => array_slice($analyse['erreurs'], 0, 50)])->save();
            return response()->json($resultat + ['import' => $import], 422);
        }
        [$crees, $modifies] = $this->appliquer($analyse['lignes']);
        $import->fill(['statut' => 'applique', 'nb_crees' => $crees, 'nb_modifies' => $modifies])->save();
        return $resultat + ['import' => $import, 'nb_crees' => $crees, 'nb_modifies' => $modifies];
    }

    public function historique(Request $r)
    {
        $imports = Import::orderByDesc('created_at')->limit(30)->get();
        $users = Utilisateur::withoutGlobalScopes()->whereIn('id', $imports->pluck('utilisateur_id')->filter())->pluck('email', 'id');
        return $imports->map(fn ($i) => $i->toArray() + ['utilisateur' => $users[$i->utilisateur_id] ?? null]);
    }

    /** Export Excel des employés visibles (sans les données sensibles sauf droit d'écriture). */
    public function exportEmployes(Request $r)
    {
        $u = $r->user();
        $ids = Perimetre::employeIds($u, Modules::EMPLOYES);
        $sensibles = Droits::peut($u, Modules::EMPLOYES, 'ecriture');
        $lang = $this->langue($r);
        $l = self::LANGUES[$lang] ?? 0;
        $cles = array_keys(self::COLONNES);
        if (! $sensibles) {
            $cles = array_values(array_diff($cles, ['rib', 'n_cnps', 'niu', 'banque_code']));
        }
        $q = Employe::query()->when($ids !== null, fn ($q) => $q->whereIn('id', $ids))
            ->when($r->filled('statut'), fn ($q) => $q->where('statut', $r->input('statut')), fn ($q) => $q->where('statut', '!=', 'sorti'))
            ->orderBy('nom')->orderBy('prenoms');
        $unites = UniteOrg::pluck('code', 'id');
        $etabs = Etablissement::pluck('nom', 'id');
        $emplois = Emploi::pluck('code', 'id');
        $banques = Referentiel::where('type', 'banque')->pluck('code', 'id');
        $matricules = Employe::withTrashed()->pluck('matricule', 'id');
        $lignes = [array_map(fn ($k) => rtrim(self::COLONNES[$k][$l], ' *'), $cles)];
        $statut = ['fr' => 'Statut', 'en' => 'Status', 'es' => 'Estado'][$lang];
        $lignes[0][] = $statut;
        foreach ($q->cursor() as $e) {
            $v = [
                'unite_code' => $unites[$e->unite_org_id] ?? '', 'etablissement' => $etabs[$e->etablissement_id] ?? '',
                'emploi_code' => $emplois[$e->emploi_id] ?? '', 'manager_matricule' => $matricules[$e->manager_id] ?? '',
                'banque_code' => $banques[$e->banque_id] ?? '',
                'date_naissance' => $e->date_naissance?->format('d/m/Y') ?? '', 'date_embauche' => $e->date_embauche?->format('d/m/Y') ?? '',
            ];
            $row = array_map(fn ($k) => $v[$k] ?? (string) ($e->{$k} ?? ''), $cles);
            $row[] = $e->statut;
            $lignes[] = $row;
        }
        $nom = ['fr' => 'employes', 'en' => 'employees', 'es' => 'empleados'][$lang].'-'.now()->format('Y-m-d').'.xlsx';
        return response(Xlsx::ecrire([['nom' => ['fr' => 'Employés', 'en' => 'Employees', 'es' => 'Empleados'][$lang], 'lignes' => $lignes]]), 200, [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition' => 'attachment; filename="'.$nom.'"',
        ]);
    }

    // ---------------------------------------------------------------------

    private function lireEntetes(array $entetes): array
    {
        $alias = [];
        foreach (self::COLONNES as $cle => $libs) {
            $alias[$this->normaliser($cle)] = $cle;
            foreach ($libs as $lib) {
                $alias[$this->normaliser($lib)] = $cle;
                $alias[$this->normaliser(preg_replace('/\s*\(.*\)\s*/', '', $lib))] = $cle;
            }
        }
        $colonnes = $inconnues = [];
        foreach ($entetes as $i => $h) {
            $n = $this->normaliser($h);
            if ($n === '') {
                continue;
            }
            if (isset($alias[$n]) && ! isset($colonnes[$alias[$n]])) {
                $colonnes[$alias[$n]] = $i;
            } else {
                $inconnues[] = $h;
            }
        }
        return [$colonnes, $inconnues];
    }

    private function analyser(array $lignes, array $colonnes): array
    {
        $unites = UniteOrg::get(['id', 'code'])->mapWithKeys(fn ($u) => [mb_strtolower($u->code) => $u->id]);
        $etabs = Etablissement::get(['id', 'nom'])->mapWithKeys(fn ($e) => [mb_strtolower($e->nom) => $e->id]);
        $emplois = Emploi::get(['id', 'code'])->mapWithKeys(fn ($e) => [mb_strtolower($e->code) => $e->id]);
        $banques = Referentiel::where('type', 'banque')->get(['id', 'code'])->mapWithKeys(fn ($b) => [mb_strtolower($b->code) => $b->id]);
        $existants = Employe::withTrashed()->get(['id', 'matricule', 'deleted_at'])->keyBy(fn ($e) => mb_strtolower($e->matricule));
        $emails = Employe::whereNotNull('email')->pluck('id', 'email')->mapWithKeys(fn ($id, $m) => [mb_strtolower($m) => $id]);

        $sortie = $erreurs = $vusMatricules = $vusEmails = [];
        $matriculesFichier = [];
        foreach ($lignes as $i => $cells) {
            $m = trim($cells[$colonnes['matricule'] ?? -1] ?? '');
            if ($m !== '') {
                $matriculesFichier[mb_strtolower($m)] = true;
            }
        }
        foreach ($lignes as $i => $cells) {
            $no = $i + 2;
            $v = fn (string $k) => isset($colonnes[$k]) ? trim((string) ($cells[$colonnes[$k]] ?? '')) : '';
            $err = function (string $champ, string $code, string $valeur = '') use (&$erreurs, $no) {
                $erreurs[] = ['ligne' => $no, 'champ' => $champ, 'code' => $code, 'valeur' => mb_substr($valeur, 0, 60)];
            };
            $d = [];
            $matricule = $v('matricule');
            $existant = null;
            if ($matricule !== '') {
                if (mb_strlen($matricule) > 30) {
                    $err('matricule', 'invalide', $matricule);
                }
                $k = mb_strtolower($matricule);
                if (isset($vusMatricules[$k])) {
                    $err('matricule', 'doublon', $matricule);
                }
                $vusMatricules[$k] = true;
                $existant = $existants[$k] ?? null;
                if ($existant?->deleted_at) {
                    $err('matricule', 'doublon', $matricule);
                    $existant = null;
                }
                $d['matricule'] = $matricule;
            }
            foreach (['nom' => 100, 'prenoms' => 150, 'lieu_naissance' => 100, 'telephone' => 30, 'adresse' => 500, 'rib' => 60, 'n_cnps' => 50, 'niu' => 50] as $k => $max) {
                $x = $v($k);
                if ($x !== '') {
                    mb_strlen($x) > $max ? $err($k, 'invalide', $x) : $d[$k] = $k === 'nom' ? mb_strtoupper($x) : $x;
                }
            }
            if (! $existant) {
                foreach (['nom', 'prenoms', 'date_embauche'] as $k) {
                    if ($v($k) === '') {
                        $err($k, 'requis');
                    }
                }
            }
            if (($x = $v('civilite')) !== '') {
                $c = ['m' => 'M', 'mr' => 'M', 'm.' => 'M', 'monsieur' => 'M', 'mme' => 'Mme', 'madame' => 'Mme', 'mrs' => 'Mme', 'ms' => 'Mme', 'sr' => 'M', 'sra' => 'Mme'][mb_strtolower($x)] ?? null;
                $c ? $d['civilite'] = $c : $err('civilite', 'invalide', $x);
            }
            if (($x = $v('sexe')) !== '') {
                $s = ['m' => 'M', 'h' => 'M', 'f' => 'F'][mb_strtolower(mb_substr($x, 0, 1))] ?? null;
                $s ? $d['sexe'] = $s : $err('sexe', 'invalide', $x);
            }
            if (($x = $v('nationalite')) !== '') {
                preg_match('/^[A-Za-z]{2}$/', $x) ? $d['nationalite'] = strtoupper($x) : $err('nationalite', 'invalide', $x);
            }
            if (($x = $v('situation_familiale')) !== '') {
                $s = self::SITUATIONS[preg_replace('/[^a-z]/', '', $this->normaliser($x))] ?? null;
                $s ? $d['situation_familiale'] = $s : $err('situation_familiale', 'invalide', $x);
            }
            if (($x = $v('nb_enfants')) !== '') {
                ctype_digit($x) && (int) $x <= 30 ? $d['nb_enfants'] = (int) $x : $err('nb_enfants', 'invalide', $x);
            }
            if (($x = $v('email')) !== '') {
                if (! filter_var($x, FILTER_VALIDATE_EMAIL)) {
                    $err('email', 'invalide', $x);
                } else {
                    $k = mb_strtolower($x);
                    $autre = $emails[$k] ?? null;
                    if (isset($vusEmails[$k]) || ($autre && $autre !== $existant?->id)) {
                        $err('email', 'doublon', $x);
                    }
                    $vusEmails[$k] = true;
                    $d['email'] = $x;
                }
            }
            foreach (['date_naissance', 'date_embauche'] as $k) {
                if (($x = $v($k)) !== '') {
                    $dt = Xlsx::date($x);
                    if ($dt === 'invalide' || ($k === 'date_naissance' && $dt >= now()->toDateString())) {
                        $err($k, 'date', $x);
                    } else {
                        $d[$k] = $dt;
                    }
                }
            }
            foreach (['unite_code' => [$unites, 'unite_org_id'], 'etablissement' => [$etabs, 'etablissement_id'], 'emploi_code' => [$emplois, 'emploi_id'], 'banque_code' => [$banques, 'banque_id']] as $k => [$ref, $champ]) {
                if (($x = $v($k)) !== '') {
                    isset($ref[mb_strtolower($x)]) ? $d[$champ] = $ref[mb_strtolower($x)] : $err($k, 'inconnu', $x);
                }
            }
            $manager = $v('manager_matricule');
            if ($manager !== '') {
                $km = mb_strtolower($manager);
                if ($km === mb_strtolower($matricule)) {
                    $err('manager_matricule', 'invalide', $manager);
                } elseif (! isset($existants[$km]) && ! isset($matriculesFichier[$km])) {
                    $err('manager_matricule', 'inconnu', $manager);
                }
            }
            $sortie[] = ['ligne' => $no, 'existant' => $existant?->id, 'donnees' => $d, 'manager' => $manager];
        }
        return ['lignes' => $sortie, 'erreurs' => $erreurs];
    }

    private function appliquer(array $lignes): array
    {
        $suivis = ['unite_org_id', 'emploi_id', 'manager_id', 'etablissement_id'];
        return DB::transaction(function () use ($lignes, $suivis) {
            $crees = $modifies = 0;
            $ids = [];
            foreach ($lignes as $l) {
                $d = $l['donnees'];
                if ($l['existant']) {
                    $e = Employe::findOrFail($l['existant']);
                    $avant = $e->only($suivis);
                    $e->update($d);
                    $this->parcoursSiChangement($e, $avant, $suivis);
                    $modifies++;
                } else {
                    $d['matricule'] = $d['matricule'] ?? $this->prochainMatricule();
                    $d['nb_enfants'] = $d['nb_enfants'] ?? 0;
                    $e = Employe::create($d);
                    Parcours::create(['employe_id' => $e->id, 'date_effet' => $d['date_embauche'], 'evenement' => 'embauche', 'details' => $e->only($suivis)]);
                    $crees++;
                }
                $ids[mb_strtolower($e->matricule)] = $e->id;
                $l['id'] = $e->id;
            }
            // Deuxième passage : managers, qui peuvent être dans le même fichier.
            $tous = Employe::pluck('id', 'matricule')->mapWithKeys(fn ($id, $m) => [mb_strtolower($m) => $id]);
            foreach ($lignes as $l) {
                if ($l['manager'] === '') {
                    continue;
                }
                $matricule = mb_strtolower($l['donnees']['matricule'] ?? '');
                $id = $l['existant'] ?: ($ids[$matricule] ?? null);
                $e = $id ? Employe::find($id) : null;
                if (! $e) {
                    continue;
                }
                $managerId = $tous[mb_strtolower($l['manager'])] ?? null;
                if ($managerId && $managerId !== $e->manager_id && ! $this->creeUneBoucle($e->id, $managerId)) {
                    $e->update(['manager_id' => $managerId]);
                }
            }
            return [$crees, $modifies];
        });
    }

    private function parcoursSiChangement(Employe $e, array $avant, array $suivis): void
    {
        $apres = $e->only($suivis);
        if ($avant !== $apres) {
            Parcours::create([
                'employe_id' => $e->id, 'date_effet' => now()->toDateString(),
                'evenement' => $avant['emploi_id'] !== $apres['emploi_id'] ? 'promotion' : 'mutation',
                'details' => ['avant' => $avant, 'apres' => $apres],
            ]);
        }
    }

    private function creeUneBoucle(string $employeId, string $managerId): bool
    {
        $vus = [];
        for ($id = $managerId; $id && ! isset($vus[$id]); $id = Employe::whereKey($id)->value('manager_id')) {
            if ($id === $employeId) {
                return true;
            }
            $vus[$id] = true;
        }
        return false;
    }

    private function prochainMatricule(): string
    {
        $n = Employe::withTrashed()->count() + 1;
        do {
            $m = 'EMP-'.str_pad((string) $n++, 4, '0', STR_PAD_LEFT);
        } while (Employe::withTrashed()->where('matricule', $m)->exists());
        return $m;
    }

    private function normaliser(?string $s): string
    {
        $s = Str::ascii(mb_strtolower(trim((string) $s)));
        return preg_replace('/[^a-z0-9]+/', '', $s);
    }

    private function langue(Request $r): string
    {
        $l = $r->input('langue') ?: $r->user()?->langue ?: 'fr';
        return isset(self::LANGUES[$l]) ? $l : 'fr';
    }

    private function libelle($v, string $lang): string
    {
        if (is_array($v)) {
            return $v[$lang] ?? $v['fr'] ?? reset($v) ?: '';
        }
        $j = is_string($v) ? json_decode($v, true) : null;
        return is_array($j) ? ($j[$lang] ?? $j['fr'] ?? '') : (string) $v;
    }
}
