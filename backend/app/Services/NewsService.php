<?php

namespace App\Services;

use App\Models\News;
use App\Repositories\NewsRepository;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class NewsService
{
    public function __construct(private readonly NewsRepository $news, private readonly NewsPhotoService $photos) {}

    public function listForAdministration(): Collection
    {
        return $this->news->listForAdministration();
    }

    public function listPublished(?string $search = null): Collection
    {
        return $this->news->listPublished($search);
    }

    public function publishedBySlug(string $slug): ?News
    {
        return $this->news->findPublishedBySlug($slug);
    }

    public function create(array $attributes, int $actorId): News
    {
        $attributes['slug'] = $this->uniqueSlug($attributes['title']);
        if (! isset($attributes['composition'])) {
            return $this->news->create($attributes);
        }

        return DB::transaction(function () use ($attributes, $actorId) {
            $layout = Arr::only($attributes, ['composition', 'cover_photo_id', 'edit_token']);
            $draft = $this->news->create(Arr::except($attributes, array_keys($layout)));

            return $this->update($draft, $layout, $actorId);
        });
    }

    public function update(News $news, array $attributes, int $actorId): News
    {
        return DB::transaction(function () use ($news, $attributes, $actorId) {
            $locked = News::query()->lockForUpdate()->findOrFail($news->id);
            if (isset($attributes['title']) && $attributes['title'] !== $locked->title) {
                $attributes['slug'] = $this->uniqueSlug($attributes['title'], $locked->id);
            }
            if (isset($attributes['composition'])) {
                abort_unless($attributes['edit_token'] === $locked->edit_token, 409, 'Otra edición modificó esta noticia. Copiá los cambios que quieras conservar y volvé a abrirla.');
                $attributes = $this->commitComposition($locked, $attributes, $actorId);
            } elseif (isset($attributes['body']) && $attributes['body'] !== $locked->body && $locked->composition !== null) {
                $composition = $locked->composition;
                $blocks = [];
                $updatedText = false;
                foreach ($composition['blocks'] as $block) {
                    if ($block['type'] === 'photo') {
                        $blocks[] = $block;
                    } elseif (! $updatedText) {
                        $blocks[] = ['type' => 'text', 'text' => $attributes['body']];
                        $updatedText = true;
                    }
                }
                $attributes['composition'] = [...$composition, 'blocks' => $blocks];
            }

            $attributes['edit_token'] = (string) Str::uuid();

            return $this->news->update($locked, $attributes);
        });
    }

    private function commitComposition(News $news, array $attributes, int $actorId): array
    {
        $available = $news->allPhotos()->get()->keyBy('id');
        $text = [];
        $selected = [];
        $blocks = [];

        foreach ($attributes['composition']['blocks'] as $index => $block) {
            $field = "composition.blocks.$index";
            if ($block['type'] === 'text') {
                if (array_diff(array_keys($block), ['type', 'text']) || ! filled($block['text'] ?? null)) {
                    throw ValidationException::withMessages([$field => 'Escribí el contenido del bloque de texto.']);
                }
                $text[] = $block['text'];
                $blocks[] = $block;

                continue;
            }

            $id = $block['photo_id'] ?? null;
            $photo = $id === null ? null : $available->get($id);
            if (array_key_exists('text', $block) || $photo === null || array_key_exists($id, $selected)
                || ($photo->pending_owner_id !== null && ((int) $photo->pending_owner_id !== $actorId || $photo->created_at->lte(now()->subDay())))
                || ! Storage::disk('news_photos')->exists($id)) {
                throw ValidationException::withMessages([$field => 'La foto no está disponible para esta noticia o ya se usó en otro bloque.']);
            }
            $selected[$id] = $block['alt_text'] ?? null;
            $blocks[] = ['type' => 'photo', 'photo_id' => $id, 'caption' => $block['caption'] ?? null];
        }

        $body = implode("\n\n", $text);
        if ($text === [] || mb_strlen($body) > 50000) {
            throw ValidationException::withMessages(['composition' => 'Incluí al menos un bloque de texto y no excedas los 50.000 caracteres en total.']);
        }
        if (count($selected) > 5) {
            throw ValidationException::withMessages(['composition' => 'Podés adjuntar hasta 5 fotos por noticia.']);
        }
        $cover = $attributes['cover_photo_id'];
        if ($selected === [] ? $cover !== null : ($cover === null || ! array_key_exists($cover, $selected))) {
            throw ValidationException::withMessages(['cover_photo_id' => 'Elegí como portada una de las fotos de esta noticia.']);
        }

        foreach ($available as $id => $photo) {
            if (array_key_exists($id, $selected)) {
                $photo->update(['pending_owner_id' => null, 'alt_text' => $selected[$id]]);
            } elseif ($photo->pending_owner_id === null) {
                $this->photos->deleteAfterCommit($photo);
            }
        }

        return [...$attributes, 'composition' => ['version' => 1, 'blocks' => $blocks], 'body' => $body];
    }

    public function publish(News $news): News
    {
        return DB::transaction(function () use ($news) {
            $locked = News::query()->lockForUpdate()->findOrFail($news->id);

            return $locked->status === 'published' ? $locked : $this->news->publish($locked);
        });
    }

    private function uniqueSlug(string $title, ?int $ignoreId = null): string
    {
        $base = Str::slug($title) ?: 'noticia';
        $slug = $base;
        $suffix = 2;

        while ($this->news->slugExists($slug, $ignoreId)) {
            $slug = $base.'-'.$suffix++;
        }

        return $slug;
    }
}
