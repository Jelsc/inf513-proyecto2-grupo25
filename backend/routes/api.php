<?php

use App\Http\Controllers\Api\AcademicProductController;
use App\Http\Controllers\Api\AcademicProductFileController;
use App\Http\Controllers\Api\AcademicProductOriginController;
use App\Http\Controllers\Api\AcademicProductWorkflowController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\BackupController;
use App\Http\Controllers\Api\CatalogTaxonomyController;
use App\Http\Controllers\Api\DonationCampaignController;
use App\Http\Controllers\Api\ExtensionRecordController;
use App\Http\Controllers\Api\ExtensionTypeController;
use App\Http\Controllers\Api\GovernanceController;
use App\Http\Controllers\Api\NavigationMenuController;
use App\Http\Controllers\Api\NewsManagementController;
use App\Http\Controllers\Api\NewsPhotoController;
use App\Http\Controllers\Api\PasswordRecoveryController;
use App\Http\Controllers\Api\PortalController;
use App\Http\Controllers\Api\ProductExportController;
use App\Http\Controllers\Api\PublicationController;
use App\Http\Controllers\Api\RepositoryMetricsController;
use App\Http\Controllers\Api\ResearchProjectController;
use App\Http\Controllers\Api\UserManagementController;
use App\Http\Middleware\AuditMutation;
use App\Http\Middleware\EnsureActiveAccount;
use App\Http\Middleware\RequireRecentPassword;
use Illuminate\Support\Facades\Route;
use Laravel\Sanctum\Http\Middleware\EnsureFrontendRequestsAreStateful;

Route::get('/health', function () {
    return response()->json([
        'status' => 'ok',
        'service' => 'academic-repository-api',
    ]);
});

Route::get('/navigation-menu', [NavigationMenuController::class, 'index']);
Route::get('/institutional-settings', [GovernanceController::class, 'settings']);

Route::middleware('throttle:5,1')->post('/login', [AuthController::class, 'login']);
Route::middleware('throttle:5,1')->post('/forgot-password', [PasswordRecoveryController::class, 'request']);
Route::middleware('throttle:5,1')->post('/reset-password', [PasswordRecoveryController::class, 'reset']);
Route::get('/portal/home', [PortalController::class, 'home']);
Route::get('/portal/products', [PortalController::class, 'searchProducts']);
Route::get('/portal/product-filters', [PortalController::class, 'productFilterOptions']);
Route::get('/portal/news/{slug}', [PortalController::class, 'showNews']);
Route::get('/portal/news/{slug}/photos/{photoId}', [NewsPhotoController::class, 'showPublished'])->whereUuid('photoId');
Route::get('/portal/products/{code}', [PortalController::class, 'showProduct']);
Route::get('/portal/products/{code}/file', [PortalController::class, 'downloadProductFile']);
Route::get('/portal/donation-campaign', [DonationCampaignController::class, 'publicCampaign']);
Route::post('/portal/donation-campaign/checkout', [DonationCampaignController::class, 'checkout'])
    ->middleware('throttle:5,1,donation-checkout')->withoutMiddleware(AuditMutation::class);
Route::post('/webhooks/stripe-donations', [DonationCampaignController::class, 'webhook'])
    ->withoutMiddleware([EnsureFrontendRequestsAreStateful::class, AuditMutation::class]);
Route::middleware('throttle:60,1')->get('/metrics/page-visits', [RepositoryMetricsController::class, 'pageVisitCount']);
Route::middleware('throttle:30,1')->post('/metrics/page-visits', [RepositoryMetricsController::class, 'pageVisit']);

