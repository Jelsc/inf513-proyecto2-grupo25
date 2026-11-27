<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\News;
use App\Services\NewsPhotoService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class NewsPhotoController extends Controller
{
    public function store(Request $request, News $newsItem, NewsPhotoService $photos): JsonResponse
    {
        $data = $request->validate([
            'photo' => ['required', 'file', 'max:5120'],
            'alt_text' => ['nullable', 'string', 'max:200'],
            'pending' => ['sometimes', 'boolean'],
        ], [
            'photo.required' => 'Seleccioná una foto.',
            'photo.file' => 'No se pudo recibir el archivo de la foto.',
            'photo.uploaded' => 'No se pudo recibir el archivo de la foto.',
            'photo.max' => 'La foto no puede superar los 5 MB.',
            'alt_text.max' => 'La descripción no puede superar los 200 caracteres.',
        ]);

        $owner = ($data['pending'] ?? false) ? $request->user()->id : null;

        $photo = $photos->attach($newsItem, $data['photo'], $data['alt_text'] ?? null, $owner);
        $payload = ['data' => $photo];
        if ($owner !== null) {
            $payload['pending'] = $photo->pending_owner_id !== null;
        }

        return response()->json($payload, 201);
    }

    public function show(Request $request, News $newsItem, string $photoId, NewsPhotoService $photos): BinaryFileResponse
    {
        return $photos->adminPhoto($newsItem, $photoId, $request->user()->id);
    }

    public function showPublished(string $slug, string $photoId, NewsPhotoService $photos): BinaryFileResponse
    {
        return $photos->publishedPhoto($slug, $photoId);
    }

    public function destroy(Request $request, News $newsItem, string $photoId, NewsPhotoService $photos): Response
    {
        $photos->remove($newsItem, $photoId, $request->user()->id, $request->boolean('pending'));

        return response()->noContent();
    }
}
