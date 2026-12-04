<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\JournalAudit;
use Illuminate\Http\Request;

class AuditController extends Controller
{
    public function index(Request $r)
    {
        $q = JournalAudit::query()->orderByDesc('id');
        foreach (['action', 'table_cible', 'cible_id', 'utilisateur_id'] as $f) {
            if ($r->filled($f)) {
                $q->where($f, $r->input($f));
            }
        }
        if ($r->filled('du')) {
            $q->where('created_at', '>=', $r->date('du'));
        }
        if ($r->filled('au')) {
            $q->where('created_at', '<=', $r->date('au')->endOfDay());
        }
        return $q->paginate(100);
    }
}
