<?php

namespace App\Services;

use App\Models\News;
use App\Models\NewsPhoto;
use Illuminate\Filesystem\FilesystemAdapter;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Throwable;

class NewsPhotoService
{
    public function __construct(private readonly NewsPhotoValidator $validator) {}

    public function attach(News $news, UploadedFile $file, ?string $altText, ?int $pendingOwner = null): NewsPhoto
    {
        $mime = $this->validator->validate($file);
        $hash = hash_file('sha256', $file->getPathname());
        abort_if($hash === false, 422, 'No se pudo leer la foto. Volvé a seleccionarla.');

        return DB::transaction(function () use ($news, $file, $altText, $mime, $hash, $pendingOwner) {
            $item = News::query()->lockForUpdate()->findOrFail($news->id);
            $expired = $item->allPhotos()->whereNotNull('pending_owner_id')->where('created_at', '<=', now()->subDay())->get();
            foreach ($expired as $photo) {
                $this->deleteAfterCommit($photo);
            }
            $existing = $item->allPhotos()->where('sha256', $hash)->first();
            if ($existing !== null) {
                if ($existing->pending_owner_id !== null && (int) $existing->pending_owner_id !== $pendingOwner) {
                    throw ValidationException::withMessages(['photo' => 'La foto está reservada por otra edición de esta noticia.']);
                }

                return $existing;
            }
            $count = $pendingOwner === null ? $item->photos()->count() : $item->allPhotos()->whereNotNull('pending_owner_id')->count();
            if ($count >= 5) {
                throw ValidationException::withMessages(['photo' => 'Podés adjuntar hasta 5 fotos por noticia.']);
            }

            $photo = $item->allPhotos()->create(['mime_type' => $mime, 'alt_text' => $altText, 'sha256' => $hash, 'pending_owner_id' => $pendingOwner]);
            DB::afterRollBack(fn () => $this->deleteFile($photo->id));
            abort_unless($this->disk()->putFileAs('', $file, $photo->id), 500);

            if ($pendingOwner === null) {
                $changes = ['edit_token' => (string) Str::uuid()];
                if ($item->composition !== null) {
                    $composition = $item->composition;
                    if (count($composition['blocks']) >= 50) {
                        throw ValidationException::withMessages(['photo' => 'La noticia ya tiene el máximo de 50 bloques.']);
                    }
                    $composition['blocks'][] = ['type' => 'photo', 'photo_id' => $photo->id, 'caption' => null];
                    $changes['composition'] = $composition;
                    $changes['cover_photo_id'] = $item->cover_photo_id ?? $photo->id;
                }
                $item->update($changes);
            }

            return $photo;
        });
    }

    public function remove(News $news, string $id, ?int $actorId = null, bool $pendingOnly = false): void
    {
        DB::transaction(function () use ($news, $id, $actorId, $pendingOnly) {
            $item = News::query()->lockForUpdate()->findOrFail($news->id);
            $photo = $this->photoForEditor($item, $id, $actorId);
            abort_if($pendingOnly && $photo->pending_owner_id === null, 404);
            $this->deleteAfterCommit($photo);
            if ($photo->pending_owner_id === null) {
                $changes = ['edit_token' => (string) Str::uuid()];
                if ($item->composition !== null) {
                    $composition = $item->composition;
                    $composition['blocks'] = array_values(array_filter($composition['blocks'], fn (array $block) => ($block['photo_id'] ?? null) !== $photo->id));
                    $changes['composition'] = $composition;
                    if ($item->cover_photo_id === $photo->id) {
                        $changes['cover_photo_id'] = collect($composition['blocks'])->firstWhere('type', 'photo')['photo_id'] ?? null;
                    }
                }
                $item->update($changes);
            }
        });
    }

    public function deleteAfterCommit(NewsPhoto $photo): void
    {
        $photo->delete();
        DB::afterCommit(fn () => $this->deleteFile($photo->id));
    }

    public function adminPhoto(News $news, string $id, int $actorId): BinaryFileResponse
    {
        $photo = $this->photoForEditor($news, $id, $actorId);
        abort_if($photo->pending_owner_id !== null && $photo->created_at->lte(now()->subDay()), 404);

        return $this->response($photo);
    }

    public function publishedPhoto(string $slug, string $id): BinaryFileResponse
    {
        $parent = News::query()->select('id')->where('status', 'published')->where('slug', $slug);
        $photo = NewsPhoto::query()->whereNull('pending_owner_id')->whereIn('news_id', $parent)->findOrFail($id);

        return $this->response($photo);
    }

    private function photoForEditor(News $news, string $id, ?int $actorId): NewsPhoto
    {
        return $news->allPhotos()
            ->where(fn ($query) => $query->whereNull('pending_owner_id')->orWhere('pending_owner_id', $actorId))
            ->findOrFail($id);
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
