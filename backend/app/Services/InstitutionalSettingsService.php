<?php

namespace App\Services;

use App\Models\InstitutionalSetting;
use Illuminate\Support\Facades\DB;

class InstitutionalSettingsService
{
    public const FIELDS = ['name', 'faculty', 'career', 'description', 'address', 'phone', 'email', 'website', 'public_policy'];

    public function publicValues(): array
    {
        $record = InstitutionalSetting::query()->findOrFail(1);

        return ['values' => array_intersect_key($record->values, array_flip(self::FIELDS)), 'version' => $record->version, 'updated_at' => $record->updated_at];
    }

    public function update(array $values, int $version, int $actor): array
    {
        return DB::transaction(function () use ($values, $version, $actor): array {
            $record = InstitutionalSetting::query()->lockForUpdate()->findOrFail(1);
            abort_unless($record->version === $version, 409, 'La configuración cambió. Actualice la pantalla.');
            $record->update(['values' => [...$record->values, ...$values], 'version' => $version + 1, 'updated_by' => $actor]);

            return $this->publicValues();
        });
    }
}
