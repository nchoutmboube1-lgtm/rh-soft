<?php

namespace App\Http\Controllers\Api;

use App\Acces\Droits;
use App\Acces\Modules;
use App\Acces\Perimetre;
use App\Http\Controllers\Controller;
use App\Models\Bulletin;
use App\Models\Candidat;
use App\Models\Conge;
use App\Models\Contrat;
use App\Models\Employe;
use App\Models\Evaluation;
use App\Models\FeuilleTemps;
use App\Models\Formation;
use App\Models\FormationInscription;
use App\Models\JournalAudit;
use App\Models\OffreEmploi;
use App\Models\PeriodePaie;
use App\Models\Referentiel;
use App\Models\Rubrique;
use App\Models\UniteOrg;
use App\Support\Xlsx;
use Carbon\Carbon;
use Illuminate\Http\Request;

/** Livraison 9 : rapports (effectifs, absences, paie, talents) et exports Excel (livre de paie, CNPS, virements). */
class RapportController extends Controller
{
    private function ids(Request $r): ?array
    {
        return Perimetre::employeIds($r->user(), Modules::RAPPORTS);
    }

    private function directionDe(): \Closure
    {
        $unites = UniteOrg::active()->get()->keyBy('id');
        return function (?string $id) use ($unites) {
            $courant = $id; $garde = 0;
            while ($courant && isset($unites[$courant]) && $garde++ < 20) {
                $u = $unites[$courant];
                $parent = $u->parent_id && isset($unites[$u->parent_id]) ? $unites[$u->parent_id] : null;
                if (! $parent || ! $parent->parent_id) return $u;
                $courant = $parent->id;
            }
            return null;
        };
    }

    public function effectifs(Request $r)
    {
        $ids = $this->ids($r);
        $q = Employe::query(); if ($ids !== null) $q->whereIn('id', $ids);
        $tous = $q->get(['id', 'sexe', 'date_naissance', 'date_embauche', 'date_sortie', 'statut', 'unite_org_id']);
        $actifs = $tous->where('statut', '!=', 'sorti');
        $direction = $this->directionDe();
        $parDirection = [];
        foreach ($actifs as $e) {
            $d = $direction($e->unite_org_id);
            $k = $d?->id ?? 'sans';
            $parDirection[$k] ??= ['libelle' => $d?->libelle ?? ['fr' => 'Non affecté', 'en' => 'Unassigned', 'es' => 'Sin asignar'], 'h' => 0, 'f' => 0, 'total' => 0];
            $parDirection[$k][$e->sexe === 'F' ? 'f' : 'h']++;
            $parDirection[$k]['total']++;
        }
        usort($parDirection, fn ($a, $b) => $b['total'] <=> $a['total']);
        $tranche = function ($annees, array $bornes) {
            foreach ($bornes as $i => $b) if ($annees < $b) return $i;
            return count($bornes);
        };
        $ages = array_fill(0, 5, ['h' => 0, 'f' => 0]);          // <25, 25-34, 35-44, 45-54, 55+
        $anc = array_fill(0, 5, 0);                               // <1, 1-2, 3-5, 6-10, >10
        foreach ($actifs as $e) {
            if ($e->date_naissance) $ages[$tranche($e->date_naissance->age, [25, 35, 45, 55])][$e->sexe === 'F' ? 'f' : 'h']++;
            $anc[$tranche((int) $e->date_embauche->diffInYears(now()), [1, 3, 6, 11])]++;
        }
        $contrats = Contrat::where('statut', 'actif')->whereIn('employe_id', $actifs->pluck('id'))->get(['type'])->groupBy('type')->map->count();
        $mois = [];
        for ($i = 11; $i >= 0; $i--) {
            $m = now()->startOfMonth()->subMonths($i);
            $cle = $m->format('Y-m');
            $mois[] = [
                'mois' => $cle,
                'entrees' => $tous->filter(fn ($e) => $e->date_embauche->format('Y-m') === $cle)->count(),
                'sorties' => $tous->filter(fn ($e) => $e->date_sortie && $e->date_sortie->format('Y-m') === $cle)->count(),
            ];
        }
        $sorties12 = array_sum(array_column($mois, 'sorties'));
        return [
            'effectif' => $actifs->count(),
            'femmes' => $actifs->where('sexe', 'F')->count(),
            'age_moyen' => ($a = $actifs->filter(fn ($e) => $e->date_naissance)->avg(fn ($e) => $e->date_naissance->age)) ? round($a, 1) : null,
            'anciennete_moyenne' => $actifs->count() ? round($actifs->avg(fn ($e) => $e->date_embauche->floatDiffInYears(now())), 1) : null,
            'turnover' => $actifs->count() ? round($sorties12 / $actifs->count() * 100, 1) : 0,
            'par_direction' => array_values($parDirection),
            'pyramide' => $ages,
            'anciennete' => $anc,
            'contrats' => $contrats,
            'mouvements' => $mois,
        ];
    }

