<?php

namespace App\Services;

use App\Models\News;
use App\Models\NewsPhoto;
use Illuminate\Filesystem\FilesystemAdapter;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Throwable;

class NewsPhotoService
{
    public function __construct(private readonly NewsPhotoValidator $validator) {}

    public function attach(News $news, UploadedFile $file, ?string $altText): NewsPhoto
    {
        $mime = $this->validator->validate($file);
        $hash = hash_file('sha256', $file->getPathname());
        abort_if($hash === false, 422, 'No se pudo leer la foto. Volvé a seleccionarla.');

        return DB::transaction(function () use ($news, $file, $altText, $mime, $hash) {
            $item = News::query()->lockForUpdate()->findOrFail($news->id);
            $existing = $item->photos()->where('sha256', $hash)->first();
            if ($existing !== null) {
                return $existing;
            }
            if ($item->photos()->count() >= 5) {
                throw ValidationException::withMessages(['photo' => 'Podés adjuntar hasta 5 fotos por noticia.']);
            }

            $photo = $item->photos()->create(['mime_type' => $mime, 'alt_text' => $altText, 'sha256' => $hash]);
            DB::afterRollBack(fn () => $this->deleteFile($photo->id));
            abort_unless($this->disk()->putFileAs('', $file, $photo->id), 500);

            return $photo;
        });
    }

    public function remove(News $news, string $id): void
    {
        DB::transaction(function () use ($news, $id) {
            $item = News::query()->lockForUpdate()->findOrFail($news->id);
            $item->photos()->whereKey($id)->firstOrFail()->delete();
            DB::afterCommit(fn () => $this->deleteFile($id));
        });
    }

    public function adminPhoto(News $news, string $id): BinaryFileResponse
    {
        return $this->response($news->photos()->whereKey($id)->firstOrFail());
    }

    public function publishedPhoto(string $slug, string $id): BinaryFileResponse
    {
        $parent = News::query()->select('id')->where('status', 'published')->where('slug', $slug);
        $photo = NewsPhoto::query()->whereIn('news_id', $parent)->findOrFail($id);

        return $this->response($photo);
    }

    private function response(NewsPhoto $photo): BinaryFileResponse
    {
        $path = $this->disk()->path($photo->id);
        abort_unless(is_file($path), 404);

        $response = response()->file($path, [
            'Content-Type' => $photo->mime_type,
            'Content-Disposition' => 'inline',
            'X-Content-Type-Options' => 'nosniff',
        ]);
        $response->headers->set('Cache-Control', 'private, no-store');

        return $response;
    }

    private function disk(): FilesystemAdapter
    {
        return Storage::disk('news_photos');
    }

    private function deleteFile(string $id): void
    {
        try {
            $this->disk()->delete($id);
        } catch (Throwable $error) {
            report($error);
        }
    }
}
