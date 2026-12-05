<?php

namespace App\Http\Controllers\Api;

use App\Acces\Droits;
use App\Acces\Modules;
use App\Acces\Perimetre;
use App\Http\Controllers\Controller;
use App\Http\Controllers\Api\ContratController;
use App\Models\Avenant;
use App\Models\Bulletin;
use App\Models\Conge;
use App\Models\Contrat;
use App\Models\ElementPaie;
use App\Models\Employe;
use App\Models\JournalAudit;
use App\Models\PeriodePaie;
use App\Models\Rubrique;
use App\Models\Utilisateur;
use App\Models\VariablePaie;
use App\Paie\BulletinPdf;
use App\Paie\ErreurFormule;
use App\Paie\Formule;
use App\Paie\Moteur;
use App\Paie\Paie;
use App\Services\Notifier;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Validation\Rule;

/** Livraison 8 : rubriques, éléments fixes, variables du mois, périodes, bulletins, simulation. */
class PaieController extends Controller
{
    // ---------- Rubriques ----------

    public function rubriques()
    {
        Paie::synchroniser();
        $pack = Paie::pack();
        $rang = ['gain' => 0, 'retenue' => 1, 'patronale' => 2];
        $rubriques = Rubrique::get()->sortBy(fn ($x) => sprintf('%d-%05d-%s', $rang[$x->type] ?? 3, $x->ordre, $x->code))->values();
        return [
            'rubriques' => $rubriques->map(fn ($r) => $this->presenterRubrique($r)),
            'variables' => Moteur::variablesDisponibles($pack),
            'baremes' => array_keys($pack['baremes'] ?? []),
            'pack' => ['pays' => Paie::entreprise()->pays_code, 'version' => $pack['version']],
        ];
    }

    private function presenterRubrique(Rubrique $r): array
    {
        return $r->only(['id', 'code', 'libelle', 'type', 'imposable', 'cotisable', 'mode', 'formule', 'base_formule', 'taux_formule', 'unite', 'ordre', 'origine', 'verrouille', 'actif']);
    }

    private function reglesRubrique(bool $creation): array
    {
        return array_filter([
            'code' => $creation ? ['required', 'string', 'regex:/^[0-9A-Z]{2,10}$/'] : null,
            'libelle' => 'required|array', 'libelle.fr' => 'required|string|max:120', 'libelle.en' => 'nullable|string|max:120', 'libelle.es' => 'nullable|string|max:120',
            'type' => ['required', Rule::in(['gain', 'retenue', 'patronale'])],
            'imposable' => 'boolean', 'cotisable' => 'boolean',
            'mode' => ['required', Rule::in(['fixe', 'variable', 'formule'])],
            'formule' => 'nullable|string|max:1000', 'base_formule' => 'nullable|string|max:1000', 'taux_formule' => 'nullable|string|max:255',
            'unite' => ['nullable', Rule::in(['%', 'j', 'h', 'bareme'])],
            'ordre' => 'nullable|integer|min:1|max:9999', 'actif' => 'boolean',
        ]);
    }

    private function validerFormules(array $d): void
    {
        $pack = Paie::pack();
        $connues = array_merge(Moteur::variablesDisponibles($pack), Rubrique::pluck('code')->map(fn ($c) => 'R'.$c)->all(), isset($d['code']) ? ['R'.$d['code']] : []);
        foreach (['formule', 'base_formule', 'taux_formule'] as $champ) {
            if (! empty($d[$champ]) && ($err = Formule::valider($d[$champ], $connues, $pack['baremes'] ?? []))) {
                abort(422, "formule_invalide:$champ:$err");
            }
        }
        abort_if($d['mode'] === 'formule' && empty($d['formule']), 422, 'formule_requise');
    }

    public function creerRubrique(Request $r)
    {
        Paie::synchroniser();
        $d = $r->validate($this->reglesRubrique(true));
        abort_if(Rubrique::where('code', $d['code'])->exists(), 422, 'code_rubrique_existe');
        $this->validerFormules($d);
        $rub = Rubrique::create($d + ['origine' => 'entreprise', 'verrouille' => false, 'ordre' => $d['ordre'] ?? 800]);
        return response()->json($this->presenterRubrique($rub->fresh()), 201);
    }

