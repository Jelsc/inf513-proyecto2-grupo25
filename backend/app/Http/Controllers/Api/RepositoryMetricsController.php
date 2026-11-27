<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\RepositoryMetricEvent;
use App\Services\RepositoryMetricsService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class RepositoryMetricsController extends Controller
{
    public function pageVisitCount(Request $request, RepositoryMetricsService $metrics): JsonResponse
    {
        $data = $request->validate(['page' => ['required', 'string', 'max:160']]);

        return response()->json(['count' => $metrics->pageVisitCount($data['page'], $request->user())]);
    }

    public function pageVisit(Request $request, RepositoryMetricsService $metrics): JsonResponse
    {
        $data = $request->validate(['page' => ['required', 'string', 'max:160'], 'event_id' => ['required', 'uuid']]);

        return response()->json(['count' => $metrics->recordPageVisit($data['page'], $request->user(), $data['event_id'])]);
    }

    public function reports(Request $request, RepositoryMetricsService $metrics): JsonResponse
    {
        return response()->json(['data' => $metrics->reports($request->user())]);
    }

    public function loginEvents(): JsonResponse
    {
        $events = RepositoryMetricEvent::query()
            ->leftJoin('users', 'users.id', '=', 'repository_metric_events.user_id')
            ->where('event_type', 'login')->latest('repository_metric_events.created_at')
            ->paginate(30, ['repository_metric_events.*', 'users.name as user_current_name']);

        return response()->json(['data' => $events->through(fn (RepositoryMetricEvent $event) => [
            'id' => $event->id,
            'outcome' => $event->outcome,
            'source_ip' => $event->source_ip,
            'occurred_at' => $event->created_at?->toIso8601String(),
            'user_id' => $event->user_id,
            'user_current_name' => $event->user_current_name,
        ])]);
    }
}
