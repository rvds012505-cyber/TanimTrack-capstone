<?php
declare(strict_types=1);

require __DIR__ . '/sms-service.php';

require_method('POST');
start_app_session();
$account = session_user();
if ($account === null) {
    json_response(['success' => false, 'message' => 'Authentication is required.'], 401);
}

$data = read_json_request();
$action = is_string($data['action'] ?? null) ? $data['action'] : '';
$settings = sms_otp_settings();
$sessionKey = 'profile_phone_change';
$rateKey = 'profile_phone_change_requests';

if ($action === 'send') {
    $mobile = normalize_mobile_number(is_string($data['mobile_number'] ?? null) ? $data['mobile_number'] : '');
    if ($mobile === null) {
        json_response(['success' => false, 'message' => 'Enter a valid Philippine mobile number.'], 422);
    }
    if (!otp_sms_configured()) {
        json_response(['success' => false, 'message' => 'Phone number verification is currently unavailable.'], 503);
    }

    $pdo = pdo_connection();
    $currentQuery = $pdo->prepare('SELECT mobile_number, preferred_language FROM users WHERE id = :id LIMIT 1');
    $currentQuery->execute(['id' => $account['id']]);
    $currentUser = $currentQuery->fetch();
    if (!is_array($currentUser) || !is_string($currentUser['mobile_number'] ?? null)) {
        json_response(['success' => false, 'message' => 'Your session has expired. Please sign in again.'], 401);
    }
    $currentMobile = $currentUser['mobile_number'];
    if ($mobile === $currentMobile) {
        json_response(['success' => false, 'message' => 'This is already your current phone number.'], 422);
    }

    $duplicateQuery = $pdo->prepare(
        'SELECT id FROM users WHERE mobile_number = :mobile_number AND id <> :id LIMIT 1'
    );
    $duplicateQuery->execute(['mobile_number' => $mobile, 'id' => $account['id']]);
    if ($duplicateQuery->fetchColumn() !== false) {
        json_response(['success' => false, 'message' => 'The new phone number is already linked to another account.'], 409);
    }

    $now = time();
    $recentRequests = $_SESSION[$rateKey] ?? [];
    if (!is_array($recentRequests)) {
        $recentRequests = [];
    }
    $recentRequests = array_values(array_filter(
        $recentRequests,
        static fn (mixed $timestamp): bool => is_int($timestamp) && $timestamp > $now - 3600 && $timestamp <= $now
    ));
    if (count($recentRequests) >= 5) {
        json_response(['success' => false, 'message' => 'Too many verification code requests. Try again later.'], 429);
    }

    $pending = $_SESSION[$sessionKey] ?? null;
    if (
        is_array($pending)
        && ($pending['mobile_number'] ?? null) === $mobile
        && is_int($pending['sent_at'] ?? null)
        && $pending['sent_at'] > $now - $settings['resend_cooldown_seconds']
    ) {
        json_response(['success' => false, 'message' => 'Please wait before requesting another verification code.'], 429);
    }

    $code = generate_sms_otp($settings['length']);
    $codeHash = password_hash($code, PASSWORD_DEFAULT);
    if ($codeHash === false) {
        error_log('TanimTrack profile phone verification code hashing failed.');
        json_response(['success' => false, 'message' => 'Unable to request a verification code. Please try again.'], 500);
    }

    $_SESSION[$sessionKey] = [
        'mobile_number' => $mobile,
        'code_hash' => $codeHash,
        'expires_at' => $now + ($settings['expiry_minutes'] * 60),
        'sent_at' => $now,
        'attempts' => 0,
    ];
    $recentRequests[] = $now;
    $_SESSION[$rateKey] = $recentRequests;

    try {
        $language = $currentUser['preferred_language'] === 'Filipino' ? 'Filipino' : 'English';
        send_otp_sms($mobile, $code, 'phone change', $settings['expiry_minutes'], $language);
    } catch (Throwable $error) {
        unset($_SESSION[$sessionKey]);
        $failure = sms_failure_result($error);
        error_log('TanimTrack profile phone verification SMS failed (' . $failure['error_code'] . ').');
        json_response(['success' => false, 'message' => 'Phone number verification is currently unavailable.'], 503);
    }

    json_response([
        'success' => true,
        'message' => 'A verification code was requested. SMS delivery is not guaranteed.',
        'expires_in_seconds' => $settings['expiry_minutes'] * 60,
        'resend_after_seconds' => $settings['resend_cooldown_seconds'],
    ]);
}

