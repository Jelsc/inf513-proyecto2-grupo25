<?php

return [
    'test_enabled' => env('DONATIONS_TEST_ENABLED', false),
    'stripe_test_key' => env('DONATIONS_STRIPE_TEST_KEY'),
    'stripe_test_signing_secret' => env('DONATIONS_STRIPE_TEST_SIGNING_SECRET'),
];
