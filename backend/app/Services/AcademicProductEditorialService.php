<?php

namespace App\Services;

use App\Models\AcademicProduct;
use App\Models\AcademicProductFile;
use App\Models\ProductRelease;
use App\Models\User;
use App\Repositories\AcademicProductWorkflowRepository;
use App\Repositories\PublicationRepository;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AcademicProductEditorialService
{
    public function __construct(
        private readonly AcademicProductWorkflowRepository $workflow,
        private readonly AcademicProductService $products,
    ) {}

    public function submit(User $user, AcademicProduct $product): AcademicProduct
    {
        $this->assertOwnerOrAdministrator($user, $product);

        return $this->workflow->transition($product, $user, 'draft', 'in_review', ['submitted_at' => now()]);
    }

    public function revise(User $user, AcademicProduct $product): AcademicProduct
    {
        $this->assertOwnerOrAdministrator($user, $product);
        abort_unless(in_array($product->status, ['observed', 'rejected'], true), 409, 'Solo un producto observado o rechazado puede volver a borrador.');

        return $this->workflow->transition($product, $user, $product->status, 'draft', [
            'submitted_at' => null,
            'approved_at' => null,
            'published_at' => null,
        ]);
    }

    public function observe(User $administrator, AcademicProduct $product, string $note): AcademicProduct
    {
        $this->assertReviewer($administrator);

        return $this->workflow->transition($product, $administrator, 'in_review', 'observed', note: trim($note));
    }

    public function reject(User $administrator, AcademicProduct $product, string $note): AcademicProduct
    {
        $this->assertReviewer($administrator);

        return $this->workflow->transition($product, $administrator, 'in_review', 'rejected', note: trim($note));
    }

    public function approve(User $administrator, AcademicProduct $product, ?string $note = null): AcademicProduct
    {
        $this->assertReviewer($administrator);

        return $this->workflow->transition(
            $product,
            $administrator,
            'in_review',
            'approved',
            ['approved_at' => now()],
            $note,
            requirePrimaryFile: true,
        );
    }

    public function publish(User $actor, AcademicProduct $product): AcademicProduct
    {
        abort_unless($actor->canPublishCatalogProducts(), 403, 'No tenés permiso para publicar productos.');

        return $this->workflow->transition(
            $product,
            $actor,
            'approved',
            'published',
            ['published_at' => now()],
            requirePrimaryFile: true,
        );
    }

    public function reviewQueue(User $actor, int $perPage): LengthAwarePaginator
    {
        $this->assertReviewer($actor);

        return $this->workflow->reviewQueue(min(max($perPage, 1), 50), $actor->isAdministrativeStaff());
    }

    public function presentReview(User $actor, AcademicProduct $product): array
    {
        if ($actor->isAdministrator()) {
            return $this->present($product);
        }

        $release = $product->status === 'published' ? $product->editorialRelease : null;

        return [
            'id' => $product->id,
            'code' => $product->code,
            'title' => $release?->metadata['title'] ?? $product->title,
            'authors' => $release ? $release->metadata['authors'] : $product->authors->pluck('name')->all(),
            'status' => $release?->status ?? $product->status,
            'submitted_at' => $release ? null : $product->submitted_at,
            'review_release_id' => $release?->id,
        ];
    }

    public function reviewEvidence(User $actor, AcademicProduct $product, PublicationRepository $publications): array
    {
        $this->assertReviewer($actor);

        return DB::transaction(function () use ($actor, $product, $publications): array {
            $locked = AcademicProduct::query()->lockForUpdate()->findOrFail($product->id);
            [$release, $file] = $this->reviewSubject($locked, includeApproved: $actor->canPublishCatalogProducts());
            $metadata = $release?->metadata ?? $publications->metadata($locked);
            $consent = $file ? $publications->authorization($locked, $release, $file->id, $metadata) : null;

            return [
                'metadata' => $metadata,
                'file' => $file?->only(['id', 'original_name', 'size_bytes']),
                'authorization' => $consent ? ['access_mode' => $consent->access_mode, 'declaration_version' => $consent->declaration_version] : null,
            ];
        });
    }

    public function downloadReviewEvidence(User $actor, AcademicProduct $product, int $fileId, AcademicProductFileService $files): StreamedResponse
    {
        $this->assertReviewer($actor);

        return DB::transaction(function () use ($product, $fileId, $files): StreamedResponse {
            $locked = AcademicProduct::query()->lockForUpdate()->findOrFail($product->id);
            [, $file] = $this->reviewSubject($locked);
            abort_unless($file?->id === $fileId, 404, 'El documento solicitado no está disponible para revisión.');

            return $files->downloadReviewDocument($file);
        });
    }

    /** @return array{?ProductRelease, ?AcademicProductFile} */
    private function reviewSubject(AcademicProduct $product, bool $includeApproved = false): array
    {
        $statuses = $includeApproved ? ['in_review', 'approved'] : ['in_review'];
        $release = $product->status === 'published' ? $product->editorialRelease()->whereIn('status', $statuses)->first() : null;
        abort_unless($release || in_array($product->status, $statuses, true), 404, 'No hay un envío pendiente para revisar.');
        $files = $product->files()->where('is_active', true);
        $file = $release
            ? $files->where('candidate_release_id', $release->id)->where('id', $release->primary_file_id)->first()
            : $files->whereNull('candidate_release_id')->where('is_primary', true)->first();

        return [$release, $file];
    }

    public function history(User $user, AcademicProduct $product): array
    {
        $this->assertOwnerOrAdministrator($user, $product);

        return $this->workflow->history($product)->map(fn ($event) => [
            'id' => $event->id,
            'actor' => $event->actor?->only(['id', 'name', 'role']),
            'from_status' => $event->from_status,
            'to_status' => $event->to_status,
            'note' => $event->note,
            'created_at' => $event->created_at,
        ])->all();
    }

    public function present(AcademicProduct $product): array
    {
        return $this->products->present($product);
    }

    private function assertOwnerOrAdministrator(User $user, AcademicProduct $product): void
    {
        abort_unless($user->isAdministrator() || $product->owner_id === $user->id, 403, 'Solo quien registró este producto o una persona administradora puede realizar esta acción.');
    }

    private function assertReviewer(User $user): void
    {
        abort_unless($user->canReviewSubmissions(), 403, 'No tenés permiso para revisar productos.');
    }
}
