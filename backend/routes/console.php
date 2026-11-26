<?php

use App\Models\BackupRun;
use App\Models\User;
use App\Services\BackupService;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('repository:backup {actor : Active administrator ID}', function (BackupService $service) {
    $actor = User::query()->findOrFail($this->argument('actor'));
    $run = $service->create($actor);
    $this->info($run->id);
})->purpose('Create an encrypted application snapshot; operator authentication is the CLI security boundary');

Artisan::command('repository:recover {backup : Known backup UUID} {actor : Active administrator ID} {--confirm=}', function (BackupService $service) {
    $id = $this->argument('backup');
    if ($this->option('confirm') !== 'RECUPERAR '.$id) {
        $this->error('Explicit typed confirmation is required.');

        return 1;
    }
    $result = $service->restore(User::query()->findOrFail($this->argument('actor')), BackupRun::query()->findOrFail($id));
    $this->info(json_encode($result, JSON_THROW_ON_ERROR));

    return 0;
})->purpose('Validate recovery to a new isolated destination only; never cut over a live database');
