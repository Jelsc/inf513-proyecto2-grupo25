<?php

namespace App\Repositories;

use App\Models\AcademicAuthor;
use App\Models\AcademicProduct;
use App\Models\AcademicProductFile;
use App\Models\ProductRelease;
use Illuminate\Support\Facades\DB;

class PublicationRepository
{
    public const FIELDS = ['title', 'summary', 'keywords', 'career_unit', 'production_year', 'product_type_id', 'research_line_id', 'subject_area_id'];

    public function metadata(AcademicProduct $product): array
    {
        return [...$product->only(self::FIELDS), 'authors' => $product->authors()->pluck('name')->all()];
    }

    public function hash(array $metadata): string
    {
        ksort($metadata);

        return hash('sha256', json_encode($metadata, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR));
    }

    public function authorization(AcademicProduct $product, ?ProductRelease $release, int $fileId, array $metadata): ?object
    {
        return DB::table('publication_authorizations')->where('academic_product_id', $product->id)
            ->where('release_id', $release?->id)->where('file_id', $fileId)
            ->where('metadata_hash', $this->hash($metadata))->orderByDesc('id')->first();
    }

    public function publicFile(AcademicProduct $product): ?AcademicProductFile
    {
        if ($product->status !== 'published' || ! $product->current_release_id) {
            return null;
        }
        $release = ProductRelease::query()->find($product->current_release_id);
        if (! $release || $release->status !== 'published' || $release->access_mode !== 'public') {
            return null;
        }

        return $product->files()->whereKey($release->primary_file_id)->where('is_active', true)->first();
    }

    public function applyMetadata(AcademicProduct $product, array $metadata): void
    {
        $product->forceFill(array_intersect_key($metadata, array_flip(self::FIELDS)))->save();
        if (isset($metadata['authors'])) {
            $product->authors()->detach();
            foreach ($metadata['authors'] as $position => $name) {
                $author = AcademicAuthor::query()->create(['name' => trim($name)]);
                $product->authors()->attach($author->id, ['position' => $position + 1]);
            }
        }
    }
}
