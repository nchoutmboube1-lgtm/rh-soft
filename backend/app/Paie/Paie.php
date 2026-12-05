<?php

namespace App\Paie;

use App\Models\Bulletin;
use App\Models\Conge;
use App\Models\Contrat;
use App\Models\ElementPaie;
use App\Models\Emploi;
use App\Models\Employe;
use App\Models\Entreprise;
use App\Models\FeuilleTemps;
use App\Models\PeriodePaie;
use App\Models\Rubrique;
use App\Models\VariablePaie;
use App\Support\EntrepriseContext;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;

/** Lien entre la base de données et le moteur : pack du pays, rubriques, contexte d'un employé, calcul d'une période. */
class Paie
{
    public static function entreprise(): Entreprise
    {
        return Entreprise::findOrFail(EntrepriseContext::id());
    }

    public static function pack(?Entreprise $e = null): array
    {
        $e ??= self::entreprise();
        $pack = config('packs.'.strtoupper($e->pays_code));
        abort_unless(is_array($pack), 422, 'pack_indisponible');
        return $pack;
    }

    public static function parametres(?Entreprise $e = null): array
    {
        $e ??= self::entreprise();
        $pack = self::pack($e);
        $p = (array) ($e->parametres_paie ?? []);
        $valeurs = [];
        foreach ($pack['parametres_modifiables'] ?? [] as $cle) {
            $valeurs[$cle] = isset($p[$cle]) && is_numeric($p[$cle]) ? (float) $p[$cle] : $pack['parametres'][$cle];
        }
        return ['valeurs' => $valeurs, 'modele_bulletin' => $p['modele_bulletin'] ?? 'standard'];
    }

    /** Ajoute les rubriques du pack absentes et aligne les rubriques légales verrouillées sur la version du pack. */
    public static function synchroniser(): void
    {
        $pack = self::pack();
        $existantes = Rubrique::get()->keyBy('code');
        foreach ($pack['rubriques'] as $r) {
            $valeurs = [
                'libelle' => $r['libelle'], 'type' => $r['type'], 'imposable' => $r['imposable'], 'cotisable' => $r['cotisable'],
                'mode' => $r['mode'], 'formule' => $r['formule'] ?? null, 'base_formule' => $r['base'] ?? null,
                'taux_formule' => $r['taux'] ?? null, 'unite' => $r['unite'] ?? null, 'ordre' => $r['ordre'],
                'origine' => 'pack', 'verrouille' => $r['verrouille'],
            ];
            $x = $existantes[$r['code']] ?? null;
            if (! $x) {
                Rubrique::create(['code' => $r['code'], 'actif' => true] + $valeurs);
            } elseif ($r['verrouille']) {
                $x->fill($valeurs + ['actif' => true]);
                if ($x->isDirty()) $x->save();
            }
        }
    }

    public static function versMoteur(Rubrique $r): array
    {
        return [
            'code' => $r->code, 'libelle' => $r->libelle, 'type' => $r->type, 'imposable' => $r->imposable,
            'cotisable' => $r->cotisable, 'mode' => $r->mode, 'formule' => $r->formule, 'base' => $r->base_formule,
            'taux' => $r->taux_formule, 'unite' => $r->unite, 'ordre' => $r->ordre, 'actif' => $r->actif,
        ];
    }

    public static function moteur(): Moteur
    {
        self::synchroniser();
        $rubriques = Rubrique::get()->map(fn ($r) => self::versMoteur($r))->all();
        return new Moteur(self::pack(), $rubriques, self::parametres()['valeurs']);
    }

    /** Bornes d'une période AAAA-MM. */
    public static function bornes(string $periode): array
    {
        $debut = Carbon::createFromFormat('Y-m-d', $periode.'-01')->startOfDay();
        return [$debut, $debut->copy()->endOfMonth()->startOfDay()];
    }

    /** Contrat actif sur la période (le plus récent). */
    public static function contrat(string $employeId, string $periode): ?Contrat
    {
        [$debut, $fin] = self::bornes($periode);
        return Contrat::where('employe_id', $employeId)->whereIn('statut', ['actif', 'clos'])
            ->whereDate('date_debut', '<=', $fin)
            ->where(fn ($q) => $q->whereNull('date_fin')->orWhereDate('date_fin', '>=', $debut))
            ->orderByDesc('date_debut')->first();
    }

