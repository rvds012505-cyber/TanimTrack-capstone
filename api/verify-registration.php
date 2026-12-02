<?php
declare(strict_types=1);

require __DIR__ . '/sms-service.php';

require_method('POST');
$data = read_json_request();
$mobile = normalize_mobile_number(is_string($data['mobile_number'] ?? null) ? $data['mobile_number'] : '');
$code = is_string($data['otp'] ?? null) ? trim($data['otp']) : '';
$otpSettings = sms_otp_settings();
$errors = [];
if ($mobile === null) {
    $errors['mobile_number'] = 'Enter the mobile number used to register.';
}
if (!sms_otp_code_is_valid($code, $otpSettings['length'])) {
    $errors['otp'] = 'Enter the six-digit verification code.';
}
if ($errors !== []) {
    json_response(['success' => false, 'message' => 'Please enter a valid mobile number and verification code.', 'errors' => $errors], 422);
}

start_app_session();
if (session_user() !== null) {
    json_response(['success' => false, 'message' => 'Sign out before verifying a new account.'], 409);
}
if (pending_profile_user_id() !== null) {
    json_response(['success' => false, 'message' => 'Finish the pending profile setup before registering another account.'], 409);
}

$pdo = pdo_connection();
$pdo->beginTransaction();
try {
    $lookup = $pdo->prepare(
        'SELECT id, full_name, mobile_number, email, password_hash, otp_hash, expires_at, attempts,
                privacy_policy_version, terms_version, consented_at
         FROM registration_otps
         WHERE mobile_number = :mobile_number
           AND consumed_at IS NULL
           AND attempts < :max_attempts
         ORDER BY id DESC
         LIMIT 1
         FOR UPDATE'
    );
    $lookup->execute([
        'mobile_number' => $mobile,
        'max_attempts' => $otpSettings['max_attempts'],
    ]);
    $pending = $lookup->fetch();
    if ($pending === false) {
        $pdo->commit();
        json_response(['success' => false, 'message' => 'The code is invalid or has expired. Request a new code.'], 422);
    }
    if ($pending['privacy_policy_version'] !== APP_PRIVACY_POLICY_VERSION
        || $pending['terms_version'] !== APP_TERMS_VERSION
        || $pending['consented_at'] === null
    ) {
        $pdo->commit();
        json_response([
            'success' => false,
            'message' => 'Your pending registration predates the current policy consent. Start registration again and accept both current documents.',
        ], 409);
    }

    $expiresAt = DateTimeImmutable::createFromFormat(
        '!Y-m-d H:i:s',
        (string) $pending['expires_at'],
        new DateTimeZone('UTC')
    );
    if ($expiresAt === false || $expiresAt <= new DateTimeImmutable('now', new DateTimeZone('UTC'))) {
        $pdo->prepare('UPDATE registration_otps SET consumed_at = UTC_TIMESTAMP() WHERE id = :id')
            ->execute(['id' => $pending['id']]);
        $pdo->commit();
        json_response(['success' => false, 'message' => 'The code is invalid or has expired. Request a new code.'], 422);
    }

    if (!password_verify($code, (string) $pending['otp_hash'])) {
        $attempts = (int) $pending['attempts'] + 1;
        $pdo->prepare(
            'UPDATE registration_otps
             SET attempts = :attempts,
                 consumed_at = IF(:attempts_for_lock >= :max_attempts, UTC_TIMESTAMP(), consumed_at)
             WHERE id = :id'
        )->execute([
            'attempts' => $attempts,
            'attempts_for_lock' => $attempts,
            'max_attempts' => $otpSettings['max_attempts'],
            'id' => $pending['id'],
        ]);
        $pdo->commit();
        json_response(['success' => false, 'message' => 'The code is invalid or has expired. Request a new code.'], 422);
    }

    $insert = $pdo->prepare(
        'INSERT INTO users (full_name, mobile_number, email, password_hash)
         VALUES (:full_name, :mobile_number, :email, :password_hash)'
    );
    $insert->execute([
        'full_name' => $pending['full_name'],
        'mobile_number' => $pending['mobile_number'],
        'email' => $pending['email'],
        'password_hash' => $pending['password_hash'],
    ]);
    $userId = (int) $pdo->lastInsertId();
    $consent = $pdo->prepare(
        'INSERT INTO privacy_consents (user_id, policy_key, policy_version, accepted_at)
         VALUES (:user_id, :policy_key, :policy_version, :accepted_at)'
    );
    $consent->execute([
        'user_id' => $userId,
        'policy_key' => 'privacy_policy',
        'policy_version' => $pending['privacy_policy_version'],
        'accepted_at' => $pending['consented_at'],
    ]);
    $consent->execute([
        'user_id' => $userId,
        'policy_key' => 'terms',
        'policy_version' => $pending['terms_version'],
        'accepted_at' => $pending['consented_at'],
    ]);
    $pdo->prepare('UPDATE registration_otps SET consumed_at = UTC_TIMESTAMP() WHERE id = :id')
        ->execute(['id' => $pending['id']]);
    $pdo->commit();
} catch (PDOException $error) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    if ($error->getCode() === '23000') {
        json_response([
            'success' => false,
            'message' => 'An account with this email address or mobile number already exists. Start registration again with different details.',
        ], 409);
    }
    error_log('TanimTrack registration verification failed: ' . $error->getMessage());
    json_response(['success' => false, 'message' => 'Unable to verify the code right now. Please try again.'], 500);
} catch (Throwable $error) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('TanimTrack registration verification failed: ' . $error->getMessage());
    json_response(['success' => false, 'message' => 'Unable to verify the code right now. Please try again.'], 500);
}

try {
    begin_profile_setup_session($userId);
} catch (Throwable $error) {
    error_log('TanimTrack profile setup session could not be started: ' . $error->getMessage());
    json_response([
        'success' => false,
        'message' => 'Your account was created, but setup could not be opened. Sign in to resume profile setup.',
    ], 500);
}

json_response([
    'success' => true,
    'message' => 'Your phone number is verified. Complete your profile setup before signing in.',
    'profile_setup_required' => true,
], 201);
