<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\DonationCampaignService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

class DonationCampaignController extends Controller
{
    public function __construct(private readonly DonationCampaignService $campaign) {}

    public function publicCampaign(): JsonResponse
    {
        return response()->json(['data' => $this->campaign->view()])->header('Cache-Control', 'no-store');
    }

    public function administration(): JsonResponse
    {
        return response()->json(['data' => $this->campaign->view(true)])->header('Cache-Control', 'no-store');
    }

    public function history(Request $request): JsonResponse
    {
        $request->validate(['page' => ['sometimes', 'integer', 'between:1,10000']]);

        return response()->json(['data' => $this->campaign->history()])->header('Cache-Control', 'no-store');
    }

    public function update(Request $request): JsonResponse
    {
        $changes = $request->validate([
            'version' => ['required', 'integer:strict', 'min:1'],
            'goal_minor' => ['required', 'integer:strict', 'between:100,'.DonationCampaignService::GOAL_MAXIMUM],
            'purpose' => ['sometimes', 'required', 'string', 'max:1200', 'not_regex:/[<>\x00-\x08\x0B\x0C\x0E-\x1F]/u'],
        ], attributes: ['version' => 'versión', 'goal_minor' => 'meta', 'purpose' => 'propósito']);
        $this->onlyFields($request, ['version', 'goal_minor', 'purpose']);

        return response()->json(['data' => $this->campaign->update($changes, $request->user()->id)]);
    }

    public function transition(Request $request, string $action): JsonResponse
    {
        $data = $request->validate(['version' => ['required', 'integer:strict', 'min:1']]);
        $this->onlyFields($request, ['version']);

        return response()->json(['data' => $this->campaign->transition($action, $data['version'], $request->user()->id)]);
    }

    public function checkout(Request $request): JsonResponse
    {
        $data = $request->validate([
            'amount_minor' => ['required', 'integer:strict', 'between:'.DonationCampaignService::MINIMUM.','.DonationCampaignService::MAXIMUM],
        ], ['amount_minor.between' => 'El aporte de prueba debe estar entre 1 y 500 USD.'], ['amount_minor' => 'monto']);
        $this->onlyFields($request, ['amount_minor']);

        return response()->json(['checkout_url' => $this->campaign->start($data['amount_minor'])], 201)->header('Cache-Control', 'no-store');
    }

    public function webhook(Request $request): Response
    {
        $this->campaign->confirm($request->getContent(), $request->header('Stripe-Signature', ''));

        return response()->noContent();
    }

    private function onlyFields(Request $request, array $fields): void
    {
        abort_if(array_diff(array_keys($request->all()), $fields), 422, 'La solicitud incluye datos no admitidos.');
    }
}
