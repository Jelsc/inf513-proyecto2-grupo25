<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ExtensionRecord;
use App\Models\ResearchProject;
use App\Services\AcademicProductOriginService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

class AcademicProductOriginController extends Controller
{
    public function __construct(private readonly AcademicProductOriginService $origins) {}

    public function research(Request $request, ResearchProject $project, ?string $origin = null): JsonResponse|Response
    {
        return $this->ownerAction($request, $project, $origin);
    }

    public function extension(Request $request, ExtensionRecord $record, ?string $origin = null): JsonResponse|Response
    {
        return $this->ownerAction($request, $record, $origin);
    }

    public function reviewQueue(Request $request): JsonResponse
    {
        $request->validate(['page' => ['sometimes', 'integer', 'min:1', 'max:100000']]);
        $page = $this->origins->reviewQueue($request->user());

        return response()->json(['data' => [
            'items' => $page->items(),
            'last_page' => $page->lastPage(),
        ]])->header('Cache-Control', 'private, no-store');
    }

    public function decide(Request $request, string $origin): Response
    {
        $data = $request->validate(['decision' => ['required', 'in:approved,rejected']]);
        $this->origins->decide($request->user(), $origin, $data['decision']);

        return response()->noContent();
    }

    private function ownerAction(Request $request, ResearchProject|ExtensionRecord $source, ?string $origin): JsonResponse|Response
    {
        $actor = $request->user();
        abort_unless($source->owner_id === $actor->id, 403);

        if ($request->isMethod('GET') || $request->isMethod('HEAD')) {
            return response()->json(['data' => $this->origins->forOwner($actor, $source)])->header('Cache-Control', 'private, no-store');
        }

        if ($origin !== null) {
            $this->origins->revoke($actor, $source, $origin);

            return response()->noContent();
        }

        $data = $request->validate([
            'product_id' => ['required', 'integer', 'min:1'],
            'name' => ['required', 'string', 'max:255'],
            'summary' => ['required', 'string', 'max:500'],
        ], [
            'required' => 'Completá el campo :attribute.',
            'max' => 'El campo :attribute no puede superar :max caracteres.',
        ], ['product_id' => 'producto', 'name' => 'nombre para difusión', 'summary' => 'resumen para difusión']);
        $this->origins->submit($actor, $source, $data);

        return response()->json(['message' => 'El origen quedó pendiente de revisión.'], 201);
    }
}
