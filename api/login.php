<?php
declare(strict_types=1);

require __DIR__ . '/common.php';

function verify_tanimtrack_turnstile_token(string $token, string $secret): ?bool
{
    $request = curl_init('https://challenges.cloudflare.com/turnstile/v0/siteverify');
    if ($request === false) {
        error_log('TanimTrack Turnstile request could not be initialized.');
        return null;
    }

    curl_setopt_array($request, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => http_build_query([
            'secret' => $secret,
            'response' => $token,
        ]),
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 5,
        CURLOPT_TIMEOUT => 10,
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_HTTPHEADER => ['Accept: application/json', 'Content-Type: application/x-www-form-urlencoded'],
    ]);
    $responseBody = curl_exec($request);
    $httpStatus = (int) curl_getinfo($request, CURLINFO_RESPONSE_CODE);
    $curlErrorNumber = curl_errno($request);
    curl_close($request);

    if (!is_string($responseBody) || $curlErrorNumber !== 0 || $httpStatus !== 200) {
        error_log('TanimTrack Turnstile verification service request failed (HTTP ' . $httpStatus . ', cURL ' . $curlErrorNumber . ').');
        return null;
    }

    try {
        $verification = json_decode($responseBody, true, 16, JSON_THROW_ON_ERROR);
    } catch (JsonException $error) {
        error_log('TanimTrack Turnstile verification service returned invalid JSON.');
        return null;
    }

    return is_array($verification) && ($verification['success'] ?? false) === true;
}

require_method('POST');
$data = read_json_request();

$identifier = is_string($data['identifier'] ?? null)
    ? trim($data['identifier'])
    : (is_string($data['mobile_number'] ?? null) ? trim($data['mobile_number']) : '');
$mobile = normalize_mobile_number($identifier);
$email = filter_var(strtolower($identifier), FILTER_VALIDATE_EMAIL) !== false
    ? strtolower($identifier)
    : null;
$password = is_string($data['password'] ?? null) ? $data['password'] : '';
$errors = [];
if ($mobile === null && $email === null) {
    $errors['identifier'] = 'Enter the email address or mobile number used to register your account.';
}
if ($password === '' || strlen($password) > 72) {
    $errors['password'] = 'Enter your password.';
}
if ($errors !== []) {
    json_response(['success' => false, 'message' => 'Please enter a valid email address or mobile number and password.', 'errors' => $errors], 422);
}

$turnstileToken = is_string($data['turnstile_token'] ?? null) ? trim($data['turnstile_token']) : '';
$turnstileSecret = getenv('TURNSTILE_SECRET_KEY');
if ($turnstileToken === '' || strlen($turnstileToken) > 2048 || !is_string($turnstileSecret) || trim($turnstileSecret) === '') {
    json_response(['success' => false, 'message' => 'Complete human verification before signing in.'], 403);
}

$turnstileVerified = verify_tanimtrack_turnstile_token($turnstileToken, $turnstileSecret);
if ($turnstileVerified === null) {
    json_response(['success' => false, 'message' => 'Human verification is temporarily unavailable. Please try again.'], 503);
}
if (!$turnstileVerified) {
    json_response(['success' => false, 'message' => 'Human verification failed. Please try again.'], 403);
}

$statement = pdo_connection()->prepare(
    'SELECT id, full_name, password_hash, role, profile_setup_completed_at
     FROM users
     WHERE mobile_number = :mobile_number OR email = :email
     LIMIT 1'
);
$statement->execute([
    'mobile_number' => $mobile,
    'email' => $email,
]);
$user = $statement->fetch();
if ($user === false || !password_verify($password, (string) $user['password_hash'])) {
    json_response(['success' => false, 'message' => 'The email/mobile number or password is incorrect.'], 401);
}

if ($user['profile_setup_completed_at'] === null) {
    start_app_session();
    if (session_user() !== null) {
        json_response(['success' => false, 'message' => 'Sign out before resuming profile setup.'], 409);
    }
    try {
        begin_profile_setup_session((int) $user['id']);
    } catch (Throwable $error) {
        error_log('TanimTrack profile setup session could not be resumed: ' . $error->getMessage());
        json_response(['success' => false, 'message' => 'Unable to resume profile setup right now. Please try again.'], 500);
    }
    json_response([
        'success' => false,
        'profile_setup_required' => true,
        'message' => 'Complete your profile setup before signing in.',
    ], 403);
}

start_app_session();
clear_pending_profile_setup();
session_regenerate_id(true);
$_SESSION['user_id'] = (int) $user['id'];
$_SESSION['full_name'] = (string) $user['full_name'];
$_SESSION['role'] = (string) $user['role'];

json_response([
    'success' => true,
    'message' => 'You are signed in.',
    'user' => ['id' => (int) $user['id'], 'full_name' => (string) $user['full_name'], 'role' => (string) $user['role']],
]);