Route::middleware(['auth:sanctum', EnsureActiveAccount::class])->group(function () {
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::get('/user', [AuthController::class, 'current']);
    Route::middleware('can:manage-donation-campaign')->prefix('admin/donation-campaign')->controller(DonationCampaignController::class)->group(function () {
        Route::get('/', 'administration');
        Route::get('/goal-history', 'history');
        Route::patch('/', 'update');
        Route::post('/{action}', 'transition')->whereIn('action', ['publish', 'close']);
    });
    Route::middleware('can:manage-governance')->group(function () {
        Route::post('/admin/reauthenticate', [BackupController::class, 'confirmPassword'])->middleware('throttle:5,1');
        Route::get('/admin/backups', [BackupController::class, 'index']);
        Route::get('/admin/backups/{backup}/history', [BackupController::class, 'history'])->whereUuid('backup');
        Route::middleware([RequireRecentPassword::class, 'throttle:5,1'])->group(function () {
            Route::post('/admin/backups', [BackupController::class, 'create']);
            Route::post('/admin/backups/{backup}/restore', [BackupController::class, 'restore'])->whereUuid('backup');
            Route::get('/admin/backups/{backup}/download', [BackupController::class, 'download'])->whereUuid('backup');
        });
    });
    Route::middleware('can:manage-governance')->prefix('admin')->controller(GovernanceController::class)->group(function () {
        Route::get('/navigation', 'menu');
        Route::patch('/navigation/{item}', 'updateMenu');
        Route::get('/institutional-settings', 'settings');
        Route::patch('/institutional-settings', 'updateSettings');
    });

    Route::middleware('can:read-operations')->get('/admin/action-audits', [GovernanceController::class, 'audits']);
    Route::middleware('can:read-operations')->get('/admin/reports', [RepositoryMetricsController::class, 'reports']);
    Route::middleware(['can:manage-governance', 'throttle:5,1'])->get('/admin/reports/products.csv', ProductExportController::class);
    Route::middleware('can:manage-governance')->get('/admin/login-events', [RepositoryMetricsController::class, 'loginEvents']);

    Route::middleware('can:use-author-workspace')->group(function () {
        Route::get('/catalog/products', [AcademicProductController::class, 'index']);
        Route::controller(PublicationController::class)->prefix('catalog/products/{product}')->group(function () {
            Route::get('/publication', 'history');
            Route::post('/authorization', 'authorize');
            Route::post('/releases', 'create');
            Route::patch('/releases/{release}', 'update')->whereNumber('release');
            Route::post('/releases/{release}/file', 'upload')->whereNumber('release');
            Route::post('/releases/{release}/{action}', 'transition')->whereNumber('release')->whereIn('action', ['submit', 'revise', 'observe', 'reject', 'approve', 'publish']);
            Route::post('/publication-requests', 'requestChange');
            Route::post('/publication-requests/{changeRequest}/decision', 'decide')->middleware('can:manage-catalog')->whereNumber('changeRequest');
            Route::post('/withdraw', 'withdraw')->middleware('can:manage-catalog');
        });
        Route::post('/catalog/products', [AcademicProductController::class, 'store']);
        Route::put('/catalog/products/{product}', [AcademicProductController::class, 'update']);
        Route::patch('/catalog/products/{product}', [AcademicProductController::class, 'update']);
        Route::get('/catalog/products/{product}/files', [AcademicProductFileController::class, 'index']);
        Route::post('/catalog/products/{product}/files', [AcademicProductFileController::class, 'store']);
        Route::patch('/catalog/products/{product}/files/{fileId}/primary', [AcademicProductFileController::class, 'makePrimary']);
        Route::post('/catalog/products/{product}/files/{fileId}/archive', [AcademicProductFileController::class, 'archive']);
        Route::get('/catalog/products/{product}/files/{fileId}/download', [AcademicProductFileController::class, 'download']);
        Route::get('/catalog/products/{product}/history', [AcademicProductWorkflowController::class, 'history']);
        Route::post('/catalog/products/{product}/submit', [AcademicProductWorkflowController::class, 'submit']);
        Route::post('/catalog/products/{product}/revise', [AcademicProductWorkflowController::class, 'revise']);
        Route::get('/catalog/taxonomies', [CatalogTaxonomyController::class, 'index']);

        Route::get('/research/projects', [ResearchProjectController::class, 'index']);
        Route::get('/research/projects/{project}', [ResearchProjectController::class, 'show']);
        Route::post('/research/projects', [ResearchProjectController::class, 'store']);
        Route::put('/research/projects/{project}', [ResearchProjectController::class, 'update']);
        Route::patch('/research/projects/{project}', [ResearchProjectController::class, 'update']);
        Route::get('/research/projects/{project}/origins', [AcademicProductOriginController::class, 'research']);
        Route::post('/research/projects/{project}/origins', [AcademicProductOriginController::class, 'research']);
        Route::delete('/research/projects/{project}/origins/{origin}', [AcademicProductOriginController::class, 'research'])->whereUuid('origin');

        Route::get('/extension/types', [ExtensionTypeController::class, 'index']);
        Route::get('/extension/product-options', [ExtensionRecordController::class, 'productOptions']);
        Route::get('/extension/records/{record}/product-options', [ExtensionRecordController::class, 'productOptions']);
        Route::get('/extension/records', [ExtensionRecordController::class, 'index']);
        Route::get('/extension/records/{record}', [ExtensionRecordController::class, 'show']);
        Route::post('/extension/records', [ExtensionRecordController::class, 'store']);
        Route::put('/extension/records/{record}', [ExtensionRecordController::class, 'update']);
        Route::patch('/extension/records/{record}', [ExtensionRecordController::class, 'update']);
        Route::get('/extension/records/{record}/origins', [AcademicProductOriginController::class, 'extension']);
        Route::post('/extension/records/{record}/origins', [AcademicProductOriginController::class, 'extension']);
        Route::delete('/extension/records/{record}/origins/{origin}', [AcademicProductOriginController::class, 'extension'])->whereUuid('origin');
    });

    Route::middleware('can:review-submissions')->prefix('admin/catalog')->group(function () {
        Route::get('/review-queue', [AcademicProductWorkflowController::class, 'reviewQueue']);
        Route::get('/origin-review', [AcademicProductOriginController::class, 'reviewQueue']);
        Route::post('/origin-review/{origin}/decision', [AcademicProductOriginController::class, 'decide'])->whereUuid('origin');
        Route::post('/products/{product}/observe', [AcademicProductWorkflowController::class, 'observe']);
        Route::post('/products/{product}/reject', [AcademicProductWorkflowController::class, 'reject']);
        Route::post('/products/{product}/approve', [AcademicProductWorkflowController::class, 'approve']);
        Route::get('/products/{product}/review-evidence', [AcademicProductWorkflowController::class, 'reviewEvidence']);
        Route::get('/products/{product}/review-evidence/{fileId}/download', [AcademicProductWorkflowController::class, 'reviewDownload'])->whereNumber('fileId');
        Route::post('/products/{product}/releases/{release}/review/{action}', [PublicationController::class, 'reviewCandidate'])->whereNumber('release')->whereIn('action', ['observe', 'reject', 'approve']);
    });
    Route::middleware('can:publish-catalog-products')->prefix('admin/catalog/products/{product}')->group(function () {
        Route::post('/publish', [AcademicProductWorkflowController::class, 'publish']);
        Route::post('/releases/{release}/review/publish', [PublicationController::class, 'publishCandidate'])->whereNumber('release');
    });

    Route::middleware('can:manage-classifications')->prefix('admin/catalog/taxonomies')->group(function () {
        Route::get('/{taxonomy}', [CatalogTaxonomyController::class, 'administrationIndex'])
            ->whereIn('taxonomy', ['product-types', 'research-lines', 'subject-areas']);
        Route::post('/{taxonomy}', [CatalogTaxonomyController::class, 'store'])
            ->whereIn('taxonomy', ['product-types', 'research-lines', 'subject-areas']);
        Route::put('/{taxonomy}/{taxonomyId}', [CatalogTaxonomyController::class, 'update'])
            ->whereIn('taxonomy', ['product-types', 'research-lines', 'subject-areas']);
        Route::patch('/{taxonomy}/{taxonomyId}', [CatalogTaxonomyController::class, 'update'])
            ->whereIn('taxonomy', ['product-types', 'research-lines', 'subject-areas']);
    });

    Route::middleware('can:manage-classifications')->prefix('admin/extension/types')->group(function () {
        Route::get('/', [ExtensionTypeController::class, 'administrationIndex']);
        Route::post('/', [ExtensionTypeController::class, 'store']);
        Route::put('/{extensionType}', [ExtensionTypeController::class, 'update']);
        Route::patch('/{extensionType}', [ExtensionTypeController::class, 'update']);
    });

    Route::middleware('can:manage-users')->prefix('admin/users')->group(function () {
        Route::get('/', [UserManagementController::class, 'index']);
        Route::post('/', [UserManagementController::class, 'store']);
        Route::put('/{user}', [UserManagementController::class, 'update']);
        Route::patch('/{user}', [UserManagementController::class, 'update']);
    });

    Route::middleware('can:manage-news')->prefix('admin/news')->group(function () {
        Route::get('/', [NewsManagementController::class, 'index']);
        Route::post('/', [NewsManagementController::class, 'store']);
        Route::put('/{newsItem}', [NewsManagementController::class, 'update']);
        Route::patch('/{newsItem}', [NewsManagementController::class, 'update']);
        Route::post('/{newsItem}/publish', [NewsManagementController::class, 'publish']);
        Route::post('/{newsItem}/photos', [NewsPhotoController::class, 'store']);
        Route::get('/{newsItem}/photos/{photoId}', [NewsPhotoController::class, 'show'])->whereUuid('photoId');
        Route::delete('/{newsItem}/photos/{photoId}', [NewsPhotoController::class, 'destroy'])->whereUuid('photoId');
    });
});
