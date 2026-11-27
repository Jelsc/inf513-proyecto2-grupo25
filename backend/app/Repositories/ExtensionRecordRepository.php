<?php

namespace App\Repositories;

use App\Models\AcademicProduct;
use App\Models\ExtensionParticipant;
use App\Models\ExtensionRecord;
use App\Models\User;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class ExtensionRecordRepository
{
    public function paginate(User $user, bool $administrator, int $perPage): LengthAwarePaginator
    {
        return $this->queryWithRelations()
            ->when(! $administrator, fn (Builder $query) => $query->where('owner_id', $user->id))
            ->orderByDesc('updated_at')
            ->orderByDesc('id')
            ->paginate($perPage);
    }

    public function productOptions(int $ownerId, ?string $search): LengthAwarePaginator
    {
        return AcademicProduct::query()->where('owner_id', $ownerId)
            ->when($search, fn (Builder $query) => $query->where(
                fn (Builder $matches) => $matches->whereLike('code', '%'.$search.'%')->orWhereLike('title', '%'.$search.'%')
            ))
            ->orderBy('code')->paginate(8, ['id', 'code', 'title']);
    }

    public function create(array $attributes, User $owner, array $participants, array $productIds): ExtensionRecord
    {
        return DB::transaction(function () use ($attributes, $owner, $participants, $productIds): ExtensionRecord {
            $record = ExtensionRecord::query()->create([
                ...$attributes,
                'owner_id' => $owner->id,
                'status' => 'draft',
            ]);
            $this->replaceParticipants($record, $participants);
            $this->syncProducts($record, $productIds);

            return $this->findWithRelations($record->id);
        });
    }

    public function update(ExtensionRecord $record, array $attributes, ?array $participants, ?array $productIds): ExtensionRecord
    {
        return DB::transaction(function () use ($record, $attributes, $participants, $productIds): ExtensionRecord {
            $record = ExtensionRecord::query()->lockForUpdate()->findOrFail($record->id);
            $record->update($attributes);
            if ($record->wasChanged(['title', 'summary'])) {
                DB::table('academic_product_origins')->where('extension_record_id', $record->id)->delete();
            }
            if ($participants !== null) {
                $this->replaceParticipants($record, $participants);
            }
            if ($productIds !== null) {
                $this->syncProducts($record, $productIds);
            }

            return $this->findWithRelations($record->id);
        });
    }

    public function present(ExtensionRecord $record): array
    {
        return [
            'id' => $record->id,
            'owner_id' => $record->owner_id,
            'type' => $record->type,
            'title' => $record->title,
            'organization_name' => $record->organization_name,
            'participants' => $record->participants->map(fn (ExtensionParticipant $participant) => [
                'id' => $participant->id,
                'name' => $participant->name,
                'position' => $participant->pivot->position,
            ])->values(),
            'products' => $record->products->map(fn (AcademicProduct $product) => $product->only(['id', 'code', 'title']))->values(),
            'start_date' => $record->start_date?->toDateString(),
            'end_date' => $record->end_date?->toDateString(),
            'summary' => $record->summary,
            'status' => $record->status,
            'created_at' => $record->created_at,
            'updated_at' => $record->updated_at,
        ];
    }

    private function syncProducts(ExtensionRecord $record, array $productIds): void
    {
        $count = AcademicProduct::query()->where('owner_id', $record->owner_id)->whereIn('id', $productIds)->count();
        if ($count !== count($productIds)) {
            throw ValidationException::withMessages(['product_ids' => ['Seleccioná productos de la persona responsable de la actividad, sin repetirlos.']]);
        }

        $record->products()->sync($productIds);
    }

    private function replaceParticipants(ExtensionRecord $record, array $participants): void
    {
        $oldParticipantIds = $record->participants()->pluck('extension_participants.id');
        $record->participants()->detach();

        foreach (array_values($participants) as $position => $name) {
            $participant = ExtensionParticipant::query()->create(['name' => trim($name)]);
            $record->participants()->attach($participant->id, ['position' => $position + 1]);
        }

        ExtensionParticipant::query()->whereIn('id', $oldParticipantIds)->whereDoesntHave('records')->delete();
    }

    private function findWithRelations(int $id): ExtensionRecord
    {
        return $this->queryWithRelations()->findOrFail($id);
    }

    private function queryWithRelations(): Builder
    {
        return ExtensionRecord::query()->with(['type:id,name,is_active', 'participants', 'products:id,code,title']);
    }
}
