<?php

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        // Derrière le CDN de l'hébergeur : sans cela, tous les clients auraient la même adresse IP
        // (limite de connexions partagée, IP fausse dans le journal d'audit).
        $middleware->trustProxies(at: '*');
        $middleware->alias([
            'contexte.entreprise' => \App\Http\Middleware\ContexteEntreprise::class,
            'jeton.complet' => \App\Http\Middleware\JetonComplet::class,
            'droit' => \App\Http\Middleware\DroitModule::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        // Refus métier attendus (mauvais mot de passe, compte bloqué…) : renvoyés au client, pas des erreurs à journaliser.
        $exceptions->dontReport(\App\Acces\ErreurConnexion::class);
        $exceptions->render(fn (\App\Acces\ErreurConnexion $e) => response()->json(['erreur' => $e->codeErreur], $e->statut));
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
