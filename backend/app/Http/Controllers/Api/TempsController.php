<?php

namespace App\Http\Controllers\Api;

use App\Acces\Droits;
use App\Acces\Modules;
use App\Acces\Perimetre;
use App\Http\Controllers\Controller;
use App\Models\Affectation;
use App\Models\Conge;
use App\Models\Demande;
use App\Models\Employe;
use App\Models\FeuilleTemps;
use App\Models\Pointage;
use App\Models\UniteOrg;
use App\Services\Soldes;
use App\Services\Workflow;
use App\Support\Calendrier;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Feuilles de temps hebdomadaires, planning des équipes et pointages. */
class TempsController extends Controller
{
    // ------------------------------------------------------------ feuilles

    /** Feuille d'une semaine : enregistrée ou proposée (lignes de congés et jours fériés pré-remplies). */
    public function feuille(Request $r)
    {
        $e = $this->employeVisible($r, $r->input('employe_id') ?: $r->user()->employe_id);
        $lundi = Calendrier::lundi($r->input('semaine'));
        $f = FeuilleTemps::where('employe_id', $e->id)->whereDate('semaine', $lundi->toDateString())->first();
        $auto = $this->lignesAuto($e, $lundi);
        $lignes = $f?->lignes ?? ($auto ?: [['activite' => '', 'sous' => '', 'heures' => array_fill(0, 7, 0)]]);
        if (! $f) {
            // Reprend les activités de la semaine précédente pour gagner du temps.
            $prec = FeuilleTemps::where('employe_id', $e->id)->whereDate('semaine', $lundi->subWeek()->toDateString())->first();
            foreach ($prec?->lignes ?? [] as $l) {
                if (! ($l['auto'] ?? false)) {
                    $lignes[] = ['activite' => $l['activite'], 'sous' => $l['sous'] ?? '', 'heures' => array_fill(0, 7, 0)];
                }
            }
            $lignes = array_values(array_filter($lignes, fn ($l) => ($l['auto'] ?? false) || $l['activite'] !== '' || count($lignes) === 1));
        }
        $regles = Calendrier::regles();
        return [
            'id' => $f?->id, 'employe' => $e->only(['id', 'matricule', 'nom', 'prenoms']),
            'semaine' => $lundi->toDateString(), 'statut' => $f?->statut ?? 'nouvelle',
            'jours' => collect(range(0, 6))->map(fn ($i) => $lundi->addDays($i)->toDateString()),
            'feries' => array_intersect_key(Calendrier::feries($lundi->year) + Calendrier::feries($lundi->addDays(6)->year),
                array_flip(collect(range(0, 6))->map(fn ($i) => $lundi->addDays($i)->toDateString())->all())),
            'lignes' => $lignes, 'total' => $f?->total ?? 0, 'heures_sup' => $f?->heures_sup ?? 0,
            'heures_semaine' => $regles['heures_semaine'], 'heures_jour' => $regles['heures_jour'],
            'demande' => $f?->demande_id ? Demande::find($f->demande_id)?->only(['id', 'statut', 'etape', 'type']) : null,
            'modifiable' => ! $f || in_array($f->statut, ['brouillon', 'refusee'], true),
        ];
    }