    public function modifierRubrique(Request $r, string $id)
    {
        $rub = Rubrique::findOrFail($id);
        abort_if($rub->verrouille, 422, 'rubrique_verrouillee');
        $d = $r->validate($this->reglesRubrique(false));
        $this->validerFormules($d + ['code' => $rub->code]);
        $rub->update($d);
        return $this->presenterRubrique($rub->fresh());
    }

    public function supprimerRubrique(string $id)
    {
        $rub = Rubrique::findOrFail($id);
        abort_if($rub->origine === 'pack', 422, 'rubrique_du_pack');
        $utilisee = ElementPaie::where('rubrique_id', $rub->id)->exists() || VariablePaie::where('rubrique_id', $rub->id)->exists();
        abort_if($utilisee, 422, 'rubrique_utilisee');
        $rub->delete();
        return response()->noContent();
    }

    /** Teste une formule sur un employé (mois en cours) : valeur, base et taux. */
    public function tester(Request $r)
    {
        $d = $r->validate([
            'formule' => 'nullable|string|max:1000', 'base_formule' => 'nullable|string|max:1000', 'taux_formule' => 'nullable|string|max:255',
            'employe_id' => 'nullable|uuid', 'periode' => ['nullable', 'regex:/^\d{4}-\d{2}$/'],
        ]);
        $periode = $d['periode'] ?? now()->format('Y-m');
        $ids = Perimetre::employeIds($r->user(), Modules::PAIE);
        $e = isset($d['employe_id']) ? Employe::findOrFail($d['employe_id']) : Paie::employesPayes($periode, $ids)->first();
        abort_unless($e, 422, 'aucun_employe_paye');
        abort_if($ids !== null && ! in_array($e->id, $ids, true), 404);
        $c = Paie::contrat($e->id, $periode);
        abort_unless($c, 422, 'aucun_contrat_actif');
        $moteur = Paie::moteur();
        $ctx = Paie::contexte($e, $c, $periode);
        $res = $moteur->calculer($ctx);
        $pack = Paie::pack();
        $vars = array_merge($pack['parametres'], Paie::parametres()['valeurs'], array_diff_key($ctx, ['elements' => 1, 'variables' => 1]), [
            'BRUT' => $res['totaux']['brut'], 'BRUT_FISCAL' => $res['totaux']['brut_fiscal'], 'BRUT_COTISABLE' => $res['totaux']['brut_cotisable'],
            'TAUX_HORAIRE' => round($ctx['SALAIRE_BASE'] / ($pack['parametres']['HEURES_MOIS'] ?? 173.33), 2), 'QUANTITE' => 0, 'BASE' => 0, 'TAUX' => 0,
            'HEURES_SUP' => $ctx['HS_120'] + $ctx['HS_130'] + $ctx['HS_140'],
        ]);
        foreach (Rubrique::pluck('code') as $code) $vars['R'.$code] = 0;
        foreach ($res['lignes'] as $l) $vars['R'.$l['code']] = $l['montant'];
        $out = ['employe' => ['id' => $e->id, 'nom' => $e->nom, 'prenoms' => $e->prenoms], 'anciennete_ans' => $ctx['ANCIENNETE_ANS']];
        try {
            foreach (['base_formule' => 'BASE', 'taux_formule' => 'TAUX'] as $champ => $var) {
                if (! empty($d[$champ])) $vars[$var] = $out[$champ] = (new Formule($vars, $pack['baremes']))->evaluer($d[$champ]);
            }
            $out['valeur'] = ! empty($d['formule']) ? round((new Formule($vars, $pack['baremes']))->evaluer($d['formule'])) : null;
        } catch (\InvalidArgumentException $x) {
            abort(422, 'formule_invalide:'.$x->getMessage());
        }
        return $out;
    }

    // ---------- Paramètres ----------

    public function parametres()
    {
        $pack = Paie::pack();
        $p = Paie::parametres();
        return $p + ['pack' => array_intersect_key($pack, array_flip(['version', 'date_effet', 'devise', 'parametres', 'baremes'])), 'modeles' => BulletinPdf::MODELES];
    }

