<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\BackupRun;
use App\Services\BackupService;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class BackupController extends Controller
{
    public function confirmPassword(Request $request)
    {
        $data = $request->validate(['password' => ['required', 'string', 'max:1024']]);
        if (! Hash::check($data['password'], $request->user()->password)) {
            throw ValidationException::withMessages(['password' => 'La contraseña no es correcta.']);
        }
        abort_unless($request->hasSession(), 409, 'Se requiere una sesión institucional.');
        $request->session()->put(['governance_actor' => $request->user()->id, 'governance_confirmed_at' => now()->timestamp]);

        return response()->json(['message' => 'Contraseña confirmada durante cinco minutos.']);
    }

    public function index(Request $request)
    {
        $data = $request->validate(['page' => ['sometimes', 'integer', 'between:1,100000']]);

        return response()->json(['data' => BackupRun::query()->orderByDesc('created_at')->paginate(20), 'recovery_enabled' => config('governance.recovery_enabled'), 'retention_days' => config('governance.backup_retention_days')]);
    }

    public function history(Request $request, BackupRun $backup)
    {
        $request->validate(['page' => ['sometimes', 'integer', 'between:1,100000']]);

        $events = DB::table('backup_events')->leftJoin('users', 'users.id', '=', 'backup_events.actor_id')
            ->where('backup_events.backup_id', $backup->id)->orderByDesc('backup_events.id')
            ->paginate(20, ['backup_events.*', 'users.name as actor_current_name'])
            ->through(function (object $event): object {
                $event->created_at = Carbon::parse($event->created_at, 'UTC')->toISOString();

                return $event;
            });

        return response()->json(['data' => $events]);
    }

    public function create(Request $request, BackupService $service)
    {
        abort_unless($request->all() === [], 422, 'La creación no admite rutas, archivos ni parámetros externos.');

        return response()->json(['data' => $service->create($request->user())], 201);
    }

    public function restore(Request $request, BackupRun $backup, BackupService $service)
    {
        abort_unless(array_diff(array_keys($request->all()), ['confirmation']) === [], 422, 'La recuperación solo admite la confirmación de una copia conocida.');
        $request->validate(['confirmation' => ['required', 'in:RECUPERAR '.$backup->id]]);

        return response()->json(['data' => $service->restore($request->user(), $backup)]);
    }

    public function download(Request $request, BackupRun $backup, BackupService $service)
    {
        return $service->download($request->user(), $backup);
    }
}
