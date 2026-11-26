<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\UserAccountService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class UserManagementController extends Controller
{
    public function index(Request $request, UserAccountService $accounts): JsonResponse
    {
        return response()->json(['data' => $accounts->list($request->user())]);
    }

    public function store(Request $request, UserAccountService $accounts): JsonResponse
    {
        $this->assertRequestedStaffRole($request, $accounts);
        $data = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:255', 'unique:users,email'],
            'password' => ['required', 'string', 'min:12'],
            'role' => ['required', Rule::in(UserAccountService::CREATABLE_ROLES)],
            'is_active' => ['sometimes', 'boolean'],
        ], $this->messages());
        $user = $accounts->create($request->user(), $data);

        return response()->json(['data' => $this->present($user)], 201);
    }

    public function update(Request $request, User $user, UserAccountService $accounts): JsonResponse
    {
        $accounts->assertTarget($request->user(), $user);
        $this->assertRequestedStaffRole($request, $accounts);
        $accounts->assertCredentialChange($request->user(), $request->all());
        $data = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'email' => ['sometimes', 'required', 'email', 'max:255', Rule::unique('users')->ignore($user->id)],
            'password' => ['sometimes', 'required', 'string', 'min:12'],
            'role' => ['sometimes', 'required', Rule::in(UserAccountService::CREATABLE_ROLES)],
            'is_active' => ['sometimes', 'boolean'],
        ], $this->messages());
        $updated = $accounts->update($request->user(), $user, $data);

        return response()->json(['data' => $this->present($updated)]);
    }

    private function assertRequestedStaffRole(Request $request, UserAccountService $accounts): void
    {
        if ($request->input('role') === User::STAFF_ROLE) {
            $accounts->assertRole($request->user(), User::STAFF_ROLE);
        }
    }

    private function present(User $user): array
    {
        return $user->only(['id', 'name', 'email', 'role', 'is_active', 'created_at']);
    }

    private function messages(): array
    {
        return [
            'required' => 'El campo :attribute es obligatorio.',
            'email' => 'Ingresá un correo electrónico válido.',
            'unique' => 'Ya existe una cuenta con ese correo electrónico.',
            'max' => 'El campo :attribute no puede superar :max caracteres.',
            'min' => 'La contraseña debe tener al menos :min caracteres.',
            'in' => 'Seleccioná un perfil válido.',
            'boolean' => 'El estado seleccionado no es válido.',
            'attributes' => ['name' => 'nombre', 'email' => 'correo electrónico', 'password' => 'contraseña', 'role' => 'perfil', 'is_active' => 'estado'],
        ];
    }
}