    /** Contexte de calcul d'un employé pour une période. */
    public static function contexte(Employe $e, Contrat $c, string $periode): array
    {
        [$debut, $fin] = self::bornes($periode);
        $pack = self::pack();

        // Prorata (base 30 jours) entre l'entrée et la sortie dans le mois
        $de = max($debut, Carbon::parse($c->date_debut), Carbon::parse($e->date_embauche));
        $a = $fin;
        foreach ([$c->date_fin, $e->date_sortie] as $d) {
            if ($d && Carbon::parse($d)->lt($a)) $a = Carbon::parse($d);
        }
        $complet = $de->equalTo($debut) && $a->equalTo($fin);
        $prorata = $complet ? 1.0 : max(0, min(30, $de->diffInDays($a) + 1)) / 30;

        // Heures supplémentaires des feuilles validées dont le lundi tombe dans le mois : 8 h à 120 %, 8 h à 130 %, au-delà 140 %
        $hs = ['HS_120' => 0.0, 'HS_130' => 0.0, 'HS_140' => 0.0];
        $feuilles = FeuilleTemps::where('employe_id', $e->id)->where('statut', 'validee')
            ->whereBetween('semaine', [$debut->toDateString(), $fin->toDateString()])->get(['heures_sup']);
        foreach ($feuilles as $f) {
            $h = (float) $f->heures_sup;
            $hs['HS_120'] += min($h, 8);
            $hs['HS_130'] += min(max($h - 8, 0), 8);
            $hs['HS_140'] += max($h - 16, 0);
        }

        $joursConge = (float) Conge::where('employe_id', $e->id)->where('statut', 'valide')->where('type', 'annuel')
            ->whereBetween('date_debut', [$debut->toDateString(), $fin->toDateString()])->sum('nb_jours');

        // Salaire moyen journalier : moyenne du brut des 12 derniers bulletins, sinon salaire de base, sur 26 jours ouvrables
        $precedents = Bulletin::where('employe_id', $e->id)->where('periode', '<', $periode)->orderByDesc('periode')->limit(12)->get();
        $base = (float) $c->salaire_base;
        $moyen = $precedents->isNotEmpty() ? $precedents->avg(fn ($b) => (float) ($b->donnees['totaux']['brut'] ?? 0)) : $base;

        $codes = Rubrique::pluck('code', 'id');
        $elements = [];
        foreach (ElementPaie::where('employe_id', $e->id)->get() as $el) {
            if ($el->date_debut && $el->date_debut->gt($fin)) continue;
            if ($el->date_fin && $el->date_fin->lt($debut)) continue;
            $code = $codes[$el->rubrique_id] ?? null;
            if ($code) $elements[$code] = (float) $el->montant;
        }
        $variables = [];
        foreach (VariablePaie::where('employe_id', $e->id)->where('periode', $periode)->get() as $v) {
            $code = $codes[$v->rubrique_id] ?? null;
            if ($code) $variables[$code] = ['montant' => $v->montant !== null && $v->montant !== '' ? (float) $v->montant : null, 'quantite' => $v->quantite, 'commentaire' => $v->commentaire];
        }

        return [
            'SALAIRE_BASE' => $base,
            'PRORATA' => round($prorata, 4),
            'ANCIENNETE_ANS' => (int) Carbon::parse($e->date_embauche)->diffInYears($fin->copy()->endOfDay()),
            'NB_ENFANTS' => (int) $e->nb_enfants,
            'JOURS_CONGE_PRIS' => $joursConge,
            'SALAIRE_MOYEN_JOUR' => round($moyen / max(1, (float) ($pack['parametres']['JOURS_OUVRABLES_MOIS'] ?? 26)), 2),
            'elements' => $elements,
            'variables' => $variables,
        ] + $hs;
    }

    /** Employés payés sur la période (contrat actif ou clos dans le mois), éventuellement limités à un périmètre. */
    public static function employesPayes(string $periode, ?array $ids = null)
    {
        [$debut, $fin] = self::bornes($periode);
        $q = Employe::whereHas('contrats', function ($q) use ($debut, $fin) {
            $q->whereIn('statut', ['actif', 'clos'])->whereDate('date_debut', '<=', $fin)
                ->where(fn ($q) => $q->whereNull('date_fin')->orWhereDate('date_fin', '>=', $debut));
        })->whereDate('date_embauche', '<=', $fin)
            ->where(fn ($q) => $q->whereNull('date_sortie')->orWhereDate('date_sortie', '>=', $debut));
        if ($ids !== null) $q->whereIn('id', $ids);
        return $q->orderBy('nom')->get();
    }

