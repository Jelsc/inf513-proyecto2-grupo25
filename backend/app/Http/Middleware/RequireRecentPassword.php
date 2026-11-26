<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

class RequireRecentPassword
{
    public function handle(Request $request, Closure $next)
    {
        abort_unless($request->hasSession() && $request->session()->get('governance_actor') === $request->user()->id && $request->session()->get('governance_confirmed_at', 0) >= now()->timestamp - 300, 423, 'Confirme su contraseña para continuar.');

        return $next($request);
    }
}