    public function enregistrer(Request $r)
    {
        $d = $r->validate([
            'employe_id' => 'nullable|uuid', 'semaine' => 'required|date',
            'lignes' => 'required|array|max:30',
            'lignes.*.activite' => 'required|string|max:120',
            'lignes.*.sous' => 'nullable|string|max:120',
            'lignes.*.auto' => 'nullable|boolean',
            'lignes.*.heures' => 'required|array|size:7',
            'lignes.*.heures.*' => 'nullable|numeric|min:0|max:24',
        ]);
        $e = $this->employeVisible($r, $d['employe_id'] ?? $r->user()->employe_id);
        $this->peutSaisir($r, $e);
        $lundi = Calendrier::lundi($d['semaine'])->toDateString();
        $f = FeuilleTemps::where('employe_id', $e->id)->whereDate('semaine', $lundi)->first();
        abort_if($f && ! in_array($f->statut, ['brouillon', 'refusee'], true), 422, 'feuille_verrouillee');
        $lignes = array_map(fn ($l) => [
            'activite' => trim($l['activite']), 'sous' => trim($l['sous'] ?? ''), 'auto' => (bool) ($l['auto'] ?? false),
            'heures' => array_map(fn ($h) => round((float) $h, 2), $l['heures']),
        ], $d['lignes']);
        foreach (range(0, 6) as $j) {
            abort_if(array_sum(array_map(fn ($l) => $l['heures'][$j], $lignes)) > 24, 422, 'jour_plus_de_24h');
        }
        $total = round(array_sum(array_map(fn ($l) => array_sum($l['heures']), $lignes)), 2);
        $sup = max(0, round($total - Calendrier::regles()['heures_semaine'], 2));
        $vals = ['lignes' => $lignes, 'total' => $total, 'heures_sup' => $sup, 'statut' => 'brouillon'];
        $f = $f ? tap($f)->update($vals) : FeuilleTemps::create($vals + ['employe_id' => $e->id, 'semaine' => $lundi]);
        return $f->fresh();
    }

    public function soumettre(Request $r, string $id)
    {
        $f = FeuilleTemps::findOrFail($id);
        $e = $this->employeVisible($r, $f->employe_id);
        $this->peutSaisir($r, $e);
        abort_unless(in_array($f->statut, ['brouillon', 'refusee'], true), 422, 'feuille_verrouillee');
        abort_if($f->total <= 0, 422, 'feuille_vide');
        $type = $f->heures_sup > 0 ? 'heures_sup' : 'feuille_temps';
        $f->update(['statut' => 'soumise']);
        $resume = implode('|', [$f->semaine->toDateString(), $this->nb($f->total), $this->nb($f->heures_sup)]);
        $dem = Workflow::creer($type, $e, $f->id, $resume);
        $f->update(['demande_id' => $dem->id]);
        return $f->fresh();
    }

    /** Liste des feuilles visibles pour une semaine (vue manager / RH). */
    public function feuilles(Request $r)
    {
        $ids = Perimetre::employeIds($r->user(), Modules::TEMPS);
        return FeuilleTemps::query()->with('employe:id,matricule,nom,prenoms')
            ->when($ids !== null, fn ($q) => $q->whereIn('employe_id', $ids))
            ->when($r->filled('employe_id'), fn ($q) => $q->where('employe_id', $r->input('employe_id')))
            ->when($r->filled('semaine'), fn ($q) => $q->whereDate('semaine', Calendrier::lundi($r->input('semaine'))->toDateString()))
            ->when($r->filled('statut'), fn ($q) => $q->where('statut', $r->input('statut')))
            ->orderByDesc('semaine')->limit(200)->get()->map(fn ($f) => $f->only(['id', 'semaine', 'statut', 'total', 'heures_sup', 'employe', 'demande_id']));
    }

    // ------------------------------------------------------------ planning

