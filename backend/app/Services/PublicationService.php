<?php

namespace App\Services;

use App\Models\AcademicProduct;
use App\Models\AcademicProductReviewEvent;
use App\Models\ProductRelease;
use App\Models\ProductType;
use App\Models\PublicationRequest;
use App\Models\ResearchLine;
use App\Models\SubjectArea;
use App\Models\User;
use App\Repositories\AcademicProductRepository;
use App\Repositories\PublicationRepository;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

class PublicationService
{
    public function __construct(private readonly PublicationRepository $repository) {}

    public function assertAccess(User $actor, AcademicProduct $product): void
    {
        abort_unless($actor->is_active && ($actor->isAdministrator() || $product->owner_id === $actor->id), 403, 'No tiene permiso para gestionar esta publicación.');
    }

    public function history(User $actor, AcademicProduct $product): array
    {
        $this->assertAccess($actor, $product);

        return [
            'releases' => ProductRelease::query()->where('academic_product_id', $product->id)->orderByDesc('number')->get(),
            'requests' => PublicationRequest::query()->where('academic_product_id', $product->id)->orderByDesc('id')->get(),
            'authorizations' => DB::table('publication_authorizations')->where('academic_product_id', $product->id)->orderByDesc('id')->get()
                ->each(function (object $entry): void {
                    $entry->created_at = Carbon::parse($entry->created_at, 'UTC')->toISOString();
                }),
            'events' => DB::table('release_review_events')->whereIn('release_id', ProductRelease::query()->where('academic_product_id', $product->id)->select('id'))->orderBy('id')->get(),
            'declaration' => config('publication.declaration'),
            'declaration_version' => config('publication.declaration_version'),
            'metadata' => $this->repository->metadata($product),
            'taxonomies' => [
                'product_type_id' => ProductType::query()->orderBy('name')->get(['id', 'name']),
                'research_line_id' => ResearchLine::query()->orderBy('name')->get(['id', 'name']),
                'subject_area_id' => SubjectArea::query()->orderBy('name')->get(['id', 'name']),
            ],
            'current_release_id' => $product->current_release_id,
            'revision' => $product->metadata_revision,
        ];
    }

    public function authorize(User $actor, AcademicProduct $product, array $data): void
    {
        $this->assertAccess($actor, $product);
        // An administrator cannot assert an owner's all-author authority on their behalf.
        abort_unless($actor->id === $product->owner_id, 403, 'La declaración debe registrarla la persona responsable del producto.');
        DB::transaction(function () use ($actor, $product, $data): void {
            $locked = AcademicProduct::query()->whereKey($product->id)->lockForUpdate()->firstOrFail();
            abort_if($locked->status === 'withdrawn', 409, 'El producto está retirado.');
            $release = isset($data['release_id']) ? $this->release($locked, $data['release_id']) : null;
            abort_unless($release ? in_array($release->status, ['draft', 'observed', 'published'], true) : in_array($locked->status, ['draft', 'observed', 'approved'], true), 409, 'La declaración no puede cambiar durante la revisión.');
            // Published evidence is only for legacy verification, never for changing an existing release's mode.
            abort_if($release?->status === 'published' && ($locked->current_release_id !== $release->id || $release->access_mode !== 'legacy_unverified'), 409, 'La autorización de esta versión ya está fijada.');
            $fileId = $release ? $release->primary_file_id : $locked->files()->where('is_primary', true)->where('is_active', true)->value('id');
            abort_unless($fileId, 422, 'Adjunte un documento principal antes de declarar la autorización.');
            abort_unless($locked->files()->whereKey($fileId)->where('is_active', true)->exists(), 422, 'El documento seleccionado no está activo.');
            $metadata = $release && $release->status !== 'published' ? $release->metadata : $this->repository->metadata($locked);
            DB::table('publication_authorizations')->insert([
                'academic_product_id' => $locked->id, 'release_id' => $release?->id, 'file_id' => $fileId,
                'actor_id' => $actor->id, 'declaration_version' => config('publication.declaration_version'),
                'declaration' => config('publication.declaration'), 'metadata_hash' => $this->repository->hash($metadata),
                'access_mode' => $data['access_mode'], 'created_at' => now(),
            ]);
            if ($release?->status === 'published') {
                $release->update(['access_mode' => $data['access_mode']]);
            }
        });
    }

    // Called inside the existing editorial transaction, with the product row already locked.
    public function initialRelease(AcademicProduct $product, User $actor): void
    {
        abort_if($product->current_release_id, 409, 'Utilice el flujo de nueva versión.');
        $fileId = $product->files()->where('is_active', true)->where('is_primary', true)->value('id');
        $metadata = $this->repository->metadata($product);
        $evidence = $fileId ? $this->repository->authorization($product, null, $fileId, $metadata) : null;
        abort_unless($evidence, 422, 'Se requiere la declaración de autorización para estos metadatos y documento.');
        $release = ProductRelease::query()->create([
            'academic_product_id' => $product->id, 'number' => 1, 'status' => 'published',
            'metadata' => $metadata, 'primary_file_id' => $fileId, 'access_mode' => $evidence->access_mode,
            'created_by' => $actor->id, 'published_at' => now(),
        ]);
        $product->forceFill(['current_release_id' => $release->id])->save();
    }

