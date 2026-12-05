<?php

namespace App\Http\Controllers\Api;

use App\Acces\Droits;
use App\Acces\Modules;
use App\Acces\Perimetre;
use App\Http\Controllers\Controller;
use App\Models\Conge;
use App\Models\Contrat;
use App\Models\Demande;
use App\Models\Document;
use App\Models\Emploi;
use App\Models\Employe;
use App\Models\Entreprise;
use App\Models\FeuilleTemps;
use App\Models\Notification;
use App\Models\Pointage;
use App\Models\UniteOrg;
use App\Services\Soldes;
use App\Services\Workflow;
use App\Support\Calendrier;
use App\Support\EntrepriseContext;
use App\Support\Pdf;
use Illuminate\Http\Request;

/** Espace employé (self-service) et espace manager (son équipe). */
class EspaceController extends Controller
{
    public function espace(Request $r)
    {
        $u = $r->user();
        abort_unless($u->employe_id, 422, 'aucun_employe_lie');
        $e = Employe::findOrFail($u->employe_id);
        $lundi = Calendrier::lundi();
        $feuille = FeuilleTemps::where('employe_id', $e->id)->whereDate('semaine', $lundi->toDateString())->first();
        $manager = $e->manager_id ? Employe::withTrashed()->find($e->manager_id, ['id', 'nom', 'prenoms']) : null;
        return [
            'employe' => $e->only(['id', 'matricule', 'nom', 'prenoms', 'date_embauche', 'email', 'telephone']) + [
                'emploi' => $e->emploi_id ? Emploi::find($e->emploi_id)?->intitule : null,
                'unite' => $e->unite_org_id ? UniteOrg::find($e->unite_org_id)?->libelle : null,
                'manager' => $manager ? trim($manager->prenoms.' '.$manager->nom) : null,
            ],
            'solde' => Soldes::pour($e),
            'prochains_conges' => Conge::where('employe_id', $e->id)->whereIn('statut', ['valide', 'en_attente'])
                ->where('date_fin', '>=', now()->toDateString())->orderBy('date_debut')->limit(5)->get(['id', 'type', 'date_debut', 'date_fin', 'nb_jours', 'statut']),
            'demandes_en_cours' => Demande::where('employe_id', $e->id)->where('statut', 'en_attente')->count(),
            'feuille' => ['semaine' => $lundi->toDateString(), 'statut' => $feuille?->statut ?? 'nouvelle', 'total' => $feuille?->total ?? 0],
            'pointage' => Pointage::where('employe_id', $e->id)->whereDate('jour', now()->toDateString())->first(['arrivee', 'depart']),
            'documents' => Document::where('employe_id', $e->id)->where('dossier', '!=', 'medical')->orderByDesc('created_at')->limit(4)->get(['id', 'nom', 'dossier', 'created_at']),
            'planning' => $this->planning($e),
            'notifications' => Notification::where('utilisateur_id', $u->id)->whereNull('lue_le')->count(),
        ];
    }

    /** Les 14 prochains jours : horaires affectés et congés. */
    private function planning(Employe $e): array
    {
        $auj = now()->toDateString();
        $fin = now()->addDays(13)->toDateString();
        $h = config('temps.horaires');
        $l = \App\Models\Affectation::where('employe_id', $e->id)->whereBetween('jour', [$auj, $fin])->orderBy('jour')->get()
            ->filter(fn ($a) => $a->horaire !== 'repos')
            ->map(fn ($a) => ['jour' => $a->jour->toDateString(), 'horaire' => $a->horaire,
                'debut' => $a->debut ? substr($a->debut, 0, 5) : $h[$a->horaire][0] ?? null, 'fin' => $a->fin ? substr($a->fin, 0, 5) : $h[$a->horaire][1] ?? null])->values()->all();
        foreach (Conge::where('employe_id', $e->id)->where('statut', 'valide')->where('date_fin', '>=', $auj)->where('date_debut', '<=', $fin)->get() as $c) {
            $l[] = ['jour' => max($auj, $c->date_debut->toDateString()), 'conge' => $c->type, 'jusqu_au' => $c->date_fin->toDateString()];
        }
        usort($l, fn ($a, $b) => strcmp($a['jour'], $b['jour']));
        return array_slice($l, 0, 6);
    }

