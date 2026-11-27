<?php

namespace App\Services;

use App\Models\AcademicProduct;
use App\Models\ExtensionRecord;
use App\Models\ResearchProject;
use App\Models\User;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class AcademicProductOriginService
{
    private const REVIEWABLE_PRODUCT_STATUSES = ['in_review', 'approved', 'published'];

    public function forOwner(User $actor, ResearchProject|ExtensionRecord $source): array
    {
        $this->assertOwner($actor, $source);

        return $this->forSource($source)
            ->get(['id', 'academic_product_id', 'name', 'summary', 'status'])->all();
    }

    public function submit(User $actor, ResearchProject|ExtensionRecord $source, array $data): void
    {
        $this->assertOwner($actor, $source);

        DB::transaction(function () use ($actor, $source, $data): void {
            $source = $source->newQuery()->lockForUpdate()->findOrFail($source->id);
            $this->assertOwner($actor, $source);
            $product = AcademicProduct::query()->where('owner_id', $actor->id)->lockForUpdate()->find($data['product_id']);
            abort_unless($product && $source->products()->whereKey($product->id)->exists(), 422, 'Seleccioná un producto propio vinculado a este registro.');
            abort_if($product->status === 'withdrawn', 409, 'No podés enviar un origen para un producto retirado.');
            abort_if(DB::table('academic_product_origins')->where('academic_product_id', $product->id)->exists(), 409, 'El producto ya tiene un origen registrado. Retiralo antes de enviar otro.');

            DB::table('academic_product_origins')->insert([
                'id' => (string) Str::uuid(),
                'academic_product_id' => $product->id,
                $this->sourceColumn($source) => $source->id,
                'name' => $data['name'],
                'summary' => $data['summary'],
                'status' => 'pending',
                'submitted_by' => $actor->id,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        });
    }

    public function revoke(User $actor, ResearchProject|ExtensionRecord $source, string $origin): void
    {
        $this->assertOwner($actor, $source);
        $deleted = $this->forSource($source)->where('id', $origin)->delete();
        abort_unless($deleted, 404, 'El origen ya no está disponible.');
    }

    public function reviewQueue(User $actor): LengthAwarePaginator
    {
        abort_unless($actor->canReviewSubmissions(), 403);

        return $this->withProduct()->where('origin.status', 'pending')->where('origin.submitted_by', '<>', $actor->id)
            ->whereIn('product.status', self::REVIEWABLE_PRODUCT_STATUSES)->orderBy('origin.created_at')->orderBy('origin.id')
            ->paginate(12, ['origin.id', 'product.code as product_code', 'origin.name', 'origin.summary']);
    }

    public function decide(User $actor, string $origin, string $status): void
    {
        abort_unless($actor->canReviewSubmissions(), 403);

        $updated = DB::table('academic_product_origins')
            ->where('id', $origin)->where('status', 'pending')->where('submitted_by', '<>', $actor->id)
            ->whereExists(function (Builder $query): void {
                $query->selectRaw('1')->from('academic_products as product')
                    ->whereColumn('product.id', 'academic_product_origins.academic_product_id')
                    ->whereColumn('product.owner_id', 'academic_product_origins.submitted_by')
                    ->whereIn('product.status', self::REVIEWABLE_PRODUCT_STATUSES);
            })
            ->update(['status' => $status, 'reviewed_by' => $actor->id, 'updated_at' => now()]);
        abort_unless($updated, 409, 'El envío cambió o ya no está disponible para revisión.');
    }

    public function publicSnapshot(AcademicProduct $product): ?array
    {
        $origin = $this->withProduct()
            ->where('origin.academic_product_id', $product->id)
            ->where('origin.status', 'approved')
            ->where('product.status', 'published')
            ->first(['origin.name', 'origin.summary']);

        return $origin ? (array) $origin : null;
    }

    private function withProduct(): Builder
    {
        return DB::table('academic_product_origins as origin')->join('academic_products as product', function ($join): void {
            $join->on('product.id', '=', 'origin.academic_product_id')->on('product.owner_id', '=', 'origin.submitted_by');
        });
    }

    private function assertOwner(User $actor, ResearchProject|ExtensionRecord $source): void
    {
        abort_unless($actor->canUseAuthorWorkspace() && $source->owner_id === $actor->id, 403);
    }

    private function forSource(ResearchProject|ExtensionRecord $source): Builder
    {
        return DB::table('academic_product_origins')->where($this->sourceColumn($source), $source->id)
            ->where('submitted_by', $source->owner_id);
    }

    private function sourceColumn(ResearchProject|ExtensionRecord $source): string
    {
        return $source instanceof ResearchProject ? 'research_project_id' : 'extension_record_id';
    }
}
