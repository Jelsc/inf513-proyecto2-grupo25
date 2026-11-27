<?php

namespace App\Providers;

use App\Models\AcademicProduct;
use App\Models\AcademicProductFile;
use App\Models\ExtensionRecord;
use App\Models\ExtensionType;
use App\Models\InstitutionalSetting;
use App\Models\NavigationItem;
use App\Models\News;
use App\Models\ProductRelease;
use App\Models\ProductType;
use App\Models\PublicationRequest;
use App\Models\ResearchLine;
use App\Models\ResearchProject;
use App\Models\SubjectArea;
use App\Models\User;
use App\Services\ActionAuditService;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        $this->app->scoped(ActionAuditService::class);
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        foreach ([User::class, NavigationItem::class, InstitutionalSetting::class,
            ProductType::class, ResearchLine::class, SubjectArea::class,
            AcademicProduct::class, AcademicProductFile::class, ProductRelease::class,
            PublicationRequest::class, News::class, ResearchProject::class,
            ExtensionRecord::class, ExtensionType::class] as $model) {
            $model::saved(function (Model $record): void {
                $audit = app(ActionAuditService::class);
                if ($audit->capturing) {
                    $audit->record($record->wasRecentlyCreated ? 'created' : 'updated', $record->getTable(), $record->getKey(), before: $record->getOriginal(), after: $record->getAttributes());
                }
            });
        }
        ResetPassword::createUrlUsing(function (User $user, string $token): string {
            $origin = rtrim(config('publication.frontend_origin'), '/');
            if (! filter_var($origin, FILTER_VALIDATE_URL) || ! in_array(parse_url($origin, PHP_URL_SCHEME), ['http', 'https'], true)
                || parse_url($origin, PHP_URL_USER) || parse_url($origin, PHP_URL_QUERY) || parse_url($origin, PHP_URL_FRAGMENT)) {
                throw new \RuntimeException('A trusted FRONTEND_ORIGIN is required.');
            }

            return $origin.'/reset-password?'.http_build_query(['token' => $token, 'email' => $user->email]);
        });
        Gate::define('manage-governance', fn (User $user): bool => $user->is_active && $user->isAdministrator());
        Gate::define('manage-users', fn (User $user): bool => $user->canReviewSubmissions());
        Gate::define('review-submissions', fn (User $user): bool => $user->canReviewSubmissions());
        Gate::define('publish-catalog-products', fn (User $user): bool => $user->canPublishCatalogProducts());
        Gate::define('read-operations', fn (User $user): bool => $user->canReviewSubmissions());
        Gate::define('manage-donation-campaign', fn (User $user): bool => $user->is_active && $user->isAdministrator());
        Gate::define('use-author-workspace', fn (User $user): bool => $user->canUseAuthorWorkspace());
        Gate::define('manage-news', fn (User $user): bool => $user->is_active && ($user->isAdministrator() || $user->isAdministrativeStaff()));
        Gate::define('manage-catalog', fn (User $user): bool => $user->is_active && $user->isAdministrator());
        Gate::define('manage-classifications', fn (User $user): bool => $user->is_active && ($user->isAdministrator() || $user->isAdministrativeStaff()));
    }
}
