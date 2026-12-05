<?php

namespace App\Paie;

use RuntimeException;

class ErreurFormule extends RuntimeException
{
    public function __construct(public string $code_rubrique, public string $detail)
    {
        parent::__construct("formule_rubrique:$code_rubrique:$detail");
    }
}
