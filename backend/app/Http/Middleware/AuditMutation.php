<?php

namespace App\Http\Middleware;

use App\Services\ActionAuditService;
use Closure;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

class AuditMutation
{
    public function handle(Request $request, Closure $next)
    {
        $sensitiveRead = str_ends_with($request->path(), '.csv');
        $skip = $request->isMethod('GET') && ! $sensitiveRead;
        // Backup service manages its own consistency transaction and durable failure history.
        if ($request->is('api/admin/backups*') && ! $request->isMethod('GET')) {
            try {
                $response = $next($request);
                if ($response->getStatusCode() >= 400) {
                    app(ActionAuditService::class)->record($request->method().' '.($request->route()?->uri() ?? 'backup'), 'backup_endpoint', null, 'failed', after: ['http_status' => $response->getStatusCode()]);
                }

                return $response;
            } catch (Throwable $exception) {
                app(ActionAuditService::class)->record('backup.request', 'backup_endpoint', null, 'failed');
                throw $exception;
            }
        }
        if ($skip || $request->is('api/login', 'api/logout', 'api/forgot-password', 'api/reset-password', 'api/metrics/*', 'sanctum/*')) {
            return $next($request);
        }
        $audit = app(ActionAuditService::class);
        $audit->correlation = Str::isUuid($request->header('X-Correlation-ID', '')) ? $request->header('X-Correlation-ID') : (string) Str::uuid();
        $action = $request->method().' '.($request->route()?->uri() ?? 'unknown');
        try {
            return DB::transaction(function () use ($audit, $action, $request, $next) {
                DB::table('operation_locks')->where('name', 'application-writes')->lockForUpdate()->first();
                $audit->capturing = true;
                $response = $next($request);
                // Laravel may render downstream exceptions to a response inside the pipeline.
                if ($response->getStatusCode() >= 400) {
                    throw new HttpResponseException($response);
                }
                $target = collect($request->route()?->parameters() ?? [])->first(fn ($value) => $value instanceof Model);
                $audit->record($action, $target?->getTable() ?? 'endpoint', $target?->getKey());

                $response->headers->set('X-Correlation-ID', $audit->correlation);

                return $response;
            });
        } catch (Throwable $exception) {
            $status = $exception instanceof HttpResponseException ? $exception->getResponse()->getStatusCode() : (method_exists($exception, 'getStatusCode') ? $exception->getStatusCode() : 500);
            $audit->record($action, 'endpoint', null, 'failed', after: ['http_status' => $status]);
            throw $exception;
        } finally {
            $audit->capturing = false;
        }
    }
}