if ($action === 'verify') {
    $code = is_string($data['otp'] ?? null) ? trim($data['otp']) : '';
    $pending = $_SESSION[$sessionKey] ?? null;
    if (
        !is_array($pending)
        || !is_string($pending['mobile_number'] ?? null)
        || !is_string($pending['code_hash'] ?? null)
        || !is_int($pending['expires_at'] ?? null)
    ) {
        json_response(['success' => false, 'message' => 'The verification code is invalid or has expired. Request a new code.'], 422);
    }
    if ($pending['expires_at'] <= time()) {
        unset($_SESSION[$sessionKey]);
        json_response(['success' => false, 'message' => 'The verification code is invalid or has expired. Request a new code.'], 422);
    }

    $attempts = (int) ($pending['attempts'] ?? 0) + 1;
    if (!sms_otp_code_is_valid($code, $settings['length']) || !password_verify($code, $pending['code_hash'])) {
        if ($attempts >= $settings['max_attempts']) {
            unset($_SESSION[$sessionKey]);
        } else {
            $pending['attempts'] = $attempts;
            $_SESSION[$sessionKey] = $pending;
        }
        json_response(['success' => false, 'message' => 'The verification code is invalid or has expired. Request a new code.'], 422);
    }

    $pdo = pdo_connection();
    try {
        $pdo->beginTransaction();
        $duplicateQuery = $pdo->prepare(
            'SELECT id FROM users
             WHERE mobile_number = :mobile_number AND id <> :id
             LIMIT 1 FOR UPDATE'
        );
        $duplicateQuery->execute([
            'mobile_number' => $pending['mobile_number'],
            'id' => $account['id'],
        ]);
        if ($duplicateQuery->fetchColumn() !== false) {
            $pdo->rollBack();
            unset($_SESSION[$sessionKey]);
            json_response(['success' => false, 'message' => 'The new phone number is already linked to another account.'], 409);
        }

        $update = $pdo->prepare('UPDATE users SET mobile_number = :mobile_number WHERE id = :id');
        $update->execute([
            'mobile_number' => $pending['mobile_number'],
            'id' => $account['id'],
        ]);
        if ($update->rowCount() === 0) {
            $currentQuery = $pdo->prepare('SELECT id FROM users WHERE id = :id LIMIT 1');
            $currentQuery->execute(['id' => $account['id']]);
            if ($currentQuery->fetchColumn() === false) {
                $pdo->rollBack();
                unset($_SESSION[$sessionKey]);
                json_response(['success' => false, 'message' => 'Your session has expired. Please sign in again.'], 401);
            }
        }
        $pdo->commit();
    } catch (PDOException $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        unset($_SESSION[$sessionKey]);
        if ($error->getCode() === '23000') {
            json_response(['success' => false, 'message' => 'The new phone number is already linked to another account.'], 409);
        }
        error_log('TanimTrack profile phone update failed: ' . $error->getMessage());
        json_response(['success' => false, 'message' => 'Unable to update your phone number. Please try again.'], 503);
    }

    $mobile = $pending['mobile_number'];
    unset($_SESSION[$sessionKey]);
    json_response(['success' => true, 'mobile_number' => $mobile]);
}

json_response(['success' => false, 'message' => 'Choose a valid phone verification action.'], 422);
