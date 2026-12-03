<?php
declare(strict_types=1);

function verify_turnstile(string $action): void
{
    $secret = trim((string) getenv('TURNSTILE_SECRET_KEY'));
    if ($secret === '') {
        if (getenv('TURNSTILE_REQUIRED') === '1') {
            error_log('TanimTrack Turnstile secret is missing.');
            json_response(['success' => false, 'message' => 'Verification is temporarily unavailable.'], 503);
        }
        return;
    }

    $token = $_SERVER['HTTP_X_TURNSTILE_TOKEN'] ?? '';
    if ($token === '' || strlen($token) > 2048) {
        json_response(['success' => false, 'message' => 'Complete the security check and try again.'], 403);
    }
    $fields = ['secret' => $secret, 'response' => $token];
    // Behind a reverse proxy the peer is the proxy. Omit the optional IP unless the peer is the client.
    $peer = $_SERVER['REMOTE_ADDR'] ?? '';
    if (!isset($_SERVER['HTTP_X_FORWARDED_FOR']) && filter_var($peer, FILTER_VALIDATE_IP)) {
        $fields['remoteip'] = $peer;
    }

    $request = curl_init('https://challenges.cloudflare.com/turnstile/v0/siteverify');
    curl_setopt_array($request, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => http_build_query($fields),
        CURLOPT_HTTPHEADER => ['Content-Type: application/x-www-form-urlencoded'],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 3,
        CURLOPT_TIMEOUT => 8,
    ]);
    $body = curl_exec($request);
    $status = (int) curl_getinfo($request, CURLINFO_RESPONSE_CODE);
    curl_close($request);
    $result = is_string($body) ? json_decode($body, true) : null;
    if ($status !== 200 || !is_bool($result['success'] ?? null)) {
        error_log('TanimTrack Turnstile verification unavailable, HTTP ' . $status);
        json_response(['success' => false, 'message' => 'Verification is temporarily unavailable. Try again.'], 503);
    }
    if (!$result['success'] || ($result['action'] ?? null) !== $action) {
        json_response(['success' => false, 'message' => 'The security check failed. Please try again.'], 403);
    }
}
