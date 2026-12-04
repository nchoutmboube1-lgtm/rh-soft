<?php

namespace App\Acces;

use RuntimeException;

class ErreurConnexion extends RuntimeException
{
    public function __construct(public readonly string $codeErreur, public readonly int $statut)
    {
        parent::__construct($codeErreur);
    }
}