    public function equipe(Request $r)
    {
        $u = $r->user();
        $ids = Perimetre::employeIds($u, Modules::CONGES);
        $q = Employe::query()->where('statut', '!=', 'sorti')->where('id', '!=', $u->employe_id)
            ->when($ids !== null, fn ($q) => $q->whereIn('id', $ids))->orderBy('nom')->limit(200);
        $emps = $q->get(['id', 'matricule', 'nom', 'prenoms', 'emploi_id', 'unite_org_id']);
        $eIds = $emps->pluck('id');
        $auj = now()->toDateString();
        $fin = now()->addDays(13)->toDateString();
        $absences = Conge::whereIn('employe_id', $eIds)->where('statut', 'valide')
            ->where('date_debut', '<=', $fin)->where('date_fin', '>=', $auj)->orderBy('date_debut')->get(['id', 'employe_id', 'type', 'date_debut', 'date_fin', 'nb_jours']);
        $emplois = Emploi::whereIn('id', $emps->pluck('emploi_id')->filter())->pluck('intitule', 'id');
        $lundi = Calendrier::lundi()->toDateString();
        $feuilles = FeuilleTemps::whereIn('employe_id', $eIds)->whereDate('semaine', $lundi)->get(['employe_id', 'statut', 'total'])->keyBy('employe_id');
        $aValider = Demande::where('statut', 'en_attente')->get()->filter(fn ($d) => Workflow::peutAgir($u, $d))->count();
        $echeances = Contrat::whereIn('employe_id', $eIds)->where('statut', 'actif')
            ->where(fn ($w) => $w->whereBetween('date_fin', [$auj, now()->addDays(60)->toDateString()])->orWhereBetween('fin_essai', [$auj, now()->addDays(30)->toDateString()]))
            ->get(['id', 'employe_id', 'type', 'date_fin', 'fin_essai']);
        $noms = $emps->mapWithKeys(fn ($e) => [$e->id => trim($e->prenoms.' '.$e->nom)]);
        return [
            'membres' => $emps->map(fn ($e) => $e->only(['id', 'matricule', 'nom', 'prenoms']) + [
                'emploi' => $emplois[$e->emploi_id] ?? null,
                'absent' => $absences->contains(fn ($c) => $c->employe_id === $e->id && $c->date_debut->toDateString() <= $auj),
                'feuille' => $feuilles[$e->id]->statut ?? 'nouvelle',
                'solde' => Soldes::pour($e)['solde'],
            ])->values(),
            'absences' => $absences->map(fn ($c) => $c->only(['id', 'type', 'date_debut', 'date_fin', 'nb_jours']) + ['employe' => $noms[$c->employe_id] ?? null]),
            'a_valider' => $aValider,
            'echeances' => $echeances->map(fn ($c) => $c->only(['id', 'type', 'date_fin', 'fin_essai']) + ['employe' => $noms[$c->employe_id] ?? null, 'employe_id' => $c->employe_id])->values(),
            'stats' => [
                'effectif' => $emps->count(),
                'absents' => $absences->filter(fn ($c) => $c->date_debut->toDateString() <= $auj)->pluck('employe_id')->unique()->count(),
                'feuilles_soumises' => $feuilles->where('statut', 'soumise')->count(),
            ],
        ];
    }

