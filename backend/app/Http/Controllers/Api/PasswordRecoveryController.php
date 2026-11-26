<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\PasswordRecoveryService;
use Illuminate\Http\Request;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;

class PasswordRecoveryController extends Controller
{
    public function request(Request $request, PasswordRecoveryService $recovery)
    {
        $data = $request->validate(['email' => ['required', 'email', 'max:255']]);
        $recovery->request($data['email']);

        return response()->json(['message' => 'Si la cuenta está habilitada, recibirá instrucciones para restablecer la contraseña.']);
    }

    public function reset(Request $request, PasswordRecoveryService $recovery)
    {
        $data = $request->validate([
            'email' => ['required', 'email', 'max:255'],
            'token' => ['required', 'string', 'max:255'],
            'password' => ['required', 'confirmed', Password::min(12)->mixedCase()->numbers()->symbols()],
        ]);
        $data['password_confirmation'] = $request->input('password_confirmation');
        if (! $recovery->reset($data)) {
            throw ValidationException::withMessages(['token' => 'El enlace no es válido o ha vencido. Solicite uno nuevo.']);
        }

        return response()->json(['message' => 'Contraseña actualizada. Inicie sesión nuevamente.']);
    }
}