    /** Calcule (ou recalcule) les bulletins d'une période ouverte. */
    public static function calculerPeriode(PeriodePaie $p, ?array $ids = null): array
    {
        abort_if($p->statut === 'cloturee', 422, 'periode_cloturee');
        $moteur = self::moteur();
        $pack = self::pack();
        $modele = self::parametres()['modele_bulletin'];
        $faits = 0;
        $erreurs = [];
        $annee = substr($p->periode, 0, 4);
        DB::transaction(function () use ($p, $ids, $moteur, $pack, $modele, $annee, &$faits, &$erreurs) {
            foreach (self::employesPayes($p->periode, $ids) as $e) {
                $c = self::contrat($e->id, $p->periode);
                if (! $c) continue;
                try {
                    $ctx = self::contexte($e, $c, $p->periode);
                    $res = $moteur->calculer($ctx);
                } catch (ErreurFormule $x) {
                    $erreurs[] = ['employe' => $e->matricule, 'rubrique' => $x->code_rubrique, 'detail' => $x->detail];
                    continue;
                }
                // Cumuls de l'année (bulletins antérieurs de la même année + celui-ci)
                $cumul = ['brut' => 0.0, 'brut_fiscal' => 0.0, 'irpp' => 0.0, 'net' => 0.0];
                foreach (Bulletin::where('employe_id', $e->id)->where('periode', 'like', $annee.'-%')->where('periode', '<', $p->periode)->get() as $b) {
                    $cumul['brut'] += $b->donnees['totaux']['brut'] ?? 0;
                    $cumul['brut_fiscal'] += $b->donnees['totaux']['brut_fiscal'] ?? 0;
                    $cumul['net'] += $b->donnees['totaux']['net'] ?? 0;
                    $cumul['irpp'] += collect($b->donnees['lignes'] ?? [])->where('code', '3200')->sum('montant');
                }
                $cumul['brut'] += $res['totaux']['brut'];
                $cumul['brut_fiscal'] += $res['totaux']['brut_fiscal'];
                $cumul['net'] += $res['totaux']['net'];
                $cumul['irpp'] += collect($res['lignes'])->where('code', '3200')->sum('montant');

                $emploi = $c->emploi_id ? Emploi::find($c->emploi_id)?->intitule : ($e->emploi_id ? Emploi::find($e->emploi_id)?->intitule : null);
                $donnees = $res + [
                    'cumuls' => $cumul,
                    'employe' => [
                        'matricule' => $e->matricule, 'nom' => $e->nom, 'prenoms' => $e->prenoms, 'emploi' => $emploi,
                        'categorie' => $c->categorie, 'echelon' => $c->echelon, 'contrat' => $c->type,
                        'date_embauche' => $e->date_embauche?->toDateString(), 'anciennete_ans' => $ctx['ANCIENNETE_ANS'],
                        'n_cnps' => $e->n_cnps, 'mode_paiement' => $e->rib ? 'virement' : 'especes',
                    ],
                    'contexte' => array_diff_key($ctx, ['elements' => 1, 'variables' => 1]),
                    'pack' => $pack['version'],
                ];
                Bulletin::updateOrCreate(
                    ['periode' => $p->periode, 'employe_id' => $e->id],
                    ['periode_id' => $p->id, 'contrat_id' => $c->id, 'donnees' => $donnees, 'modele' => $modele],
                );
                $faits++;
            }
            if ($ids === null) {
                // Bulletins d'employés qui ne sont plus payés sur la période
                $payes = self::employesPayes($p->periode)->pluck('id');
                Bulletin::where('periode', $p->periode)->whereNotIn('employe_id', $payes)->delete();
            }
            $p->update(['statut' => 'calculee', 'calcule_le' => now(), 'pack_version' => $pack['version']]);
        });
        \App\Models\JournalAudit::enregistrer('calcul_paie', $p);
        return ['bulletins' => $faits, 'erreurs' => $erreurs];
    }
}
