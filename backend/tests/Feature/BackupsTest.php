<?php

namespace Tests\Feature;

use App\Models\AcademicProduct;
use App\Models\ExtensionType;
use App\Models\User;
use App\Services\AcademicProductFileService;
use App\Services\AcademicProductOriginService;
use App\Services\AcademicProductService;
use App\Services\BackupArchiveService;
use App\Services\BackupSnapshotAdapter;
use App\Services\ExtensionRecordService;
use App\Services\RepositoryMetricsService;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

class BackupsTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    private AcademicProduct $product;

    protected function setUp(): void
    {
        parent::setUp();
        config(['governance.backup_key' => base64_encode(random_bytes(32)), 'governance.recovery_enabled' => true, 'governance.recovery_user' => 'p2_recover', 'governance.recovery_password' => 'p2_recovery_fixture']);
        Storage::fake('academic_private');
        $this->admin = User::factory()->create(['role' => 'administrator', 'password' => 'Backup-Password123!']);
        $line = DB::table('research_lines')->insertGetId(['name' => 'Backup line', 'is_active' => true]);
        $area = DB::table('subject_areas')->insertGetId(['name' => 'Backup area', 'is_active' => true]);
        $this->product = app(AcademicProductService::class)->create($this->admin, ['title' => 'Backup source product', 'summary' => 'Source must remain unchanged', 'authors' => ['Snapshot Author'], 'keywords' => ['backup'], 'career_unit' => 'Academic unit', 'production_year' => 2025, 'product_type_id' => DB::table('product_types')->value('id'), 'research_line_id' => $line, 'subject_area_id' => $area]);
        app(AcademicProductFileService::class)->upload($this->admin, $this->product, UploadedFile::fake()->create('snapshot.pdf', 1, 'application/pdf'), true);
        $this->withHeader('Origin', 'http://localhost:8081');
    }

    private function confirm(): void
    {
        $this->actingAs($this->admin)->postJson('/api/admin/reauthenticate', ['password' => 'Backup-Password123!'])->assertOk();
    }

    public function test_backup_requires_admin_recent_password_and_known_id(): void
    {
        $this->actingAs($this->admin)->postJson('/api/admin/backups')->assertStatus(423);
        $this->postJson('/api/admin/reauthenticate', ['password' => 'wrong'])->assertUnprocessable();
        $this->confirm();
        $this->postJson('/api/admin/backups/'.Str::uuid().'/restore', ['confirmation' => 'anything'])->assertNotFound()->assertJsonPath('message', 'El registro solicitado no está disponible.');
        $this->travel(6)->minutes();
        $this->postJson('/api/admin/backups')->assertStatus(423);
    }

    public function test_backup_rejects_visitors_and_non_administrators(): void
    {
        $this->getJson('/api/admin/backups')->assertUnauthorized();
        $this->actingAs(User::factory()->create(['role' => 'teacher']))->postJson('/api/admin/backups')->assertForbidden();
    }

    public function test_real_create_restore_verify_preserves_source_and_excludes_credentials(): void
    {
        app(RepositoryMetricsService::class)->recordLoginAttempt(true, $this->admin, '192.0.2.88');
        $record = app(ExtensionRecordService::class)->create($this->admin, [
            'extension_type_id' => ExtensionType::query()->value('id'),
            'title' => 'Private backup activity',
            'summary' => 'Private backup description',
            'product_ids' => [$this->product->id],
        ]);
        $originText = 'Origin snapshot in encrypted backup';
        app(AcademicProductOriginService::class)->submit($this->admin, $record, [
            'product_id' => $this->product->id,
            'name' => $originText,
            'summary' => 'Separate submitted text',
        ]);
        $donationId = (string) Str::uuid();
        DB::table('donation_campaigns')->where('id', 1)->update(['status' => 'published', 'purpose' => 'Conservar los trabajos de grado', 'goal_minor' => 30000]);
        DB::table('campaign_donations')->insert([
            'id' => $donationId, 'campaign_id' => 1, 'amount_minor' => 200, 'currency' => 'usd',
            'stripe_session_id' => 'cs_test_ArchiveFixture', 'stripe_payment_intent_id' => 'pi_ArchiveFixture',
            'stripe_confirmation_event_id' => 'evt_ArchiveFixture', 'confirmed_at' => now(), 'created_at' => now(),
        ]);
        $this->confirm();
        $id = $this->postJson('/api/admin/backups')->assertCreated()->assertJsonPath('data.status', 'ready')->json('data.id');
        $archives = app(BackupArchiveService::class);
        $bytes = file_get_contents($archives->path($id));
        $this->assertStringNotContainsString('Backup-Password123!', $bytes);
        $this->assertStringNotContainsString($originText, $bytes);
        $workspace = $archives->workspace((string) Str::uuid());
        $manifest = $archives->unpack($archives->path($id), $workspace, DB::table('backup_runs')->where('id', $id)->value('sha256'));
        $data = json_decode(file_get_contents($workspace.'/data.json'), true);
        $this->assertArrayNotHasKey('password', $data['users'][0]);
        $this->assertArrayNotHasKey('remember_token', $data['users'][0]);
        $this->assertStringNotContainsString($this->admin->password, file_get_contents($workspace.'/data.json'));
        $this->assertStringNotContainsString(config('app.key'), file_get_contents($workspace.'/data.json'));
        $this->assertStringNotContainsString('192.0.2.88', file_get_contents($workspace.'/data.json'));
        foreach (['sessions', 'cache', 'password_reset_tokens', 'jobs', 'failed_jobs', 'personal_access_tokens'] as $table) {
            $this->assertArrayNotHasKey($table, $data);
        }
        $this->assertArrayNotHasKey('APP_KEY', $manifest);
        $this->assertSame(1, $manifest['rows']['academic_products']);
        $this->assertSame(1, $manifest['rows']['donation_campaigns']);
        $this->assertSame(1, $manifest['rows']['campaign_donations']);
        $this->assertSame(1, $manifest['rows']['extension_record_products']);
        $this->assertSame(1, $manifest['rows']['academic_product_origins']);
        $archives->clean($workspace);
        $this->postJson('/api/admin/backups/'.$id.'/restore', ['confirmation' => 'wrong'])->assertUnprocessable();
        $result = $this->postJson('/api/admin/backups/'.$id.'/restore', ['confirmation' => 'RECUPERAR '.$id])->assertOk()->assertJsonPath('data.isolated', true)->assertJsonPath('data.files_verified', 1)->assertJsonPath('data.rows.academic_products', 1)->json('data');
        $this->assertSame('Backup source product', $this->product->refresh()->title);
        $this->assertTrue($this->admin->refresh()->is_active);
        $this->assertFalse((bool) DB::table('donation_campaigns')->where('id', 1)->value('recovery_read_only'));
        $file = $this->product->files()->firstOrFail();
        $restored = $archives->root('recovery').'/'.$result['operation_id'].'/academic/'.$file->path;
        $this->assertSame($file->sha256, hash_file('sha256', $restored));
        $recoveredDatabase = DB::getDriverName() === 'pgsql'
            ? new \PDO('pgsql:host=p2-recovery-postgres;port=5432;dbname='.$result['target'], config('governance.recovery_user'), config('governance.recovery_password'))
            : new \PDO('sqlite:'.$archives->root('recovery').'/'.$result['operation_id'].'/recovery.sqlite');
        $ciphertext = $recoveredDatabase->query("SELECT source_ip FROM repository_metric_events WHERE event_type = 'login'")->fetchColumn();
        $this->assertSame('192.0.2.88', Crypt::decryptString($ciphertext));
        $this->assertTrue((bool) $recoveredDatabase->query('SELECT recovery_read_only FROM donation_campaigns WHERE id = 1')->fetchColumn());
        $this->assertSame($donationId, $recoveredDatabase->query('SELECT id FROM campaign_donations')->fetchColumn());
        $this->assertSame(200, (int) $recoveredDatabase->query('SELECT amount_minor FROM campaign_donations')->fetchColumn());
        $this->assertSame($originText, $recoveredDatabase->query('SELECT name FROM academic_product_origins')->fetchColumn());
        $this->assertSame('pending', $recoveredDatabase->query('SELECT status FROM academic_product_origins')->fetchColumn());
        $this->get('/api/admin/backups/'.$id.'/download')->assertOk()->assertHeader('Cache-Control', 'no-store, private');
        $this->getJson('/api/admin/backups/'.$id.'/history')->assertOk()->assertJsonCount(3, 'data.data')
            ->assertJsonPath('data.data.0.actor_id', $this->admin->id)
            ->assertJsonPath('data.data.0.actor_current_name', $this->admin->name);
        $this->assertDatabaseHas('action_audits', ['action' => 'backup.restore', 'outcome' => 'success', 'actor_id' => $this->admin->id]);
    }

    public function test_archive_tampering_and_disabled_recovery_never_replace_source(): void
    {
        $this->confirm();
        $id = $this->postJson('/api/admin/backups')->assertCreated()->json('data.id');
        config(['governance.recovery_enabled' => false]);
        $this->postJson('/api/admin/backups/'.$id.'/restore', ['confirmation' => 'RECUPERAR '.$id])->assertConflict();
        config(['governance.recovery_enabled' => true]);
        file_put_contents(app(BackupArchiveService::class)->path($id), 'tampered');
        $this->postJson('/api/admin/backups/'.$id.'/restore', ['confirmation' => 'RECUPERAR '.$id])->assertUnprocessable();
        $this->assertSame('Backup source product', $this->product->refresh()->title);
        $this->assertDatabaseHas('backup_events', ['backup_id' => $id, 'operation' => 'restore', 'outcome' => 'failed']);
    }

    public function test_unconfigured_key_or_missing_document_cannot_report_success(): void
    {
        $this->confirm();
        config(['governance.backup_key' => null]);
        $this->postJson('/api/admin/backups')->assertConflict();
        config(['governance.backup_key' => base64_encode(random_bytes(32))]);
        Storage::disk('academic_private')->delete($this->product->files()->firstOrFail()->path);
        $this->postJson('/api/admin/backups')->assertUnprocessable();
        $this->assertDatabaseHas('backup_runs', ['status' => 'failed', 'failure_code' => 'snapshot_failed']);
    }

    public function test_real_adapter_recovers_to_dedicated_target_and_checks_all_rows(): void
    {
        $archives = app(BackupArchiveService::class);
        $workspace = $archives->workspace((string) Str::uuid());
        $recovery = $archives->workspace((string) Str::uuid(), 'recovery');
        try {
            $snapshot = app(BackupSnapshotAdapter::class)->capture($workspace);
            $result = app(BackupSnapshotAdapter::class)->recover($workspace, $snapshot, $recovery, bin2hex(random_bytes(16)));
            $this->assertTrue($result['isolated']);
            $this->assertSame(1, $result['rows']['academic_products']);
        } finally {
            $archives->clean($workspace);
        }
    }

    public function test_wrong_backup_key_and_application_key_are_rejected(): void
    {
        $this->confirm();
        $id = $this->postJson('/api/admin/backups')->assertCreated()->json('data.id');
        $key = config('governance.backup_key');
        config(['governance.backup_key' => base64_encode(random_bytes(32))]);
        $this->postJson('/api/admin/backups/'.$id.'/restore', ['confirmation' => 'RECUPERAR '.$id])->assertUnprocessable();
        config(['governance.backup_key' => $key, 'app.key' => 'base64:'.base64_encode(random_bytes(32))]);
        $this->postJson('/api/admin/backups/'.$id.'/restore', ['confirmation' => 'RECUPERAR '.$id])->assertUnprocessable();
        $this->assertSame('Backup source product', $this->product->refresh()->title);
    }

    public function test_recovery_rejects_the_current_database_host_and_backup_history_is_immutable(): void
    {
        $this->confirm();
        $id = $this->postJson('/api/admin/backups')->assertCreated()->json('data.id');
        if (DB::getDriverName() === 'pgsql') {
            config(['governance.recovery_host' => config('database.connections.pgsql.host')]);
            $this->postJson('/api/admin/backups/'.$id.'/restore', ['confirmation' => 'RECUPERAR '.$id])->assertUnprocessable();
        }
        $this->expectException(QueryException::class);
        DB::table('backup_events')->delete();
    }

    public function test_recovery_rejects_archive_traversal_and_symlink_entries(): void
    {
        $archives = app(BackupArchiveService::class);
        foreach (['../escape', 'files/'.str_repeat('a', 64)] as $name) {
            $workspace = $archives->workspace((string) Str::uuid());
            $zip = new \ZipArchive;
            $zip->open($workspace.'/malicious.zip', \ZipArchive::CREATE);
            $zip->addFromString($name, 'outside');
            if (str_starts_with($name, 'files/')) {
                $zip->setExternalAttributesName($name, \ZipArchive::OPSYS_UNIX, 0120777 << 16);
            }
            $zip->close();
            $nonce = random_bytes(24);
            $encrypted = 'P2BK1'.$nonce.sodium_crypto_secretbox(file_get_contents($workspace.'/malicious.zip'), $nonce, $archives->key());
            file_put_contents($workspace.'/malicious.p2backup', $encrypted);
            try {
                $archives->unpack($workspace.'/malicious.p2backup', $workspace, hash('sha256', $encrypted));
                $this->fail('Unsafe archive entry was accepted.');
            } catch (\RuntimeException $exception) {
                $this->assertSame('Unsafe archive entry.', $exception->getMessage());
            } finally {
                $archives->clean($workspace);
            }
        }
    }

    public function test_sensitive_operations_are_rate_limited_and_external_parameters_rejected(): void
    {
        $this->confirm();
        $this->postJson('/api/admin/backups', ['path' => '/arbitrary/database', 'command' => 'anything'])->assertUnprocessable();
        $this->travel(2)->minutes();
        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/admin/reauthenticate', ['password' => 'incorrect'])->assertUnprocessable();
        }
        $this->postJson('/api/admin/reauthenticate', ['password' => 'incorrect'])->assertTooManyRequests();
    }
}
