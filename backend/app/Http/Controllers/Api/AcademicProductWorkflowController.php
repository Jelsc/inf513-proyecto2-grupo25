<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AcademicProduct;
use App\Repositories\PublicationRepository;
use App\Services\AcademicProductEditorialService;
use App\Services\AcademicProductFileService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AcademicProductWorkflowController extends Controller
{
    public function history(Request $request, AcademicProduct $product, AcademicProductEditorialService $editorial): JsonResponse
    {
        return response()->json(['data' => $editorial->history($request->user(), $product)]);
    }

    public function submit(Request $request, AcademicProduct $product, AcademicProductEditorialService $editorial): JsonResponse
    {
        return response()->json(['data' => $editorial->present($editorial->submit($request->user(), $product))]);
    }

    public function revise(Request $request, AcademicProduct $product, AcademicProductEditorialService $editorial): JsonResponse
    {
        return response()->json(['data' => $editorial->present($editorial->revise($request->user(), $product))]);
    }

    public function reviewQueue(Request $request, AcademicProductEditorialService $editorial): JsonResponse
    {
        $filters = $request->validate(['per_page' => ['sometimes', 'integer', 'min:1', 'max:50'], 'page' => ['sometimes', 'integer', 'min:1', 'max:100000']], [
            'integer' => 'El campo :attribute debe ser un número entero.',
            'min' => 'El campo :attribute debe ser al menos :min.',
            'max' => 'El campo :attribute no puede superar :max.',
        ], ['per_page' => 'resultados por página']);
        $actor = $request->user();
        $page = $editorial->reviewQueue($actor, (int) ($filters['per_page'] ?? 12));

        return response()->json([
            'data' => $page->getCollection()->map(fn (AcademicProduct $product) => $editorial->presentReview($actor, $product))->all(),
            'meta' => [
                'current_page' => $page->currentPage(),
                'last_page' => $page->lastPage(),
                'per_page' => $page->perPage(),
                'total' => $page->total(),
            ],
        ]);
    }

    public function reviewEvidence(Request $request, AcademicProduct $product, AcademicProductEditorialService $editorial, PublicationRepository $publications): JsonResponse
    {
        return response()->json(['data' => $editorial->reviewEvidence($request->user(), $product, $publications)])->header('Cache-Control', 'private, no-store');
    }

    public function reviewDownload(Request $request, AcademicProduct $product, int $fileId, AcademicProductEditorialService $editorial, AcademicProductFileService $files): StreamedResponse
    {
        return $editorial->downloadReviewEvidence($request->user(), $product, $fileId, $files);
    }

    public function observe(Request $request, AcademicProduct $product, AcademicProductEditorialService $editorial): JsonResponse
    {
        $data = $request->validate(['note' => ['required', 'string', 'max:3000']], $this->messages(), $this->attributes());

        return $this->decision($request, $editorial, $editorial->observe($request->user(), $product, $data['note']));
    }

    public function reject(Request $request, AcademicProduct $product, AcademicProductEditorialService $editorial): JsonResponse
    {
        $data = $request->validate(['note' => ['required', 'string', 'max:3000']], $this->messages(), $this->attributes());

        return $this->decision($request, $editorial, $editorial->reject($request->user(), $product, $data['note']));
    }

    public function approve(Request $request, AcademicProduct $product, AcademicProductEditorialService $editorial): JsonResponse
    {
        $data = $request->validate(['note' => ['sometimes', 'nullable', 'string', 'max:3000']], $this->messages(), $this->attributes());

        return $this->decision($request, $editorial, $editorial->approve($request->user(), $product, $data['note'] ?? null));
    }

    public function publish(Request $request, AcademicProduct $product, AcademicProductEditorialService $editorial): JsonResponse
    {
        return response()->json(['data' => $editorial->present($editorial->publish($request->user(), $product))]);
    }

    private function decision(Request $request, AcademicProductEditorialService $editorial, AcademicProduct $product): JsonResponse
    {
        return response()->json(['data' => $request->user()->isAdministrator() ? $editorial->present($product) : $product->only(['id', 'status'])]);
    }

    private function messages(): array
    {
        return [
            'required' => 'El campo :attribute es obligatorio.',
            'string' => 'El campo :attribute debe ser texto.',
            'max' => 'El campo :attribute no puede superar :max caracteres.',
        ];
    }

    private function attributes(): array
    {
        return ['note' => 'nota', 'per_page' => 'resultados por página'];
    }
}