    /** Planning hebdomadaire : affectations, absences, pointages et compteurs. */
    public function planning(Request $r)
    {
        $lundi = Calendrier::lundi($r->input('semaine'));
        $dimanche = $lundi->addDays(6);
        $jours = collect(range(0, 6))->map(fn ($i) => $lundi->addDays($i)->toDateString())->all();
        $ids = Perimetre::employeIds($r->user(), Modules::TEMPS);
        $q = Employe::query()->where('statut', '!=', 'sorti')
            ->when($ids !== null, fn ($q) => $q->whereIn('id', $ids))
            ->when($r->filled('unite_org_id'), fn ($q) => $q->where('unite_org_id', $r->input('unite_org_id')))
            ->when($r->filled('q'), fn ($q) => $q->where(fn ($w) => $w->where('nom', 'like', '%'.$r->input('q').'%')->orWhere('prenoms', 'like', '%'.$r->input('q').'%')->orWhere('matricule', 'like', '%'.$r->input('q').'%')))
            ->orderBy('nom')->limit(200);
        $emps = $q->get(['id', 'matricule', 'nom', 'prenoms', 'unite_org_id', 'date_embauche', 'date_sortie']);
        $eIds = $emps->pluck('id');
        $aff = Affectation::whereIn('employe_id', $eIds)->whereBetween('jour', [$jours[0], $jours[6]])->get()->groupBy('employe_id');
        $pts = Pointage::whereIn('employe_id', $eIds)->whereBetween('jour', [$jours[0], $jours[6]])->get()->groupBy('employe_id');
        $cgs = Conge::whereIn('employe_id', $eIds)->whereIn('statut', ['valide', 'en_attente'])
            ->where('date_debut', '<=', $jours[6])->where('date_fin', '>=', $jours[0])->get()->groupBy('employe_id');
        $feries = Calendrier::feries($lundi->year) + Calendrier::feries($dimanche->year);
        $horaires = config('temps.horaires');
        $aujourdhui = now()->toDateString();
        $stats = ['presents' => 0, 'absents' => 0, 'retards' => 0, 'heures_planifiees' => 0.0, 'heures_pointees' => 0.0];

        $lignes = $emps->map(function ($e) use ($jours, $aff, $pts, $cgs, $feries, $horaires, $aujourdhui, &$stats) {
            $a = ($aff[$e->id] ?? collect())->keyBy(fn ($x) => $x->jour->toDateString());
            $p = ($pts[$e->id] ?? collect())->keyBy(fn ($x) => $x->jour->toDateString());
            $cases = [];
            foreach ($jours as $j) {
                $conge = ($cgs[$e->id] ?? collect())->first(fn ($c) => $c->date_debut->toDateString() <= $j && $c->date_fin->toDateString() >= $j);
                $af = $a[$j] ?? null;
                $pt = $p[$j] ?? null;
                $debut = $af?->debut ? substr($af->debut, 0, 5) : ($af ? $horaires[$af->horaire][0] ?? null : null);
                $fin = $af?->fin ? substr($af->fin, 0, 5) : ($af ? $horaires[$af->horaire][1] ?? null : null);
                $retard = $pt && $pt->arrivee && $debut && substr($pt->arrivee, 0, 5) > CarbonImmutable::parse($debut)->addMinutes(10)->format('H:i');
                $case = [
                    'jour' => $j, 'horaire' => $conge ? null : $af?->horaire, 'debut' => $debut, 'fin' => $fin,
                    'conge' => $conge ? ['type' => $conge->type, 'statut' => $conge->statut] : null,
                    'ferie' => $feries[$j] ?? null,
                    'pointage' => $pt ? ['arrivee' => $pt->arrivee ? substr($pt->arrivee, 0, 5) : null, 'depart' => $pt->depart ? substr($pt->depart, 0, 5) : null] : null,
                    'retard' => (bool) $retard,
                ];
                if (! $conge && $af && $debut && $fin) {
                    $stats['heures_planifiees'] += $this->duree($debut, $fin);
                }
                if ($pt && $pt->arrivee && $pt->depart) {
                    $stats['heures_pointees'] += $this->duree(substr($pt->arrivee, 0, 5), substr($pt->depart, 0, 5));
                }
                if ($j === $aujourdhui) {
                    if ($conge && $conge->statut === 'valide') {
                        $stats['absents']++;
                    } elseif ($pt?->arrivee) {
                        $stats['presents']++;
                    }
                    $stats['retards'] += $retard ? 1 : 0;
                }
                $cases[] = $case;
            }
            return ['employe' => $e->only(['id', 'matricule', 'nom', 'prenoms', 'unite_org_id']), 'jours' => $cases];
        })->values();

        // Compteurs du mois de la semaine affichée : congés, heures sup. validées, retards.
        $m1 = $lundi->startOfMonth()->toDateString();
        $m2 = $lundi->endOfMonth()->toDateString();
        $supMois = FeuilleTemps::whereIn('employe_id', $eIds)->where('statut', 'validee')->whereBetween('semaine', [$m1, $m2])
            ->selectRaw('employe_id, sum(heures_sup) h')->groupBy('employe_id')->pluck('h', 'employe_id');
        $affM = Affectation::whereIn('employe_id', $eIds)->whereBetween('jour', [$m1, $m2])->get()->keyBy(fn ($x) => $x->employe_id.'|'.$x->jour->toDateString());
        $retardsMois = [];
        foreach (Pointage::whereIn('employe_id', $eIds)->whereBetween('jour', [$m1, $m2])->whereNotNull('arrivee')->get() as $pt) {
            $af = $affM[$pt->employe_id.'|'.$pt->jour->toDateString()] ?? null;
            $debut = $af ? ($af->debut ? substr($af->debut, 0, 5) : ($horaires[$af->horaire][0] ?? null)) : null;
            if ($debut && substr($pt->arrivee, 0, 5) > CarbonImmutable::parse($debut)->addMinutes(10)->format('H:i')) {
                $retardsMois[$pt->employe_id] = ($retardsMois[$pt->employe_id] ?? 0) + 1;
            }
        }
        $lignes = $lignes->map(function ($l) use ($emps, $supMois, $retardsMois, $lundi) {
            $s = Soldes::pour($emps->firstWhere('id', $l['employe']['id']), $lundi->year, $lundi->addDays(6)->toDateString());
            $l['compteurs'] = ['acquis' => $s['acquis'], 'pris' => $s['pris'], 'solde' => $s['solde'],
                'heures_sup_mois' => (float) ($supMois[$l['employe']['id']] ?? 0), 'retards_mois' => $retardsMois[$l['employe']['id']] ?? 0];
            return $l;
        });

        // Alerte : trop d'absents le même jour dans une même unité.
        $seuil = (int) config('temps.seuil_absences_equipe', 3);
        $alertes = [];
        foreach ($jours as $i => $j) {
            $parUnite = $lignes->filter(fn ($l) => $l['jours'][$i]['conge'])->groupBy(fn ($l) => $l['employe']['unite_org_id'] ?? '-');
            foreach ($parUnite as $u => $ls) {
                if ($ls->count() >= $seuil) {
                    $alertes[] = ['jour' => $j, 'unite' => UniteOrg::find($u)?->libelle, 'nb' => $ls->count()];
                }
            }
        }
        $stats['heures_planifiees'] = round($stats['heures_planifiees'], 1);
        $stats['heures_pointees'] = round($stats['heures_pointees'], 1);
        $stats['effectif'] = $emps->count();
        $stats['heures_sup'] = (float) FeuilleTemps::whereIn('employe_id', $eIds)->whereDate('semaine', $jours[0])->sum('heures_sup');

        return [
            'semaine' => $jours[0], 'jours' => $jours, 'feries' => array_intersect_key($feries, array_flip($jours)),
            'horaires' => collect($horaires)->map(fn ($h, $k) => ['code' => $k, 'debut' => $h[0], 'fin' => $h[1]])->values(),
            'lignes' => $lignes, 'stats' => $stats, 'alertes' => $alertes,
            'modifiable' => Droits::peut($r->user(), Modules::TEMPS, 'validation'),
        ];
    }

