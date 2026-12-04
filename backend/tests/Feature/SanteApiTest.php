<?php

namespace Tests\Feature;

use Tests\TestCase;

class SanteApiTest extends TestCase
{
    public function test_l_api_repond(): void
    {
        $this->getJson('/api/v1/health')->assertOk()->assertJson(['statut' => 'ok']);
    }
}