    public function absences(Request $r)
    {
        $ids = $this->ids($r);
        $annee = (int) $r->input('annee', now()->year);
        $q = Conge::where('statut', 'valide')->whereYear('date_debut', $annee); if ($ids !== null) $q->whereIn('employe_id', $ids);
        $conges = $q->get(['type', 'date_debut', 'nb_jours', 'employe_id']);
        $f = FeuilleTemps::where('statut', 'validee')->whereYear('semaine', $annee); if ($ids !== null) $f->whereIn('employe_id', $ids);
        $feuilles = $f->get(['semaine', 'heures_sup']);
        $parMois = [];
        for ($m = 1; $m <= 12; $m++) {
            $cle = sprintf('%d-%02d', $annee, $m);
            $parMois[] = [
                'mois' => $cle,
                'jours' => (float) $conges->filter(fn ($c) => $c->date_debut->format('Y-m') === $cle)->sum('nb_jours'),
                'heures_sup' => (float) $feuilles->filter(fn ($x) => Carbon::parse($x->semaine)->format('Y-m') === $cle)->sum('heures_sup'),
            ];
        }
        $effectif = Employe::where('statut', '!=', 'sorti')->when($ids !== null, fn ($q) => $q->whereIn('id', $ids))->count();
        $maladie = (float) $conges->where('type', 'maladie')->sum('nb_jours');
        return [
            'annee' => $annee,
            'par_type' => $conges->groupBy('type')->map(fn ($g) => (float) $g->sum('nb_jours')),
            'par_mois' => $parMois,
            'total_jours' => (float) $conges->sum('nb_jours'),
            'heures_sup' => (float) $feuilles->sum('heures_sup'),
            // Taux d'absentéisme (absences non planifiées : maladie) sur 26 jours ouvrables par mois écoulé
            'absenteisme' => $effectif ? round($maladie / ($effectif * 26 * max(1, $annee < now()->year ? 12 : now()->month)) * 100, 2) : 0,
        ];
    }

    public function paie(Request $r)
    {
        abort_unless(Droits::peut($r->user(), Modules::PAIE, 'lecture'), 403, 'droit_insuffisant');
        $ids = Perimetre::employeIds($r->user(), Modules::PAIE);
        $annee = (int) $r->input('annee', now()->year);
        $q = Bulletin::where('periode', 'like', $annee.'-%'); if ($ids !== null) $q->whereIn('employe_id', $ids);
        $bulletins = $q->get();
        $statuts = PeriodePaie::where('periode', 'like', $annee.'-%')->pluck('statut', 'periode');
        $mois = [];
        $cotis = [];
        foreach ($bulletins as $b) {
            $t = $b->donnees['totaux'];
            $mois[$b->periode] ??= ['mois' => $b->periode, 'statut' => $statuts[$b->periode] ?? null, 'effectif' => 0, 'brut' => 0, 'net' => 0, 'retenues' => 0, 'patronales' => 0, 'cout' => 0];
            $mois[$b->periode]['effectif']++;
            foreach (['brut', 'net', 'retenues', 'patronales', 'cout'] as $k) $mois[$b->periode][$k] += $t[$k];
            foreach ($b->donnees['lignes'] as $l) {
                if ($l['type'] === 'gain') continue;
                $cotis[$l['code']] ??= ['code' => $l['code'], 'libelle' => $l['libelle'], 'type' => $l['type'], 'montant' => 0];
                $cotis[$l['code']]['montant'] += $l['montant'];
            }
        }
        ksort($mois); ksort($cotis);
        $m = array_values($mois);
        return [
            'annee' => $annee,
            'mois' => $m,
            'cotisations' => array_values($cotis),
            'totaux' => ['brut' => array_sum(array_column($m, 'brut')), 'net' => array_sum(array_column($m, 'net')), 'patronales' => array_sum(array_column($m, 'patronales')), 'cout' => array_sum(array_column($m, 'cout'))],
        ];
    }

