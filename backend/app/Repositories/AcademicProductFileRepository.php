<?php

namespace App\Repositories;

use App\Models\AcademicProduct;
use App\Models\AcademicProductFile;
use App\Models\ProductRelease;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\DB;

class AcademicProductFileRepository
{
    public function list(AcademicProduct $product): Collection
    {
        return AcademicProductFile::query()
            ->with(['uploadedBy:id,name', 'archivedBy:id,name'])
            ->where('academic_product_id', $product->id)
            ->orderByDesc('version')
            ->get();
    }

    public function create(AcademicProduct $product, User $user, array $attributes, bool $makePrimary, ?int $releaseId = null): AcademicProductFile
    {
        return DB::transaction(function () use ($product, $user, $attributes, $makePrimary, $releaseId): AcademicProductFile {
            $locked = AcademicProduct::query()->whereKey($product->id)->lockForUpdate()->firstOrFail();
            if ($releaseId !== null) {
                $release = ProductRelease::query()->where('academic_product_id', $locked->id)->whereKey($releaseId)->lockForUpdate()->firstOrFail();
                abort_unless($locked->status === 'published' && in_array($release->status, ['draft', 'observed'], true), 409, 'Esta versión no admite cambios.');
            } else {
                $this->ensureFilesEditable($locked);
            }
            $hasPrimary = $locked->files()->where('is_active', true)->where('is_primary', true)->exists();
            $isPrimary = $releaseId === null && ($makePrimary || ! $hasPrimary);

            if ($isPrimary) {
                $locked->files()->update(['is_primary' => false]);
            }

            $version = ((int) $locked->files()->max('version')) + 1;

            $file = AcademicProductFile::query()->create([
                ...$attributes,
                'academic_product_id' => $locked->id,
                'uploaded_by_id' => $user->id,
                'version' => $version,
                'is_primary' => $isPrimary,
                'is_active' => true,
            ])->load(['uploadedBy:id,name', 'archivedBy:id,name']);
            if ($releaseId !== null) {
                DB::table('academic_product_files')->where('id', $file->id)->update(['candidate_release_id' => $releaseId]);
                $release->update(['primary_file_id' => $file->id]);
            }

            return $file;
        });
    }

    public function findActive(AcademicProduct $product, int $fileId): ?AcademicProductFile
    {
        return AcademicProductFile::query()
            ->where('academic_product_id', $product->id)
            ->where('is_active', true)
            ->find($fileId);
    }

    public function setPrimary(AcademicProduct $product, AcademicProductFile $file): AcademicProductFile
    {
        return DB::transaction(function () use ($product, $file): AcademicProductFile {
            $locked = AcademicProduct::query()->whereKey($product->id)->lockForUpdate()->firstOrFail();
            $this->ensureFilesEditable($locked);
            $lockedFile = AcademicProductFile::query()
                ->where('academic_product_id', $locked->id)
                ->where('is_active', true)
                ->findOrFail($file->id);
            $locked->files()->update(['is_primary' => false]);
            $lockedFile->update(['is_primary' => true]);

            return $lockedFile->refresh()->load(['uploadedBy:id,name', 'archivedBy:id,name']);
        });
    }

    public function archive(AcademicProductFile $file, User $user): AcademicProductFile
    {
        return DB::transaction(function () use ($file, $user): AcademicProductFile {
            $product = AcademicProduct::query()->whereKey($file->academic_product_id)->lockForUpdate()->firstOrFail();
            $this->ensureFilesEditable($product);
            $lockedFile = AcademicProductFile::query()
                ->where('academic_product_id', $product->id)
                ->where('is_active', true)
                ->findOrFail($file->id);
            $wasPrimary = $lockedFile->is_primary;
            $lockedFile->update([
                'is_active' => false,
                'is_primary' => false,
                'archived_at' => now(),
                'archived_by_id' => $user->id,
            ]);
            if ($wasPrimary) {
                $replacement = $product->files()
                    ->where('is_active', true)
                    ->orderByDesc('version')
                    ->first();
                $replacement?->update(['is_primary' => true]);
            }

            return $lockedFile->refresh()->load(['uploadedBy:id,name', 'archivedBy:id,name']);
        });
    }

    private function ensureFilesEditable(AcademicProduct $product): void
    {
        abort_unless(in_array($product->status, ['draft', 'observed'], true), 409, 'Los archivos están bloqueados en el estado actual del producto.');
    }
}
