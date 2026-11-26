<?php

namespace Tests\Feature;

use App\Models\AcademicProduct;
use App\Models\News;
use Database\Seeders\P2DemoSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class P2DemoSeederTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        app()->detectEnvironment(fn () => 'local');
        putenv('DEMO_DATA_ENABLED=1');
        putenv('DEMO_SEED_PASSWORD=temporary-test-password');
        $_ENV['DEMO_DATA_ENABLED'] = '1';
        $_ENV['DEMO_SEED_PASSWORD'] = 'temporary-test-password';
        config(['academic.disk' => 'academic_private']);
        Storage::fake('academic_private');
    }

    protected function tearDown(): void
    {
        putenv('DEMO_DATA_ENABLED');
        putenv('DEMO_SEED_PASSWORD');
        unset($_ENV['DEMO_DATA_ENABLED'], $_ENV['DEMO_SEED_PASSWORD']);
        parent::tearDown();
    }

    public function test_seed_is_repeatable_without_overwriting_edited_content_or_password_and_file_is_real(): void
    {
        $this->seed(P2DemoSeeder::class);
        $passwordHash = DB::table('users')->where('email', 'demo.admin@example.test')->value('password');
        News::where('slug', 'demo-p2-gestion-estrategica')->update(['title' => '[DEMOSTRACIÓN] Título editado localmente']);
        $file = DB::table('academic_product_files')->where('path', 'demo/p2/DEMO-P2-001/v1.pdf')->first();

        $this->seed(P2DemoSeeder::class);

        $this->assertSame(3, DB::table('users')->where('email', 'like', 'demo.%@example.test')->count());
        $this->assertSame(4, DB::table('news')->where('slug', 'like', 'demo-p2-%')->count());
        $this->assertSame('[DEMOSTRACIÓN] Título editado localmente', News::where('slug', 'demo-p2-gestion-estrategica')->value('title'));
        $this->assertSame($passwordHash, DB::table('users')->where('email', 'demo.admin@example.test')->value('password'));
        $this->assertSame(3, AcademicProduct::count());
        $this->assertSame('published', AcademicProduct::where('code', 'DEMO-P2-001')->value('status'));
        $this->assertNotNull(AcademicProduct::where('code', 'DEMO-P2-001')->value('current_release_id'));
        $this->assertDatabaseHas('publication_authorizations', ['academic_product_id' => AcademicProduct::where('code', 'DEMO-P2-001')->value('id'), 'declaration_version' => 'demo-local-fictitious-v1']);
        Storage::disk('academic_private')->assertExists($file->path);
        $bytes = Storage::disk('academic_private')->get($file->path);
        $this->assertSame(strlen($bytes), (int) $file->size_bytes);
        $this->assertSame(hash('sha256', $bytes), $file->sha256);
        $this->assertStringStartsWith('%PDF-1.4', $bytes);
        $this->assertSame(0, DB::table('repository_metrics')->where('metric_key', 'like', 'demo.%')->count());
    }

    public function test_seed_is_rejected_without_local_enablement(): void
    {
        putenv('DEMO_DATA_ENABLED=0');
        $_ENV['DEMO_DATA_ENABLED'] = '0';
        $this->expectException(\RuntimeException::class);
        $this->seed(P2DemoSeeder::class);
    }
}
