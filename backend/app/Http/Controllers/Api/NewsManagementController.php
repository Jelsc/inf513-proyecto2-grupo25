<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\News;
use App\Services\NewsService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class NewsManagementController extends Controller
{
    public function index(NewsService $news): JsonResponse
    {
        return response()->json(['data' => $news->listForAdministration()]);
    }

    public function store(Request $request, NewsService $news): JsonResponse
    {
        $data = $request->validate([
            'title' => ['required', 'string', 'max:180'],
            'summary' => ['required', 'string', 'max:300'],
            'body' => ['required', 'string', 'max:50000'],
            ...$this->compositionRules(),
        ], $this->messages(), $this->attributes());

        return response()->json(['data' => $news->create($data, $request->user()->id)], 201);
    }

    public function update(Request $request, News $newsItem, NewsService $news): JsonResponse
    {
        $data = $request->validate([
            'title' => ['sometimes', 'required', 'string', 'max:180'],
            'summary' => ['sometimes', 'required', 'string', 'max:300'],
            'body' => ['sometimes', 'required', 'string', 'max:50000'],
            ...$this->compositionRules(),
        ], $this->messages(), $this->attributes());

        return response()->json(['data' => $news->update($newsItem, $data, $request->user()->id)]);
    }

    public function publish(News $newsItem, NewsService $news): JsonResponse
    {
        return response()->json(['data' => $news->publish($newsItem)]);
    }

    private function compositionRules(): array
    {
        return [
            'composition' => ['sometimes', 'required', 'array:version,blocks'],
            'composition.version' => ['required_with:composition', 'integer', 'in:1'],
            'composition.blocks' => ['required_with:composition', 'array', 'list', 'min:1', 'max:50'],
            'composition.blocks.*' => ['required', 'array:type,text,photo_id,caption,alt_text'],
            'composition.blocks.*.type' => ['required', 'in:text,photo'],
            'composition.blocks.*.text' => ['nullable', 'string', 'max:50000'],
            'composition.blocks.*.photo_id' => ['nullable', 'uuid'],
            'composition.blocks.*.caption' => ['nullable', 'string', 'max:500'],
            'composition.blocks.*.alt_text' => ['nullable', 'string', 'max:200'],
            'cover_photo_id' => ['exclude_without:composition', 'present', 'nullable', 'uuid'],
            'edit_token' => ['exclude_without:composition', 'present', 'nullable', 'uuid'],
        ];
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
        return ['title' => 'título', 'summary' => 'resumen', 'body' => 'contenido'];
    }
}
