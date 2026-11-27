<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AcademicProduct;
use App\Services\AcademicProductFileService;
use App\Services\PublicationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PublicationController extends Controller
{
    public function history(Request $request, AcademicProduct $product, PublicationService $service)
    {
        return response()->json(['data' => $service->history($request->user(), $product)]);
    }

    public function authorize(Request $request, AcademicProduct $product, PublicationService $service)
    {
        $data = $request->validate(['accepted' => ['required', 'accepted'], 'declaration_version' => ['required', 'in:'.config('publication.declaration_version')], 'access_mode' => ['required', 'in:public,restricted'], 'release_id' => ['nullable', 'integer']]);
        $service->authorize($request->user(), $product, $data);

        return response()->json(['message' => 'Declaración registrada.']);
    }

    public function create(Request $request, AcademicProduct $product, PublicationService $service)
    {
        return response()->json(['data' => $service->createCandidate($request->user(), $product)], 201);
    }

    public function update(Request $request, AcademicProduct $product, int $release, PublicationService $service)
    {
        $data = $request->validate($this->metadataRules());
        abort_if($data === [], 422, 'Indique los metadatos que desea modificar.');

        return response()->json(['data' => $service->editCandidate($request->user(), $product, $release, $data)]);
    }

    public function upload(Request $request, AcademicProduct $product, int $release, PublicationService $service, AcademicProductFileService $files)
    {
        $service->assertAccess($request->user(), $product);
        $data = $request->validate(['file' => ['required', 'file', 'mimes:pdf,doc,docx', 'max:'.config('academic.files.max_kilobytes', 20480)]]);

        return response()->json(['data' => $files->upload($request->user(), $product, $data['file'], false, $release)], 201);
    }

    public function transition(Request $request, AcademicProduct $product, int $release, string $action, PublicationService $service)
    {
        $data = $request->validate(['note' => [in_array($action, ['observe', 'reject'], true) ? 'required' : 'nullable', 'string', 'max:3000']]);

        return response()->json(['data' => $service->transition($request->user(), $product, $release, $action, $data['note'] ?? null)]);
    }

    public function reviewCandidate(Request $request, AcademicProduct $product, int $release, string $action, PublicationService $service): JsonResponse
    {
        $data = $request->validate(['note' => [in_array($action, ['observe', 'reject'], true) ? 'required' : 'nullable', 'string', 'max:3000']]);
        $reviewed = $service->reviewCandidate($request->user(), $product, $release, $action, $data['note'] ?? null);

        return response()->json(['data' => $reviewed->only(['id', 'status'])]);
    }

    public function publishCandidate(Request $request, AcademicProduct $product, int $release, PublicationService $service): JsonResponse
    {
        $published = $service->publishCandidate($request->user(), $product, $release);

        return response()->json(['data' => $published->only(['id', 'status'])]);
    }

    public function requestChange(Request $request, AcademicProduct $product, PublicationService $service)
    {
        $data = $request->validate([
            'kind' => ['required', 'in:correction,withdrawal'], 'release_id' => ['required', 'integer'], 'revision' => ['required', 'integer', 'min:0'],
            'reason' => ['required', 'string', 'max:3000'],
            'proposed' => ['required_if:kind,correction', 'prohibited_if:kind,withdrawal', 'array:title,summary,keywords,career_unit,production_year,authors', 'min:1'],
            ...collect($this->metadataRules(true))->mapWithKeys(fn ($rules, $field) => ['proposed.'.$field => $rules])->all(),
        ]);

        return response()->json(['data' => $service->requestChange($request->user(), $product, $data)], 201);
    }

    public function decide(Request $request, AcademicProduct $product, int $changeRequest, PublicationService $service)
    {
        $data = $request->validate(['approve' => ['required', 'boolean'], 'reason' => ['required', 'string', 'max:3000']]);

        return response()->json(['data' => $service->decide($request->user(), $product, $changeRequest, $data['approve'], trim($data['reason']))]);
    }

    public function withdraw(Request $request, AcademicProduct $product, PublicationService $service)
    {
        $data = $request->validate(['confirmed' => ['required', 'accepted'], 'reason' => ['required', 'string', 'max:3000']]);
        $service->withdraw($request->user(), $product, trim($data['reason']));

        return response()->json(['message' => 'Publicación retirada. Los registros y archivos se conservan.']);
    }

    private function metadataRules(bool $correction = false): array
    {
        $rules = [
            'title' => ['sometimes', 'required', 'string', 'max:255'], 'summary' => ['sometimes', 'required', 'string', 'max:5000'],
            'career_unit' => ['sometimes', 'required', 'string', 'max:200'], 'production_year' => ['sometimes', 'required', 'integer', 'min:1900', 'max:'.now(config('app.display_timezone'))->year],
            'authors' => ['sometimes', 'required', 'array', 'min:1', 'max:20'], 'authors.*' => ['required', 'string', 'max:200', 'distinct:ignore_case'],
            'keywords' => ['sometimes', 'required', 'array', 'min:1', 'max:30'], 'keywords.*' => ['required', 'string', 'max:80', 'distinct:ignore_case'],
        ];
        if (! $correction) {
            foreach (['product_type_id' => 'product_types', 'research_line_id' => 'research_lines', 'subject_area_id' => 'subject_areas'] as $field => $table) {
                $rules[$field] = ['sometimes', 'required', 'integer', 'exists:'.$table.',id'];
            }
        }

        return $rules;
    }
}