    /** Attestation de travail en PDF : pour soi, ou pour un employé si droit d'écriture sur les employés. */
    public function attestation(Request $r)
    {
        $u = $r->user();
        $id = $r->input('employe_id') ?: $u->employe_id;
        abort_unless($id, 422, 'aucun_employe_lie');
        if ($id !== $u->employe_id) {
            abort_unless(Droits::peut($u, Modules::EMPLOYES, 'ecriture'), 403, 'droit_insuffisant');
            $ids = Perimetre::employeIds($u, Modules::EMPLOYES);
            abort_if($ids !== null && ! in_array($id, $ids, true), 404);
        }
        $e = Employe::findOrFail($id);
        $ent = Entreprise::findOrFail(EntrepriseContext::id());
        $langue = in_array($r->input('langue'), ['fr', 'en', 'es'], true) ? $r->input('langue') : ($u->langue ?: $ent->langue_defaut ?: 'fr');
        $contrat = Contrat::where('employe_id', $e->id)->orderByDesc('date_debut')->first();
        $emploi = $contrat?->emploi_id ? Emploi::find($contrat->emploi_id)?->intitule : ($e->emploi_id ? Emploi::find($e->emploi_id)?->intitule : null);
        if (is_array($emploi)) {
            $emploi = $emploi[$langue] ?? $emploi['fr'] ?? (reset($emploi) ?: null);
        }
        $nom = trim(($e->prenoms ?? '').' '.mb_strtoupper($e->nom));
        $date = fn ($d) => $d ? \Carbon\Carbon::parse($d)->locale($langue)->isoFormat('LL') : '-';
        $actif = $e->statut !== 'sorti';
        $T = self::TEXTES[$langue];
        $corps = strtr($actif ? $T['actif'] : $T['sorti'], [
            ':ent' => $ent->raison_sociale, ':nom' => $nom, ':mat' => $e->matricule, ':debut' => $date($e->date_embauche),
            ':fin' => $date($e->date_sortie), ':emploi' => $emploi ?: '-', ':contrat' => $contrat?->type ?? '-',
        ]);

        $pdf = (new Pdf)->page();
        $pdf->rect(0, 0, Pdf::L, 6, [0.12, 0.23, 0.42]);
        $pdf->texte(56, 64, $ent->raison_sociale, 15, true, 'g', [0.12, 0.23, 0.42]);
        $y = 82;
        foreach (array_filter([$ent->adresse, $ent->n_contribuable ? 'NIU : '.$ent->n_contribuable : null]) as $l) {
            $pdf->texte(56, $y, $l, 9, false, 'g', [0.4, 0.43, 0.5]);
            $y += 13;
        }
        $pdf->trait(56, 120, Pdf::L - 56, 120);
        $pdf->texte(Pdf::L / 2, 175, $T['titre'], 18, true, 'c');
        $pdf->texte(Pdf::L / 2, 196, 'N° '.strtoupper(substr(str_replace('-', '', $e->id), -8)).'-'.now()->format('Ymd'), 9, false, 'c', [0.4, 0.43, 0.5]);
        $y = $pdf->paragraphe(56, 250, Pdf::L - 112, $corps, 11, 1.7);
        $y = $pdf->paragraphe(56, $y + 10, Pdf::L - 112, $T['foi'], 11, 1.7);
        $pdf->texte(Pdf::L - 56, $y + 30, strtr($T['fait'], [':date' => $date(now())]), 11, false, 'd');
        $pdf->texte(Pdf::L - 56, $y + 52, $T['signature'], 11, true, 'd');
        $pdf->trait(56, Pdf::H - 60, Pdf::L - 56, Pdf::H - 60);
        $pdf->texte(Pdf::L / 2, Pdf::H - 44, $T['pied'], 8, false, 'c', [0.5, 0.53, 0.6]);

        \App\Models\JournalAudit::enregistrer('attestation', $e);
        return response($pdf->sortie(), 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'inline; filename="attestation-'.$e->matricule.'.pdf"',
        ]);
    }

    private const TEXTES = [
        'fr' => [
            'titre' => 'ATTESTATION DE TRAVAIL',
            'actif' => "Nous soussignés, :ent, attestons que :nom, matricule :mat, est employé(e) au sein de notre entreprise depuis le :debut, en qualité de :emploi, sous contrat :contrat.",
            'sorti' => "Nous soussignés, :ent, attestons que :nom, matricule :mat, a été employé(e) au sein de notre entreprise du :debut au :fin, en qualité de :emploi.",
            'foi' => 'En foi de quoi, la présente attestation lui est délivrée pour servir et valoir ce que de droit.',
            'fait' => 'Fait le :date', 'signature' => 'La Direction des Ressources Humaines',
            'pied' => 'Document généré par RH Soft. Toute rature ou surcharge le rend nul.',
        ],
        'en' => [
            'titre' => 'EMPLOYMENT CERTIFICATE',
            'actif' => 'We, the undersigned, :ent, certify that :nom, employee number :mat, has been employed by our company since :debut as :emploi, under a :contrat contract.',
            'sorti' => 'We, the undersigned, :ent, certify that :nom, employee number :mat, was employed by our company from :debut to :fin as :emploi.',
            'foi' => 'This certificate is issued for whatever legal purpose it may serve.',
            'fait' => 'Issued on :date', 'signature' => 'Human Resources Department',
            'pied' => 'Document generated by RH Soft. Any alteration renders it void.',
        ],
        'es' => [
            'titre' => 'CERTIFICADO DE TRABAJO',
            'actif' => 'Los abajo firmantes, :ent, certificamos que :nom, matrícula :mat, trabaja en nuestra empresa desde el :debut, como :emploi, con contrato :contrat.',
            'sorti' => 'Los abajo firmantes, :ent, certificamos que :nom, matrícula :mat, trabajó en nuestra empresa del :debut al :fin, como :emploi.',
            'foi' => 'Se expide el presente certificado a petición del interesado para los fines que estime oportunos.',
            'fait' => 'Emitido el :date', 'signature' => 'Dirección de Recursos Humanos',
            'pied' => 'Documento generado por RH Soft. Cualquier tachadura lo invalida.',
        ],
    ];
}