    public function createCandidate(User $actor, AcademicProduct $product): ProductRelease
    {
        $this->assertAccess($actor, $product);

        return DB::transaction(function () use ($actor, $product): ProductRelease {
            $locked = AcademicProduct::query()->whereKey($product->id)->lockForUpdate()->firstOrFail();
            abort_unless($locked->status === 'published' && $locked->current_release_id, 409, 'Se requiere una publicación vigente.');
            abort_if(ProductRelease::query()->where('academic_product_id', $locked->id)->whereNotIn('status', ['published', 'superseded', 'withdrawn'])->exists(), 409, 'Ya existe una versión candidata.');

            return ProductRelease::query()->create([
                'academic_product_id' => $locked->id, 'number' => ProductRelease::query()->where('academic_product_id', $locked->id)->max('number') + 1,
                'metadata' => $this->repository->metadata($locked), 'status' => 'draft', 'created_by' => $actor->id,
            ]);
        });
    }

    public function editCandidate(User $actor, AcademicProduct $product, int $id, array $metadata): ProductRelease
    {
        $this->assertAccess($actor, $product);

        return DB::transaction(function () use ($product, $id, $metadata): ProductRelease {
            $locked = AcademicProduct::query()->whereKey($product->id)->lockForUpdate()->firstOrFail();
            $release = $this->release($locked, $id);
            abort_unless($locked->status === 'published' && in_array($release->status, ['draft', 'observed'], true), 409, 'Esta versión no admite cambios.');
            foreach (['product_type_id' => 'product-types', 'research_line_id' => 'research-lines', 'subject_area_id' => 'subject-areas'] as $field => $taxonomy) {
                if (isset($metadata[$field]) && (int) $metadata[$field] !== (int) $release->metadata[$field]) {
                    abort_unless(app(AcademicProductRepository::class)->taxonomyIsActive($taxonomy, (int) $metadata[$field]), 422, 'Seleccione una clasificación activa.');
                }
            }
            $release->update(['metadata' => [...$release->metadata, ...$metadata]]);

            return $release->refresh();
        });
    }

    public function transition(User $actor, AcademicProduct $product, int $id, string $action, ?string $note): ProductRelease
    {
        $this->assertAccess($actor, $product);
        if (in_array($action, ['observe', 'reject', 'approve', 'publish'], true)) {
            abort_unless($actor->isAdministrator(), 403, 'Solo administración puede decidir la revisión.');
        }

        return $this->transitionCandidate($actor, $product, $id, $action, $note);
    }

    public function reviewCandidate(User $actor, AcademicProduct $product, int $id, string $action, ?string $note): ProductRelease
    {
        abort_unless($actor->canReviewSubmissions() && in_array($action, ['observe', 'reject', 'approve'], true), 403);

        return $this->transitionCandidate($actor, $product, $id, $action, $note);
    }

    public function publishCandidate(User $actor, AcademicProduct $product, int $id): ProductRelease
    {
        abort_unless($actor->canPublishCatalogProducts(), 403, 'No tenés permiso para publicar productos.');

        return $this->transitionCandidate($actor, $product, $id, 'publish', null);
    }

    private function transitionCandidate(User $actor, AcademicProduct $product, int $id, string $action, ?string $note): ProductRelease
    {
        return DB::transaction(function () use ($actor, $product, $id, $action, $note): ProductRelease {
            $locked = AcademicProduct::query()->whereKey($product->id)->lockForUpdate()->firstOrFail();
            abort_unless($locked->status === 'published', 409, 'La publicación ya no está vigente.');
            $release = $this->release($locked, $id);
            [$allowed, $next] = match ($action) {
                'submit' => [['draft'], 'in_review'], 'revise' => [['observed', 'rejected'], 'draft'],
                'observe' => [['in_review'], 'observed'], 'reject' => [['in_review'], 'rejected'],
                'approve' => [['in_review'], 'approved'], 'publish' => [['approved'], 'published'],
            };
            abort_unless(in_array($release->status, $allowed, true), 409, 'El estado de la versión cambió. Actualice la pantalla.');
            if (in_array($action, ['submit', 'approve', 'publish'], true)) {
                $file = $locked->files()->whereKey($release->primary_file_id)->where('candidate_release_id', $release->id)->where('is_active', true)->first();
                abort_unless($file, 422, 'Adjunte un documento principal a la nueva versión.');
                $evidence = $this->repository->authorization($locked, $release, $file->id, $release->metadata);
                abort_unless($evidence, 422, 'Se requiere una autorización vigente para esta versión.');
            }
            DB::table('release_review_events')->insert(['release_id' => $release->id, 'actor_id' => $actor->id, 'from_status' => $release->status, 'to_status' => $next, 'note' => $note, 'created_at' => now()]);
            if ($action === 'publish') {
                ProductRelease::query()->whereKey($locked->current_release_id)->update(['status' => 'superseded']);
                $this->repository->applyMetadata($locked, $release->metadata);
                $locked->forceFill(['current_release_id' => $release->id, 'metadata_revision' => $locked->metadata_revision + 1, 'published_at' => now()])->save();
                $locked->files()->update(['is_primary' => false]);
                $file->update(['is_primary' => true]);
                $release->fill(['published_at' => now(), 'access_mode' => $evidence->access_mode]);
            }
            $release->status = $next;
            $release->save();

            return $release;
        });
    }

