<?php

namespace Tests\Feature;

use App\Models\News;
use App\Models\User;
use App\Services\NewsService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class NewsCompositionTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('news_photos');
    }

    public function test_committing_blocks_preserves_order_caption_alt_search_and_single_cover(): void
    {
        $news = $this->article('noticia');
        $editor = "/api/admin/news/{$news->id}";
        $public = "/api/portal/news/{$news->slug}";
        $this->actingAs(User::factory()->create(['role' => User::STAFF_ROLE]));
        $legacy = $this->upload($news, 20, false);
        $picked = $this->upload($news, 24);
        $textOnly = $this->article('solo-texto');
        $draft = $this->article('borrador', 'draft');
        $draftPhoto = $this->upload($draft, 25);

        $this->getJson('/api/portal/home?search=texto%20anterior')
            ->assertOk()->assertJsonCount(2, 'data.news');
        $this->getJson("$public/photos/$picked")->assertNotFound();
        $this->getJson("/api/portal/news/{$draft->slug}/photos/$draftPhoto")->assertNotFound();
        $this->getJson("$editor/photos/$picked")->assertOk()->assertHeader('Cache-Control', 'no-store, private');
        $this->getJson($public)
            ->assertJsonPath('data.composition', null)
            ->assertJsonPath('data.photos.0.id', $legacy)
            ->assertJsonCount(1, 'data.photos')->assertJsonMissingPath('data.edit_token');
        $this->getJson('/api/portal/home?search=noticia')->assertJsonPath('data.news.0.cover_photo.id', $legacy);
        $this->getJson('/api/portal/home?search=solo-texto')
            ->assertJsonPath('data.news.0.id', $textOnly->id)->assertJsonPath('data.news.0.cover_photo', null);

        $payload = $this->layout($news->fresh(), [
            ['type' => 'text', 'text' => 'Primer párrafo'],
            ['type' => 'photo', 'photo_id' => $legacy, 'caption' => 'Contexto en el salón', 'alt_text' => 'Alumnado sentado'],
            ['type' => 'text', 'text' => 'Último tramo de lectura'],
            ['type' => 'photo', 'photo_id' => $picked, 'alt_text' => 'Entrada del edificio'],
        ], $picked);
        $this->putJson($editor, $payload)->assertOk()->assertJsonPath('data.cover_photo_id', $picked);
        $this->getJson($public)->assertOk()
            ->assertJsonPath('data.body', "Primer párrafo\n\nÚltimo tramo de lectura")
            ->assertJsonPath('data.composition.blocks.1.caption', 'Contexto en el salón')
            ->assertJsonMissingPath('data.composition.blocks.1.alt_text')
            ->assertJsonPath('data.composition.blocks.2.text', 'Último tramo de lectura')
            ->assertJsonPath('data.composition.blocks.3.photo_id', $picked);
        $this->getJson('/api/portal/home?search=tramo')
            ->assertJsonCount(1, 'data.news')
            ->assertJsonPath('data.news.0.cover_photo', ['id' => $picked, 'alt_text' => 'Entrada del edificio'])
            ->assertJsonMissingPath('data.news.0.photos')
            ->assertJsonMissingPath('data.news.0.composition')
            ->assertJsonMissingPath('data.news.0.body');
        $this->get("$public/photos/$picked")->assertOk()->assertHeader('Content-Type', 'image/png');
        $this->deleteJson("$editor/photos/$picked?pending=1")->assertNotFound();
        $this->putJson($editor, $payload)->assertConflict();
    }

    public function test_pending_ownership_and_invalid_references_leave_the_public_article_intact(): void
    {
        $news = $this->article('publicada');
        $other = $this->article('otra');
        $editor = "/api/admin/news/{$news->id}";
        $public = "/api/portal/news/{$news->slug}";
        $staff = User::factory()->create(['role' => User::STAFF_ROLE]);
        $administrator = User::factory()->create(['role' => 'administrator']);
        $this->actingAs($staff);
        $committed = $this->upload($news, 20, false);
        $foreign = $this->upload($other, 21, false);
        $pending = $this->upload($news, 22);
        $this->assertSame($pending, $this->upload($news, 22));
        $this->getJson('/api/admin/news')->assertJsonMissing(['id' => $pending]);
        $this->getJson("$public/photos/$pending")->assertNotFound();
        $blocks = [['type' => 'text', 'text' => 'Texto editado'], ['type' => 'photo', 'photo_id' => $pending]];

        $this->actingAs($administrator);
        $this->getJson("$editor/photos/$pending")->assertNotFound();
        $this->deleteJson("$editor/photos/$pending?pending=1")->assertNotFound();
        $this->putJson($editor, $this->layout($news->fresh(), $blocks, $pending))->assertUnprocessable();
        $this->actingAs($staff);
        $this->putJson($editor, $this->layout($news->fresh(), $blocks, $foreign))
            ->assertUnprocessable()->assertJsonValidationErrors('cover_photo_id');
        $this->putJson($editor, $this->layout($news->fresh(), [$blocks[0], ['type' => 'photo', 'photo_id' => $foreign]], $foreign))
            ->assertUnprocessable()->assertJsonValidationErrors('composition.blocks.1');
        $this->putJson($editor, $this->layout($news->fresh(), [...$blocks, $blocks[1]], $pending))
            ->assertUnprocessable()->assertJsonValidationErrors('composition.blocks.2');
        $this->putJson($editor, $this->layout($news->fresh(), array_fill(0, 51, $blocks[0]), null))
            ->assertUnprocessable()->assertJsonValidationErrors('composition.blocks');
        $oversized = ['type' => 'text', 'text' => str_repeat('a', 25000)];
        $this->putJson($editor, $this->layout($news->fresh(), [$oversized, $oversized], null))
            ->assertUnprocessable()->assertJsonValidationErrors('composition');
        $this->putJson($editor, $this->layout($news->fresh(), $blocks, $pending) + ['title' => str_repeat('a', 181)])
            ->assertUnprocessable();
        $this->getJson($public)->assertJsonPath('data.body', 'Texto anterior')->assertJsonPath('data.photos.0.id', $committed);
        Storage::disk('news_photos')->assertExists([$pending, $committed, $foreign]);
        $this->getJson("$public/photos/$pending")->assertNotFound();

        DB::beginTransaction();
        app(NewsService::class)->update($news, $this->layout($news->fresh(), $blocks, $pending), $staff->id);
        DB::rollBack();
        $this->getJson($public)->assertJsonPath('data.body', 'Texto anterior')->assertJsonPath('data.photos.0.id', $committed);
        Storage::disk('news_photos')->assertExists([$pending, $committed]);
        $this->getJson("$public/photos/$pending")->assertNotFound();

        $this->putJson($editor, $this->layout($news->fresh(), $blocks, $pending))->assertOk();
        Storage::disk('news_photos')->assertMissing($committed);
        $this->getJson("$public/photos/$committed")->assertNotFound();
        $this->getJson("$public/photos/$pending")->assertOk();
    }

    public function test_pending_capacity_expiry_and_legacy_updates(): void
    {
        $news = $this->article('legado');
        $editor = "/api/admin/news/{$news->id}";
        $this->actingAs(User::factory()->create(['role' => 'administrator']));
        $photo = $this->upload($news, 20, false);
        $staged = array_map(fn (int $width) => $this->upload($news, $width), range(21, 25));
        $this->post("$editor/photos", ['photo' => UploadedFile::fake()->image('photo.png', 26, 16), 'pending' => '1'], ['Accept' => 'application/json'])
            ->assertUnprocessable();
        $this->travel(25)->hours();
        $this->getJson("$editor/photos/{$staged[0]}")->assertNotFound();
        $this->upload($news, 26);
        Storage::disk('news_photos')->assertMissing($staged);
        $this->patchJson($editor, ['body' => 'Se conserva el formato anterior.'])->assertOk()->assertJsonPath('data.composition', null);

        $this->putJson($editor, $this->layout($news->fresh(), [
            ['type' => 'text', 'text' => 'Inicio'],
            ['type' => 'photo', 'photo_id' => $photo, 'caption' => 'Pie de foto'],
            ['type' => 'text', 'text' => 'Cierre'],
        ], $photo))->assertOk();
        $this->patchJson($editor, ['body' => 'Texto de un cliente anterior.'])
            ->assertOk()->assertJsonPath('data.composition.blocks.0.text', 'Texto de un cliente anterior.')
            ->assertJsonPath('data.composition.blocks.1.caption', 'Pie de foto');
        $this->deleteJson("$editor/photos/$photo")->assertNoContent();
        $this->getJson('/api/portal/home?search=legado')->assertJsonPath('data.news.0.cover_photo', null);
    }

    public function test_text_only_composition_can_be_created_atomically_as_a_draft(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'administrator']));
        $data = [
            'title' => 'Borrador en bloques',
            'summary' => 'Resumen',
            'body' => 'Compatibilidad de texto',
            'composition' => ['version' => 1, 'blocks' => [['type' => 'text', 'text' => 'Primero'], ['type' => 'text', 'text' => 'Segundo']]],
            'cover_photo_id' => null,
            'edit_token' => null,
        ];
        $this->postJson('/api/admin/news', [...$data, 'cover_photo_id' => '11111111-1111-4111-8111-111111111111'])
            ->assertUnprocessable()->assertJsonValidationErrors('cover_photo_id');
        $this->assertDatabaseCount('news', 0);
        $this->postJson('/api/admin/news', $data)->assertCreated()
            ->assertJsonPath('data.status', 'draft')
            ->assertJsonPath('data.body', "Primero\n\nSegundo")
            ->assertJsonPath('data.composition.blocks.1.text', 'Segundo');
        $this->getJson('/api/portal/news/borrador-en-bloques')->assertNotFound();
    }

    private function article(string $slug, string $status = 'published'): News
    {
        return News::query()->create([
            'title' => ucfirst($slug),
            'slug' => $slug,
            'summary' => 'Resumen',
            'body' => 'Texto anterior',
            'status' => $status,
            'published_at' => $status === 'published' ? now() : null,
        ]);
    }

    private function upload(News $news, int $width, bool $pending = true): string
    {
        return $this->post("/api/admin/news/{$news->id}/photos", [
            'photo' => UploadedFile::fake()->image("photo-$width.png", $width, 16),
            'pending' => $pending ? '1' : '0',
        ], ['Accept' => 'application/json'])->assertCreated()->json('data.id');
    }

    private function layout(News $news, array $blocks, ?string $cover): array
    {
        return ['composition' => ['version' => 1, 'blocks' => $blocks], 'cover_photo_id' => $cover, 'edit_token' => $news->edit_token];
    }
}
