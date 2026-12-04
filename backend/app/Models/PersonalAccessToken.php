<?php

namespace App\Models;

use Laravel\Sanctum\PersonalAccessToken as Base;

/** Jetons Sanctum : le jeton porte un UUID, la table tokenable est en UUID. */
class PersonalAccessToken extends Base
{
}