    public function requestChange(User $actor, AcademicProduct $product, array $data): PublicationRequest
    {
        $this->assertAccess($actor, $product);
        abort_unless($actor->id === $product->owner_id, 403, 'Solo la persona responsable puede solicitar cambios.');

        return DB::transaction(function () use ($actor, $product, $data): PublicationRequest {
            $locked = AcademicProduct::query()->whereKey($product->id)->lockForUpdate()->firstOrFail();
            $this->assertCurrent($locked, $data['release_id'], $data['revision']);

            return PublicationRequest::query()->create([
                'academic_product_id' => $locked->id, 'release_id' => $locked->current_release_id, 'revision' => $locked->metadata_revision,
                'actor_id' => $actor->id, 'kind' => $data['kind'], 'reason' => trim($data['reason']), 'proposed' => $data['proposed'] ?? null,
            ]);
        });
    }

    public function decide(User $actor, AcademicProduct $product, int $id, bool $approve, string $reason): PublicationRequest
    {
        $this->assertAccess($actor, $product);
        abort_unless($actor->isAdministrator(), 403, 'Solo administración puede decidir solicitudes.');

        return DB::transaction(function () use ($actor, $product, $id, $approve, $reason): PublicationRequest {
            $locked = AcademicProduct::query()->whereKey($product->id)->lockForUpdate()->firstOrFail();
            $request = PublicationRequest::query()->where('academic_product_id', $locked->id)->whereKey($id)->lockForUpdate()->firstOrFail();
            abort_if($request->actor_id === $actor->id, 403, 'La solicitud requiere otra persona revisora.');
            abort_unless($request->status === 'pending', 409, 'La solicitud ya fue resuelta.');
            $this->assertCurrent($locked, $request->release_id, $request->revision);
            if ($approve) {
                $request->before = $this->repository->metadata($locked);
                if ($request->kind === 'withdrawal') {
                    $this->withdrawLocked($actor, $locked, $reason);
                } else {
                    $this->repository->applyMetadata($locked, $request->proposed);
                    $locked->forceFill(['metadata_revision' => $locked->metadata_revision + 1])->save();
                }
                $request->after = $this->repository->metadata($locked);
            }
            $request->fill(['status' => $approve ? 'approved' : 'rejected', 'decided_by' => $actor->id, 'decision_reason' => $reason, 'decided_at' => now()])->save();

            return $request;
        });
    }

    public function withdraw(User $actor, AcademicProduct $product, string $reason): void
    {
        $this->assertAccess($actor, $product);
        abort_unless($actor->isAdministrator(), 403, 'Solo administración puede retirar publicaciones.');
        DB::transaction(function () use ($actor, $product, $reason): void {
            $locked = AcademicProduct::query()->whereKey($product->id)->lockForUpdate()->firstOrFail();
            abort_unless($locked->status === 'published' && $locked->current_release_id, 409, 'El producto no está publicado.');
            $this->withdrawLocked($actor, $locked, $reason);
        });
    }

    private function withdrawLocked(User $actor, AcademicProduct $product, string $reason): void
    {
        $product->forceFill(['status' => 'withdrawn'])->save();
        ProductRelease::query()->whereKey($product->current_release_id)->update(['status' => 'withdrawn']);
        AcademicProductReviewEvent::query()->create(['academic_product_id' => $product->id, 'actor_id' => $actor->id, 'from_status' => 'published', 'to_status' => 'withdrawn', 'note' => $reason]);
    }

    private function assertCurrent(AcademicProduct $product, int $releaseId, int $revision): void
    {
        abort_unless($product->status === 'published' && $product->current_release_id === $releaseId && $product->metadata_revision === $revision, 409, 'La publicación o sus metadatos cambiaron. Actualice la pantalla y envíe una nueva solicitud.');
    }

    private function release(AcademicProduct $product, int $id): ProductRelease
    {
        return ProductRelease::query()->where('academic_product_id', $product->id)->whereKey($id)->lockForUpdate()->firstOrFail();
    }
}