    public function affecter(Request $r)
    {
        $d = $r->validate([
            'employe_id' => 'required|uuid',
            'jours' => 'required|array|min:1|max:31', 'jours.*' => 'date',
            'horaire' => ['nullable', Rule::in(array_keys(config('temps.horaires')))],
            'debut' => 'nullable|date_format:H:i', 'fin' => 'nullable|date_format:H:i',
        ]);
        $this->employeVisible($r, $d['employe_id']);
        foreach ($d['jours'] as $j) {
            $a = Affectation::where('employe_id', $d['employe_id'])->whereDate('jour', $j)->first();
            if (empty($d['horaire'])) {
                $a?->delete();
                continue;
            }
            $vals = ['horaire' => $d['horaire'], 'debut' => $d['debut'] ?? null, 'fin' => $d['fin'] ?? null];
            $a ? $a->update($vals) : Affectation::create($vals + ['employe_id' => $d['employe_id'], 'jour' => $j]);
        }
        return ['ok' => true];
    }

    /** Pointage : l'employé pour lui-même (aujourd'hui) ou un gestionnaire pour son périmètre. */
    public function pointer(Request $r)
    {
        $d = $r->validate([
            'employe_id' => 'nullable|uuid', 'jour' => 'nullable|date',
            'arrivee' => 'nullable|date_format:H:i', 'depart' => 'nullable|date_format:H:i|after:arrivee',
            'maintenant' => 'nullable|in:arrivee,depart',
        ]);
        $u = $r->user();
        $e = $this->employeVisible($r, $d['employe_id'] ?? $u->employe_id);
        $gestion = Droits::peut($u, Modules::TEMPS, 'validation');
        abort_unless($gestion || $u->employe_id === $e->id, 403, 'droit_insuffisant');
        $jour = $d['jour'] ?? now()->toDateString();
        abort_if(! $gestion && $jour !== now()->toDateString(), 422, 'pointage_jour_courant');
        $p = Pointage::where('employe_id', $e->id)->whereDate('jour', $jour)->first() ?? new Pointage(['employe_id' => $e->id, 'jour' => $jour]);
        if (! empty($d['maintenant'])) {
            $p->{$d['maintenant']} = now()->format('H:i');
        } else {
            abort_unless($gestion, 403, 'droit_insuffisant');
            $p->arrivee = $d['arrivee'] ?? $p->arrivee;
            $p->depart = $d['depart'] ?? $p->depart;
        }
        $p->source = $gestion && $u->employe_id !== $e->id ? 'manuel' : 'self';
        $p->saisi_par = $u->id;
        $p->save();
        return $p->fresh();
    }