    public function talents(Request $r)
    {
        $annee = (int) $r->input('annee', now()->year);
        $ids = $this->ids($r);
        $ins = FormationInscription::whereIn('formation_id', Formation::whereYear('date_debut', $annee)->where('statut', '!=', 'annulee')->pluck('id'))
            ->whereIn('statut', ['inscrit', 'present'])->when($ids !== null, fn ($q) => $q->whereIn('employe_id', $ids))->get();
        $form = Formation::whereIn('id', $ins->pluck('formation_id'))->get()->keyBy('id');
        $evals = Evaluation::whereIn('campagne_id', \App\Models\CampagneEvaluation::where('annee', $annee)->pluck('id'))->when($ids !== null, fn ($q) => $q->whereIn('employe_id', $ids))->get();
        return [
            'annee' => $annee,
            'recrutement' => [
                'offres_ouvertes' => OffreEmploi::where('statut', 'ouverte')->count(),
                'candidats' => Candidat::whereYear('created_at', $annee)->count(),
                'embauches' => Candidat::where('etape', 'embauche')->whereYear('updated_at', $annee)->count(),
                'par_etape' => Candidat::whereYear('created_at', $annee)->get(['etape'])->groupBy('etape')->map->count(),
                'par_source' => Candidat::whereYear('created_at', $annee)->get(['source'])->groupBy('source')->map->count(),
            ],
            'formation' => [
                'employes_formes' => $ins->pluck('employe_id')->unique()->count(),
                'heures' => $ins->sum(fn ($i) => $form[$i->formation_id]->duree_heures ?? 0),
                'budget' => Formation::whereYear('date_debut', $annee)->where('statut', '!=', 'annulee')->sum('cout'),
                'par_domaine' => $ins->groupBy(fn ($i) => $form[$i->formation_id]->domaine ?? 'autre')->map->count(),
            ],
            'evaluation' => [
                'total' => $evals->count(),
                'signees' => $evals->where('statut', 'signee')->count(),
                'par_statut' => $evals->groupBy('statut')->map->count(),
                'note_moyenne' => ($n = $evals->whereNotNull('note_globale')->avg('note_globale')) ? round($n, 2) : null,
            ],
        ];
    }

