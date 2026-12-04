<?php

namespace App\Models;

use App\Models\Concerns\Audite;
use App\Models\Concerns\HasUuid;
use Illuminate\Database\Eloquent\Model;

class Permission extends Model
{
    use HasUuid, Audite;

    public $timestamps = false;
    protected $guarded = [];
}
