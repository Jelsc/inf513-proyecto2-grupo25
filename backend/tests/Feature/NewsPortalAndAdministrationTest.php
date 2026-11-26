<?php

namespace Tests\Feature;

use App\Models\News;
use App\Models\User;
use Illuminate\Foundation\Http\Middleware\ValidateCsrfToken;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class NewsPortalAndAdministrationTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutMiddleware(ValidateCsrfToken::class);
    }

    public function test_public_portal_only_returns_published_news_and_hides_draft_detail(): void
    {
        News::query()->create([
            'title' => 'Jornada de investigación',
            'slug' => 'jornada-de-investigacion',
            'summary' => 'Encuentro abierto a la comunidad.',
            'body' => 'Contenido publicado.',
            'status' => 'published',
            'published_at' => now(),
        ]);
        News::query()->create([
            'title' => 'Anuncio en preparación',
            'slug' => 'anuncio-en-preparacion',
            'summary' => 'Todavía no debe mostrarse.',
            'body' => 'Texto de borrador.',
            'status' => 'draft',
        ]);

        $this->getJson('/api/portal/home')
            ->assertOk()
            ->assertJsonPath('data.presentation.title', 'Repositorio académico')
            ->assertJsonPath('data.featured_academic_content', [])
            ->assertJsonCount(1, 'data.news')
            ->assertJsonPath('data.news.0.slug', 'jornada-de-investigacion')
            ->assertDontSee('Anuncio en preparación');

        $this->getJson('/api/portal/news/anuncio-en-preparacion')
            ->assertNotFound()
            ->assertJsonPath('message', 'La noticia solicitada no está disponible.');
    }

    public function test_public_news_search_only_matches_published_items(): void
    {
        News::query()->create([
            'title' => 'Taller de extensión', 'slug' => 'taller-de-extension',
            'summary' => 'Una actividad para la comunidad.', 'body' => 'Inscripciones abiertas.',
            'status' => 'published', 'published_at' => now(),
        ]);
        News::query()->create([
            'title' => 'Taller interno', 'slug' => 'taller-interno',
            'summary' => 'Borrador interno.', 'body' => 'Taller privado.', 'status' => 'draft',
        ]);

        $this->getJson('/api/portal/home?search=Taller')
            ->assertOk()
            ->assertJsonCount(1, 'data.news')
            ->assertJsonPath('data.news.0.title', 'Taller de extensión');
    }

    public function test_visitors_members_and_inactive_staff_cannot_manage_news(): void
    {
        $this->getJson('/api/admin/news')->assertUnauthorized();
        $news = News::query()->create([
            'title' => 'Draft announcement', 'slug' => 'draft-announcement',
            'summary' => 'Draft summary', 'body' => 'Draft body', 'status' => 'draft',
        ]);
        foreach (User::MEMBER_ROLES as $role) {
            $this->actingAs(User::factory()->create(['role' => $role]));
            $this->getJson('/api/admin/news')->assertForbidden();
            $this->postJson('/api/admin/news')->assertForbidden();
            $this->patchJson("/api/admin/news/{$news->id}")->assertForbidden();
            $this->postJson("/api/admin/news/{$news->id}/publish")->assertForbidden();
        }

        $inactive = User::factory()->create(['role' => User::STAFF_ROLE, 'is_active' => false]);
        $this->actingAs($inactive)->getJson('/api/admin/news')->assertUnauthorized();
        $this->postJson("/api/admin/news/{$news->id}/publish")->assertUnauthorized();
    }

    public function test_administrator_can_create_edit_and_publish_news_without_an_approval_step(): void
    {
        $admin = User::factory()->create(['role' => 'administrator']);
        $this->actingAs($admin)->getJson('/api/admin/news')->assertOk();
        $created = $this->postJson('/api/admin/news', [
            'title' => 'Jornada académica',
            'summary' => 'Resumen inicial.',
            'body' => 'Contenido inicial.',
        ])->assertCreated()
            ->assertJsonPath('data.slug', 'jornada-academica')
            ->assertJsonPath('data.status', 'draft')
            ->assertJsonPath('data.published_at', null);
        $id = $created->json('data.id');

        $this->getJson('/api/portal/home')->assertJsonCount(0, 'data.news');

        $this->postJson("/api/admin/news/$id/publish")
            ->assertOk()
            ->assertJsonPath('data.status', 'published')
            ->assertJsonStructure(['data' => ['published_at']]);
        $this->getJson('/api/portal/news/jornada-academica')
            ->assertOk()
            ->assertJsonPath('data.body', 'Contenido inicial.');

        $this->putJson("/api/admin/news/$id", [
            'title' => 'Jornada de investigación',
            'summary' => 'Resumen actualizado.',
            'body' => 'Contenido actualizado.',
        ])->assertOk()
            ->assertJsonPath('data.slug', 'jornada-de-investigacion')
            ->assertJsonPath('data.status', 'published')
            ->assertJsonPath('data.body', 'Contenido actualizado.');

        $this->getJson('/api/portal/news/jornada-de-investigacion')
            ->assertOk()
            ->assertJsonPath('data.summary', 'Resumen actualizado.');
        $this->getJson('/api/portal/news/jornada-academica')->assertNotFound();
    }

    public function test_administrative_staff_can_list_create_edit_and_publish_news(): void
    {
        $staff = User::factory()->create(['role' => User::STAFF_ROLE]);
        $id = $this->actingAs($staff)->postJson('/api/admin/news', [
            'title' => 'Community workshop',
            'summary' => 'Workshop schedule',
            'body' => 'Registration opens on Monday.',
        ])->assertCreated()->assertJsonPath('data.status', 'draft')->json('data.id');

        $this->getJson('/api/admin/news')->assertOk()->assertJsonPath('data.0.id', $id);
        $this->patchJson("/api/admin/news/$id", [
            'title' => 'Community workshop',
            'summary' => 'Workshop schedule',
            'body' => 'Registration opens on Tuesday.',
        ])->assertOk()->assertJsonPath('data.body', 'Registration opens on Tuesday.');
        $this->getJson('/api/portal/news/community-workshop')->assertNotFound();

        $this->postJson("/api/admin/news/$id/publish")->assertOk()->assertJsonPath('data.status', 'published');
        $this->getJson('/api/portal/news/community-workshop')->assertOk()
            ->assertJsonPath('data.body', 'Registration opens on Tuesday.');
    }

    public function test_news_validation_messages_are_in_spanish(): void
    {
        $admin = User::factory()->create(['role' => 'administrator']);

        $this->actingAs($admin)->postJson('/api/admin/news', [
            'title' => '', 'summary' => '', 'body' => '',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['title', 'summary', 'body'])
            ->assertJsonPath('errors.title.0', 'El campo título es obligatorio.')
            ->assertJsonPath('errors.summary.0', 'El campo resumen es obligatorio.')
            ->assertJsonPath('errors.body.0', 'El campo contenido es obligatorio.');
    }
}