    public function modifierParametres(Request $r)
    {
        $d = $r->validate([
            'valeurs' => 'array', 'valeurs.TAUX_AT' => 'nullable|numeric|min:0|max:0.2', 'valeurs.TAUX_AF' => 'nullable|numeric|min:0|max:0.2',
            'modele_bulletin' => ['nullable', Rule::in(BulletinPdf::MODELES)],
        ]);
        $ent = Paie::entreprise();
        $p = (array) ($ent->parametres_paie ?? []);
        foreach ($d['valeurs'] ?? [] as $k => $v) if ($v !== null) $p[$k] = (float) $v;
        if (! empty($d['modele_bulletin'])) $p['modele_bulletin'] = $d['modele_bulletin'];
        $ent->update(['parametres_paie' => $p]);
        return $this->parametres();
    }

    // ---------- Éléments fixes (récurrents) ----------

    private function verifierEmploye(Request $r, string $id, string $module): Employe
    {
        $ids = Perimetre::employeIds($r->user(), $module);
        abort_if($ids !== null && ! in_array($id, $ids, true), 404);
        return Employe::findOrFail($id);
    }

    public function elements(Request $r)
    {
        Paie::synchroniser();
        $ids = Perimetre::employeIds($r->user(), Modules::REMUNERATION);
        $fixes = Rubrique::where('mode', 'fixe')->where('actif', true)->orderBy('ordre')->get();
        $q = Employe::where('statut', '!=', 'sorti')->orderBy('nom');
        if ($ids !== null) $q->whereIn('id', $ids);
        if ($r->filled('employe_id')) $q->where('id', $r->input('employe_id'));
        $employes = $q->get(['id', 'matricule', 'nom', 'prenoms']);
        $els = ElementPaie::whereIn('employe_id', $employes->pluck('id'))->get()->groupBy('employe_id');
        return [
            'rubriques' => $fixes->map(fn ($x) => $x->only(['id', 'code', 'libelle', 'type'])),
            'employes' => $employes->map(function ($e) use ($els) {
                $c = Contrat::where('employe_id', $e->id)->where('statut', 'actif')->orderByDesc('date_debut')->first();
                return $e->only(['id', 'matricule', 'nom', 'prenoms']) + [
                    'salaire_base' => $c ? (float) $c->salaire_base : null,
                    'elements' => ($els[$e->id] ?? collect())->mapWithKeys(fn ($x) => [$x->rubrique_id => (float) $x->montant]),
                ];
            }),
        ];
    }

    public function modifierElements(Request $r, string $employeId)
    {
        $e = $this->verifierEmploye($r, $employeId, Modules::REMUNERATION);
        $d = $r->validate(['elements' => 'present|array', 'elements.*' => 'nullable|numeric|min:0']);
        $fixes = Rubrique::where('mode', 'fixe')->pluck('id')->all();
        DB::transaction(function () use ($e, $d, $fixes) {
            foreach ($d['elements'] as $rubId => $montant) {
                abort_unless(in_array($rubId, $fixes, true), 422, 'rubrique_non_fixe');
                $x = ElementPaie::where('employe_id', $e->id)->where('rubrique_id', $rubId)->first();
                if ($montant === null || (float) $montant == 0.0) {
                    $x?->delete();
                } elseif ($x) {
                    if ((float) $x->montant != (float) $montant) $x->update(['montant' => (string) $montant]);
                } else {
                    ElementPaie::create(['employe_id' => $e->id, 'rubrique_id' => $rubId, 'montant' => (string) $montant]);
                }
            }
        });
        return $this->elements($r->merge(['employe_id' => $e->id]));
    }

    // ---------- Périodes ----------