    // ---------------------------------------------------------------------

    /** Lignes automatiques : congés (validés ou en attente) et jours fériés de la semaine. */
    private function lignesAuto(Employe $e, CarbonImmutable $lundi): array
    {
        $hj = Calendrier::regles()['heures_jour'];
        $jours = collect(range(0, 6))->map(fn ($i) => $lundi->addDays($i)->toDateString())->all();
        $feries = Calendrier::feries($lundi->year) + Calendrier::feries($lundi->addDays(6)->year);
        $lignes = [];
        $conges = Conge::where('employe_id', $e->id)->whereIn('statut', ['valide', 'en_attente'])
            ->where('date_debut', '<=', $jours[6])->where('date_fin', '>=', $jours[0])->get();
        foreach ($conges as $c) {
            $h = array_map(fn ($j, $i) => $i < 5 && ! isset($feries[$j]) && $c->date_debut->toDateString() <= $j && $c->date_fin->toDateString() >= $j ? $hj : 0, $jours, array_keys($jours));
            if (array_sum($h) > 0) {
                $lignes[] = ['activite' => 'conge:'.$c->type, 'sous' => '', 'auto' => true, 'heures' => $h];
            }
        }
        $hf = array_map(fn ($j, $i) => $i < 5 && isset($feries[$j]) ? $hj : 0, $jours, array_keys($jours));
        if (array_sum($hf) > 0) {
            $lignes[] = ['activite' => 'ferie', 'sous' => '', 'auto' => true, 'heures' => $hf];
        }
        return $lignes;
    }

    private function peutSaisir(Request $r, Employe $e): void
    {
        $u = $r->user();
        abort_unless($u->employe_id === $e->id || Droits::peut($u, Modules::TEMPS, 'ecriture'), 403, 'droit_insuffisant');
    }

    private function duree(string $debut, string $fin): float
    {
        $m = (strtotime($fin) - strtotime($debut)) / 60;
        return round(($m < 0 ? $m + 1440 : $m) / 60, 2);
    }

    private function nb(float $v): string
    {
        return rtrim(rtrim(number_format($v, 2, '.', ''), '0'), '.');
    }

    private function employeVisible(Request $r, ?string $employeId): Employe
    {
        abort_unless($employeId, 422, 'aucun_employe_lie');
        $ids = Perimetre::employeIds($r->user(), Modules::TEMPS);
        abort_if($ids !== null && ! in_array($employeId, $ids, true), 404);
        return Employe::findOrFail($employeId);
    }
}
