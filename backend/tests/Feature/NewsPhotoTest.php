<?php

namespace Tests\Feature;

use App\Models\News;
use App\Models\User;
use App\Services\NewsPhotoService;
use Illuminate\Foundation\Http\Middleware\ValidateCsrfToken;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class NewsPhotoTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutMiddleware(ValidateCsrfToken::class);
        Storage::fake('news_photos');
    }

    public function test_staff_can_attach_to_drafts_and_only_published_photos_are_public(): void
    {
        $staff = User::factory()->create(['role' => User::STAFF_ROLE]);
        $draft = $this->news('draft');
        $other = $this->news('published', 'other');
        $base = "/api/admin/news/{$draft->id}/photos";
        $photo = $this->photo('png');
        $id = $this->actingAs($staff)->post($base, ['photo' => $photo, 'alt_text' => 'Opening workshop'], ['Accept' => 'application/json'])
            ->assertCreated()->assertJsonPath('data.alt_text', 'Opening workshop')->json('data.id');
        $public = "/api/portal/news/{$draft->slug}/photos/$id";

        Storage::disk('news_photos')->assertExists($id);
        $this->getJson('/api/admin/news')->assertJsonPath('data.0.photos.0.id', $id);
        $this->get("$base/$id")->assertOk()->assertHeader('Content-Type', 'image/png');
        $this->get("/api/admin/news/{$other->id}/photos/$id")->assertNotFound();
        $this->get($public)->assertNotFound();
        $this->get("/api/portal/news/{$other->slug}/photos/$id")->assertNotFound();
        $this->postJson("/api/admin/news/{$draft->id}/publish")->assertOk();

        app('auth')->forgetGuards();
        $this->get($public)->assertOk()->assertHeader('Content-Type', 'image/png')
            ->assertHeader('X-Content-Type-Options', 'nosniff')->assertHeader('Cache-Control', 'no-store, private');
        $this->getJson("/api/portal/news/{$draft->slug}")->assertJsonPath('data.photos.0.id', $id);

        $this->actingAs(User::factory()->create(['role' => 'administrator']))->deleteJson("$base/$id")->assertNoContent();
        Storage::disk('news_photos')->assertMissing($id);
        $this->get($public)->assertNotFound();
    }

    public function test_mutations_and_direct_reads_keep_existing_role_restrictions(): void
    {
        $news = $this->news('draft');
        $base = "/api/admin/news/{$news->id}/photos";
        $id = $this->actingAs(User::factory()->create(['role' => 'administrator']))
            ->post($base, ['photo' => $this->photo('jpg')], ['Accept' => 'application/json'])->assertCreated()->json('data.id');

        app('auth')->forgetGuards();
        $this->getJson("$base/$id")->assertUnauthorized();
        $this->deleteJson("$base/$id")->assertUnauthorized();
        $this->postJson($base)->assertUnauthorized();

        foreach (User::MEMBER_ROLES as $role) {
            $this->actingAs(User::factory()->create(['role' => $role]));
            $this->getJson("$base/$id")->assertForbidden();
            $this->deleteJson("$base/$id")->assertForbidden();
            $this->postJson($base)->assertForbidden();
        }

        $this->actingAs(User::factory()->create(['role' => User::STAFF_ROLE, 'is_active' => false]));
        $this->getJson("$base/$id")->assertUnauthorized();
        $this->deleteJson("$base/$id")->assertUnauthorized();
        $this->postJson($base)->assertUnauthorized();
    }

    public function test_five_files_fit_and_retrying_the_same_file_does_not_duplicate_it(): void
    {
        $news = $this->news('draft');
        $base = "/api/admin/news/{$news->id}/photos";
        $this->actingAs(User::factory()->create(['role' => 'administrator']));
        $ids = [];
        foreach (['jpg', 'png', 'webp', 'jpg', 'png'] as $index => $extension) {
            $ids[] = $this->post($base, ['photo' => $this->photo($extension, $index)], ['Accept' => 'application/json'])
                ->assertCreated()->json('data.id');
        }
        $this->post($base, ['photo' => $this->photo('jpg')], ['Accept' => 'application/json'])
            ->assertCreated()->assertJsonPath('data.id', $ids[0]);
        $this->post($base, ['photo' => $this->photo('webp', 7)], ['Accept' => 'application/json'])
            ->assertUnprocessable()->assertJsonValidationErrors('photo');
        $this->assertDatabaseCount('news_photos', 5);
    }

    #[DataProvider('invalidVariants')]
    public function test_rejects_invalid_photo_content(string $variant): void
    {
        $fixture = $this->photo($variant === 'animated WebP' ? 'webp' : 'png');
        $bytes = file_get_contents($fixture->getPathname());
        $invalid = match ($variant) {
            'renamed text' => 'Not an image.',
            'SVG' => '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>',
            'truncated PNG' => substr($bytes, 0, -14),
            'undecodable PNG' => substr_replace($bytes, "\0\0", strpos($bytes, 'IDAT') + 4, 2),
            'animated PNG' => substr_replace($bytes, "\0\0\0\x08acTL\0\0\0\x02\0\0\0\0\xf3\x8d\x93\x70", 33, 0),
            'animated WebP' => 'RIFF'.pack('V', strlen($bytes) + 6).'WEBP'.'VP8X'.pack('V', 10)."\x02".str_repeat("\0", 9).substr($bytes, 12),
            'over 5 MiB' => str_pad($bytes, 5 * 1024 * 1024 + 1, "\0"),
        };
        $news = $this->news('draft');
        $this->actingAs(User::factory()->create(['role' => 'administrator']))
            ->post("/api/admin/news/{$news->id}/photos", ['photo' => UploadedFile::fake()->createWithContent('photo.png', $invalid)], ['Accept' => 'application/json'])
            ->assertUnprocessable()->assertJsonValidationErrors('photo');
        $this->assertDatabaseCount('news_photos', 0);
        $this->assertSame([], Storage::disk('news_photos')->allFiles());
    }

    public static function invalidVariants(): array
    {
        return array_map(fn ($variant) => [$variant], ['renamed text', 'SVG', 'truncated PNG', 'undecodable PNG', 'animated PNG', 'animated WebP', 'over 5 MiB']);
    }

    public function test_files_follow_the_outer_transaction(): void
    {
        $news = $this->news('draft');
        $photos = app(NewsPhotoService::class);
        $disk = Storage::disk('news_photos');

        DB::beginTransaction();
        $aborted = $photos->attach($news, $this->photo('png'), null);
        DB::rollBack();
        $disk->assertMissing($aborted->id);
        $this->assertDatabaseCount('news_photos', 0);

        $saved = $photos->attach($news, $this->photo('png'), null);
        DB::beginTransaction();
        $photos->remove($news, $saved->id);
        DB::rollBack();
        $disk->assertExists($saved->id);
        $this->assertDatabaseCount('news_photos', 1);
    }

    private function photo(string $extension, int $variant = 0): UploadedFile
    {
        $image = imagecreatetruecolor(16 + $variant, 16);
        ob_start();
        match ($extension) {
            'jpg' => imagejpeg($image),
            'png' => imagepng($image),
            'webp' => imagewebp($image),
        };

        return UploadedFile::fake()->createWithContent("photo.$extension", ob_get_clean());
    }

    private function news(string $status, string $slug = 'workshop'): News
    {
        return News::query()->create([
            'title' => 'Workshop',
            'slug' => $slug,
            'summary' => 'Summary',
            'body' => 'Body',
            'status' => $status,
            'published_at' => $status === 'published' ? now() : null,
        ]);
    }
}