    private function periode(string $periode, bool $creer = false): PeriodePaie
    {
        abort_unless(preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $periode), 422, 'periode_invalide');
        $p = PeriodePaie::where('periode', $periode)->first();
        if (! $p && $creer) $p = PeriodePaie::create(['periode' => $periode, 'statut' => 'ouverte']);
        return $p ?? new PeriodePaie(['periode' => $periode, 'statut' => 'ouverte']);
    }

    public function periodes()
    {
        return PeriodePaie::orderByDesc('periode')->limit(24)->get()->map(fn ($p) => $p->only(['id', 'periode', 'statut', 'calcule_le', 'cloture_le', 'pack_version']) + [
            'bulletins' => Bulletin::where('periode', $p->periode)->count(),
        ]);
    }

    public function showPeriode(Request $r, string $periode)
    {
        $p = $this->periode($periode);
        $ids = Perimetre::employeIds($r->user(), Modules::PAIE);
        $q = Bulletin::where('periode', $periode);
        if ($ids !== null) $q->whereIn('employe_id', $ids);
        $bulletins = $q->get();
        $employes = Employe::whereIn('id', $bulletins->pluck('employe_id'))->get(['id', 'nom', 'prenoms', 'matricule', 'photo'])->keyBy('id');
        $liste = $bulletins->map(function ($b) use ($employes) {
            $e = $employes[$b->employe_id] ?? null;
            $t = $b->donnees['totaux'];
            return ['id' => $b->id, 'employe' => $e?->only(['id', 'nom', 'prenoms', 'matricule', 'photo']), 'brut' => $t['brut'], 'retenues' => $t['retenues'],
                'net' => $t['net'], 'patronales' => $t['patronales'], 'cout' => $t['cout']];
        })->sortBy(fn ($x) => $x['employe']['nom'] ?? '')->values();
        $aPayer = Paie::employesPayes($periode, $ids)->count();
        return [
            'periode' => $p->only(['id', 'periode', 'statut', 'calcule_le', 'cloture_le', 'pack_version']),
            'bulletins' => $liste,
            'totaux' => ['brut' => $liste->sum('brut'), 'net' => $liste->sum('net'), 'retenues' => $liste->sum('retenues'), 'patronales' => $liste->sum('patronales'), 'cout' => $liste->sum('cout')],
            'employes_a_payer' => $aPayer,
            'peut' => ['calculer' => Droits::peut($r->user(), Modules::PAIE, 'ecriture'), 'cloturer' => Droits::peut($r->user(), Modules::PAIE, 'validation')],
        ];
    }

    public function calculer(Request $r, string $periode)
    {
        $p = $this->periode($periode, true);
        try {
            $res = Paie::calculerPeriode($p, $r->filled('employe_id') ? [$r->input('employe_id')] : null);
        } catch (ErreurFormule $x) {
            abort(422, $x->getMessage());
        }
        return ['calcules' => $res['bulletins'], 'erreurs' => $res['erreurs']] + $this->showPeriode($r, $periode);
    }

    public function cloturer(Request $r, string $periode)
    {
        $p = $this->periode($periode);
        abort_unless($p->exists && $p->statut === 'calculee', 422, 'periode_non_calculee');
        $p->update(['statut' => 'cloturee', 'cloture_le' => now(), 'cloture_par' => $r->user()->id]);
        $employes = Bulletin::where('periode', $periode)->pluck('employe_id');
        $users = Utilisateur::whereIn('employe_id', $employes)->pluck('id')->all();
        Notifier::envoyer($users, 'paie', 'bulletin_disponible', ['periode' => $periode], '/espace');
        return $this->showPeriode($r, $periode);
    }

    public function rouvrir(Request $r, string $periode)
    {
        $p = $this->periode($periode);
        abort_unless($p->exists && $p->statut === 'cloturee', 422, 'periode_non_cloturee');
        abort_if(PeriodePaie::where('periode', '>', $periode)->where('statut', 'cloturee')->exists(), 422, 'periode_suivante_cloturee');
        $p->update(['statut' => 'calculee', 'cloture_le' => null, 'cloture_par' => null]);
        JournalAudit::enregistrer('reouverture_paie', $p);
        return $this->showPeriode($r, $periode);
    }

    // ---------- Variables du mois ----------

    public function variables(Request $r, string $periode)
    {
        Paie::synchroniser();
        $p = $this->periode($periode);
        $ids = Perimetre::employeIds($r->user(), Modules::PAIE);
        $rubriques = Rubrique::where('actif', true)->where(fn ($q) => $q->where('mode', 'variable')->orWhere('verrouille', false))->orderBy('ordre')->get();
        $vars = VariablePaie::where('periode', $periode)->when($ids !== null, fn ($q) => $q->whereIn('employe_id', $ids))->get();
        $employes = Paie::employesPayes($periode, $ids);
        return [
            'periode' => $p->only(['periode', 'statut']),
            'rubriques' => $rubriques->map(fn ($x) => $x->only(['id', 'code', 'libelle', 'type', 'mode', 'unite', 'formule'])),
            'employes' => $employes->map(fn ($e) => $e->only(['id', 'matricule', 'nom', 'prenoms'])),
            'variables' => $vars->map(fn ($v) => [
                'id' => $v->id, 'employe_id' => $v->employe_id, 'rubrique_id' => $v->rubrique_id,
                'montant' => $v->montant !== null && $v->montant !== '' ? (float) $v->montant : null, 'quantite' => $v->quantite, 'commentaire' => $v->commentaire,
            ]),
        ];
    }

    public function enregistrerVariable(Request $r, string $periode)
    {
        $p = $this->periode($periode);
        abort_if($p->statut === 'cloturee', 422, 'periode_cloturee');
        $d = $r->validate([
            'employe_id' => 'required|uuid', 'rubrique_id' => 'required|uuid',
            'montant' => 'nullable|numeric|min:0', 'quantite' => 'nullable|numeric|min:0|max:9999', 'commentaire' => 'nullable|string|max:255',
        ]);
        $this->verifierEmploye($r, $d['employe_id'], Modules::PAIE);
        $rub = Rubrique::findOrFail($d['rubrique_id']);
        abort_if($rub->verrouille && $rub->mode !== 'variable', 422, 'rubrique_verrouillee');
        abort_if(($d['montant'] ?? null) === null && ($d['quantite'] ?? null) === null, 422, 'montant_ou_quantite');
        abort_if(($d['montant'] ?? null) === null && empty($rub->formule), 422, 'montant_requis');
        $v = VariablePaie::updateOrCreate(
            ['periode' => $periode, 'employe_id' => $d['employe_id'], 'rubrique_id' => $rub->id],
            ['montant' => isset($d['montant']) ? (string) $d['montant'] : null, 'quantite' => $d['quantite'] ?? null, 'commentaire' => $d['commentaire'] ?? null],
        );
        return response()->json(['id' => $v->id], 201);
    }

    public function supprimerVariable(Request $r, string $id)
    {
        $v = VariablePaie::findOrFail($id);
        $this->verifierEmploye($r, $v->employe_id, Modules::PAIE);
        abort_if($this->periode($v->periode)->statut === 'cloturee', 422, 'periode_cloturee');
        $v->delete();
        return response()->noContent();
    }

    /** Avance sur allocation de congé : reprend un congé annuel validé et prépare la variable du mois (nombre de jours). */
    public function avanceConge(Request $r, string $periode)
    {
        $p = $this->periode($periode);
        abort_if($p->statut === 'cloturee', 422, 'periode_cloturee');
        $d = $r->validate(['conge_id' => 'required|uuid']);
        $c = Conge::findOrFail($d['conge_id']);
        $this->verifierEmploye($r, $c->employe_id, Modules::PAIE);
        abort_unless($c->statut === 'valide' && $c->type === 'annuel', 422, 'conge_non_valide');
        Paie::synchroniser();
        $rub = Rubrique::where('code', '1500')->firstOrFail();
        $comment = $c->date_debut->format('d/m').' – '.$c->date_fin->format('d/m/Y');
        $v = VariablePaie::updateOrCreate(
            ['periode' => $periode, 'employe_id' => $c->employe_id, 'rubrique_id' => $rub->id],
            ['montant' => null, 'quantite' => (float) $c->nb_jours, 'commentaire' => $comment],
        );
        return response()->json(['id' => $v->id, 'quantite' => (float) $c->nb_jours, 'commentaire' => $comment], 201);
    }

    /** Congés annuels validés à venir ou du mois, candidats à une avance. */
    public function congesAvance(Request $r, string $periode)
    {
        [$debut] = Paie::bornes($periode);
        $ids = Perimetre::employeIds($r->user(), Modules::PAIE);
        $q = Conge::where('statut', 'valide')->where('type', 'annuel')->whereDate('date_fin', '>=', $debut->copy()->subMonth())
            ->whereDate('date_debut', '<=', $debut->copy()->addMonths(3))->orderBy('date_debut');
        if ($ids !== null) $q->whereIn('employe_id', $ids);
        $conges = $q->limit(100)->get();
        $emp = Employe::whereIn('id', $conges->pluck('employe_id'))->get(['id', 'nom', 'prenoms', 'matricule'])->keyBy('id');
        return $conges->map(fn ($c) => $c->only(['id', 'employe_id', 'date_debut', 'date_fin', 'nb_jours']) + ['employe' => $emp[$c->employe_id] ?? null]);
    }

    // ---------- Bulletins ----------

    private function bulletin(Request $r, string $id): Bulletin
    {
        $b = Bulletin::findOrFail($id);
        $u = $r->user();
        if ($b->employe_id === $u->employe_id && ! Droits::peut($u, Modules::PAIE, 'lecture')) {
            abort_unless(PeriodePaie::where('periode', $b->periode)->value('statut') === 'cloturee', 404);
            return $b;
        }
        abort_unless(Droits::peut($u, Modules::PAIE, 'lecture'), 403, 'droit_insuffisant');
        $ids = Perimetre::employeIds($u, Modules::PAIE);
        abort_if($ids !== null && ! in_array($b->employe_id, $ids, true), 404);
        return $b;
    }

    public function showBulletin(Request $r, string $id)
    {
        $b = $this->bulletin($r, $id);
        $ent = Paie::entreprise();
        return [
            'id' => $b->id, 'periode' => $b->periode, 'employe_id' => $b->employe_id, 'modele' => $b->modele,
            'statut' => PeriodePaie::where('periode', $b->periode)->value('statut'),
            'entreprise' => ['raison_sociale' => $ent->raison_sociale, 'adresse' => $ent->adresse, 'n_contribuable' => $ent->n_contribuable, 'devise' => $ent->devise],
        ] + $b->donnees;
    }

    public function bulletinsEmploye(Request $r, string $employeId)
    {
        $this->verifierEmploye($r, $employeId, Modules::PAIE);
        return Bulletin::where('employe_id', $employeId)->orderByDesc('periode')->limit(24)->get()->map(fn ($b) => [
            'id' => $b->id, 'periode' => $b->periode, 'brut' => $b->donnees['totaux']['brut'], 'net' => $b->donnees['totaux']['net'],
            'statut' => PeriodePaie::where('periode', $b->periode)->value('statut'),
        ]);
    }

    public function pdf(Request $r, string $id)
    {
        $b = $this->bulletin($r, $id);
        $ent = Paie::entreprise();
        $langue = in_array($r->input('langue'), ['fr', 'en', 'es'], true) ? $r->input('langue') : ($r->user()->langue ?: $ent->langue_defaut ?: 'fr');
        $contenu = BulletinPdf::generer($b, $ent, $langue, $r->input('modele'));
        JournalAudit::enregistrer('bulletin_pdf', $b);
        return response($contenu, 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'inline; filename="bulletin-'.$b->donnees['employe']['matricule'].'-'.$b->periode.'.pdf"',
        ]);
    }

    /** Envoi par e-mail quand un serveur d'envoi est configuré ; sinon l'employé est prévenu dans l'application. */
    public function envoyer(Request $r, string $id)
    {
        $b = $this->bulletin($r, $id);
        abort_unless(PeriodePaie::where('periode', $b->periode)->value('statut') === 'cloturee', 422, 'periode_non_cloturee');
        $e = Employe::findOrFail($b->employe_id);
        $ent = Paie::entreprise();
        $users = Utilisateur::where('employe_id', $e->id)->pluck('id')->all();
        Notifier::envoyer($users, 'paie', 'bulletin_disponible', ['periode' => $b->periode], '/espace');
        $mailer = config('mail.default');
        $canal = 'appli';
        if ($e->email && ! in_array($mailer, ['log', 'array'], true)) {
            try {
                $pdf = BulletinPdf::generer($b, $ent, $ent->langue_defaut ?: 'fr', $r->input('modele'));
                Mail::raw("Bonjour,\n\nVeuillez trouver ci-joint votre bulletin de paie de {$b->periode}.\n\n{$ent->raison_sociale}", function ($m) use ($e, $b, $pdf, $ent) {
                    $m->to($e->email)->subject("Bulletin de paie {$b->periode} - {$ent->raison_sociale}")
                        ->attachData($pdf, "bulletin-{$b->periode}.pdf", ['mime' => 'application/pdf']);
                });
                $canal = 'email';
            } catch (\Throwable $x) {
                report($x);
            }
        }
        JournalAudit::enregistrer('bulletin_envoye', $b);
        return ['canal' => $canal, 'email' => $canal === 'email' ? $e->email : null];
    }

    // ---------- Simulation ----------

    public function simuler(Request $r)
    {
        $d = $r->validate([
            'sens' => ['required', Rule::in(['brut_net', 'net_brut'])],
            'salaire_base' => 'required_if:sens,brut_net|nullable|numeric|min:0|max:100000000',
            'net_cible' => 'required_if:sens,net_brut|nullable|numeric|min:1|max:100000000',
            'anciennete_ans' => 'nullable|integer|min:0|max:60',
            'elements' => 'nullable|array', 'elements.*' => 'nullable|numeric|min:0',
            'variables' => 'nullable|array', 'variables.*' => 'nullable|numeric|min:0',
            'employe_id' => 'nullable|uuid',
        ]);
        $ctx = [
            'ANCIENNETE_ANS' => (int) ($d['anciennete_ans'] ?? 0),
            'elements' => array_filter(array_map('floatval', $d['elements'] ?? [])),
            'variables' => array_map(fn ($m) => ['montant' => (float) $m], array_filter($d['variables'] ?? [])),
        ];
        $moteur = Paie::moteur();
        try {
            $res = $d['sens'] === 'brut_net'
                ? ['salaire_base' => (float) $d['salaire_base']] + $moteur->calculer($ctx + ['SALAIRE_BASE' => (float) $d['salaire_base']])
                : $moteur->netVersBrut((float) $d['net_cible'], $ctx);
        } catch (ErreurFormule $x) {
            abort(422, $x->getMessage());
        }
        $res['totaux']['cout_annuel'] = $res['totaux']['cout'] * 12;
        $smig = Paie::pack()['parametres']['SMIG'] ?? 0;
        $res['alertes'] = $res['salaire_base'] < $smig ? ['sous_smig'] : [];
        return $res;
    }

    /** Applique une simulation au contrat actif : avenant de salaire de base et mise à jour des éléments fixes. */
    public function appliquer(Request $r)
    {
        $d = $r->validate([
            'employe_id' => 'required|uuid', 'salaire_base' => 'required|numeric|min:0', 'date_effet' => 'required|date',
            'elements' => 'nullable|array', 'elements.*' => 'nullable|numeric|min:0',
        ]);
        abort_unless(Droits::peut($r->user(), Modules::CONTRATS, 'ecriture'), 403, 'droit_insuffisant');
        $e = $this->verifierEmploye($r, $d['employe_id'], Modules::REMUNERATION);
        $c = Contrat::where('employe_id', $e->id)->where('statut', 'actif')->orderByDesc('date_debut')->first();
        abort_unless($c, 422, 'aucun_contrat_actif');
        $codes = Rubrique::where('mode', 'fixe')->pluck('id', 'code');
        $avenant = DB::transaction(function () use ($c, $d, $e, $codes) {
            $a = null;
            if ((float) $c->salaire_base != (float) $d['salaire_base']) {
                $a = Avenant::create(['contrat_id' => $c->id, 'date_effet' => $d['date_effet'], 'objet' => 'Révision de rémunération (simulation)',
                    'avant' => ['salaire_base' => $c->salaire_base], 'apres' => ['salaire_base' => (string) round($d['salaire_base'])]]);
                ContratController::appliquer($a);
            }
            foreach ($d['elements'] ?? [] as $code => $montant) {
                $rubId = $codes[$code] ?? null;
                if (! $rubId) continue;
                $x = ElementPaie::where('employe_id', $e->id)->where('rubrique_id', $rubId)->first();
                if (! $montant) { $x?->delete(); continue; }
                $x ? $x->update(['montant' => (string) $montant]) : ElementPaie::create(['employe_id' => $e->id, 'rubrique_id' => $rubId, 'montant' => (string) $montant]);
            }
            return $a;
        });
        return ['avenant_id' => $avenant?->id, 'contrat_id' => $c->id];
    }

    // ---------- Espace employé ----------

    public function mesBulletins(Request $r)
    {
        $id = $r->user()->employe_id;
        abort_unless($id, 422, 'aucun_employe_lie');
        $cloturees = PeriodePaie::where('statut', 'cloturee')->pluck('periode');
        return Bulletin::where('employe_id', $id)->whereIn('periode', $cloturees)->orderByDesc('periode')->limit(24)->get()
            ->map(fn ($b) => ['id' => $b->id, 'periode' => $b->periode, 'brut' => $b->donnees['totaux']['brut'], 'net' => $b->donnees['totaux']['net']]);
    }
}