    /** Exports Excel : liste du personnel, livre de paie, état CNPS, fichier de virements. */
    public function export(Request $r, string $type)
    {
        $lang = in_array($r->input('langue'), ['fr', 'en', 'es'], true) ? $r->input('langue') : 'fr';
        $T = fn ($fr, $en, $es) => ['fr' => $fr, 'en' => $en, 'es' => $es][$lang];
        $lib = fn ($v) => is_array($v) ? ($v[$lang] ?? $v['fr'] ?? '') : (string) $v;
        $periode = $r->input('periode');
        if ($type !== 'personnel') {
            abort_unless(Droits::peut($r->user(), Modules::PAIE, 'lecture'), 403, 'droit_insuffisant');
            abort_unless(is_string($periode) && preg_match('/^\d{4}-\d{2}$/', $periode), 422, 'periode_invalide');
        }
        $idsPaie = $type !== 'personnel' ? Perimetre::employeIds($r->user(), Modules::PAIE) : null;
        $bulletins = fn () => Bulletin::where('periode', $periode)->when($idsPaie !== null, fn ($q) => $q->whereIn('employe_id', $idsPaie))->get()
            ->sortBy(fn ($b) => $b->donnees['employe']['matricule'])->values();

        switch ($type) {
            case 'personnel':
                $ids = $this->ids($r);
                $direction = $this->directionDe();
                $lignes = [[$T('Matricule', 'Employee ID', 'Matrícula'), $T('Nom', 'Last name', 'Apellidos'), $T('Prénoms', 'First names', 'Nombre'), $T('Sexe', 'Sex', 'Sexo'), $T('Date de naissance', 'Date of birth', 'Fecha de nacimiento'), $T('Embauche', 'Hire date', 'Contratación'), $T('Direction', 'Division', 'Dirección'), $T('Statut', 'Status', 'Estado')]];
                foreach (Employe::when($ids !== null, fn ($q) => $q->whereIn('id', $ids))->orderBy('nom')->get() as $e) {
                    $lignes[] = [$e->matricule, $e->nom, $e->prenoms, $e->sexe, $e->date_naissance?->toDateString(), $e->date_embauche?->toDateString(), $lib($direction($e->unite_org_id)?->libelle), $e->statut];
                }
                $nom = $T('personnel', 'staff', 'personal');
                break;
            case 'livre-paie':
                $rubs = Rubrique::get()->sortBy(fn ($x) => sprintf('%d-%05d', ['gain' => 0, 'retenue' => 1, 'patronale' => 2][$x->type] ?? 3, $x->ordre))->values();
                $bs = $bulletins();
                $utilises = $bs->flatMap(fn ($b) => collect($b->donnees['lignes'])->pluck('code'))->unique()->all();
                $rubs = $rubs->filter(fn ($x) => in_array($x->code, $utilises, true))->values();
                $lignes = [array_merge([$T('Matricule', 'Employee ID', 'Matrícula'), $T('Nom', 'Name', 'Nombre')], $rubs->map(fn ($x) => $x->code.' '.$lib($x->libelle))->all(), [$T('Brut', 'Gross', 'Bruto'), $T('Retenues', 'Deductions', 'Deducciones'), $T('Net à payer', 'Net pay', 'Neto'), $T('Charges patronales', 'Employer charges', 'Cargas patronales'), $T('Coût', 'Cost', 'Coste')])];
                foreach ($bs as $b) {
                    $m = collect($b->donnees['lignes'])->pluck('montant', 'code');
                    $t = $b->donnees['totaux'];
                    $lignes[] = array_merge([$b->donnees['employe']['matricule'], trim($b->donnees['employe']['nom'].' '.$b->donnees['employe']['prenoms'])], $rubs->map(fn ($x) => $m[$x->code] ?? '')->all(), [$t['brut'], $t['retenues'], $t['net'], $t['patronales'], $t['cout']]);
                }
                $nom = $T('livre-de-paie', 'payroll-register', 'libro-de-nominas').'-'.$periode;
                break;
            case 'cnps':
                $lignes = [[$T('Matricule', 'Employee ID', 'Matrícula'), $T('Nom', 'Name', 'Nombre'), $T('N° CNPS', 'CNPS no.', 'N.º CNPS'), $T('Brut cotisable', 'Contributory gross', 'Bruto cotizable'), $T('Base plafonnée', 'Capped base', 'Base con tope'), $T('Pension salarié', 'Pension (employee)', 'Pensión empleado'), $T('Pension employeur', 'Pension (employer)', 'Pensión empresa'), $T('Allocations familiales', 'Family allowances', 'Prestaciones familiares'), $T('Accidents du travail', 'Work accidents', 'Accidentes de trabajo'), $T('Total CNPS', 'CNPS total', 'Total CNPS')]];
                foreach ($bulletins() as $b) {
                    $m = collect($b->donnees['lignes'])->keyBy('code');
                    $v = fn ($c) => $m[$c]['montant'] ?? 0;
                    $lignes[] = [$b->donnees['employe']['matricule'], trim($b->donnees['employe']['nom'].' '.$b->donnees['employe']['prenoms']), $b->donnees['employe']['n_cnps'] ?? '', $b->donnees['totaux']['brut_cotisable'], $m['3000']['base'] ?? '', $v('3000'), $v('5010'), $v('5000'), $v('5020'), $v('3000') + $v('5010') + $v('5000') + $v('5020')];
                }
                $nom = 'cnps-'.$periode;
                break;
            case 'virements':
                $lignes = [[$T('Matricule', 'Employee ID', 'Matrícula'), $T('Bénéficiaire', 'Beneficiary', 'Beneficiario'), $T('Banque', 'Bank', 'Banco'), 'RIB', $T('Montant', 'Amount', 'Importe'), $T('Libellé', 'Reference', 'Concepto')]];
                $emps = Employe::whereIn('id', Bulletin::where('periode', $periode)->pluck('employe_id'))->get()->keyBy('id');
                $banques = Referentiel::whereIn('id', $emps->pluck('banque_id')->filter())->get()->keyBy('id');
                foreach ($bulletins() as $b) {
                    $e = $emps[$b->employe_id] ?? null;
                    if (! $e?->rib) continue;
                    $lignes[] = [$e->matricule, trim($e->nom.' '.$e->prenoms), $lib($banques[$e->banque_id]->libelle ?? ''), $e->rib, $b->donnees['totaux']['net'], $T('Salaire', 'Salary', 'Salario').' '.$periode];
                }
                $nom = $T('virements', 'transfers', 'transferencias').'-'.$periode;
                break;
            default:
                abort(404);
        }
        JournalAudit::enregistrer('export_'.$type);
        return response(Xlsx::ecrire([['nom' => mb_substr($nom, 0, 31), 'lignes' => $lignes]]), 200, [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition' => 'attachment; filename="'.$nom.'.xlsx"',
            'Cache-Control' => 'private, no-store',
        ]);
    }
}
