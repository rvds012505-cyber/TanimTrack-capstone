<?php
declare(strict_types=1);

require __DIR__ . '/sms-service.php';

require_method('POST');
$data = read_json_request();
$action = is_string($data['action'] ?? null) ? $data['action'] : '';
$mobile = normalize_mobile_number(is_string($data['mobile_number'] ?? null) ? $data['mobile_number'] : '');
if ($mobile === null) {
    json_response(['success' => false, 'message' => 'Enter a valid Philippine mobile number.'], 422);
}

$otpSettings = sms_otp_settings();

if ($action === 'send') {
    if (!otp_sms_configured()) {
        json_response([
            'success' => false,
            'message' => 'SMS delivery is not configured in the backend. Please contact support.',
        ], 503);
    }

    $pdo = pdo_connection();
    $genericResponse = [
        'success' => true,
        'message' => 'For privacy, TanimTrack cannot confirm whether a number is registered. If it is and TextBee accepts the request, a reset code may arrive; SMS delivery is not confirmed.',
        'expires_in_seconds' => $otpSettings['expiry_minutes'] * 60,
        'resend_after_seconds' => $otpSettings['resend_cooldown_seconds'],
    ];

    try {
        $pdo->beginTransaction();
        $lookup = $pdo->prepare(
            'SELECT id FROM users
             WHERE mobile_number = :mobile_number
             LIMIT 1
             FOR UPDATE'
        );
        $lookup->execute(['mobile_number' => $mobile]);
        $user = $lookup->fetch();
        if ($user === false) {
            $pdo->commit();
            json_response($genericResponse);
        }

        $userId = (int) $user['id'];
        $limits = $pdo->prepare(
            'SELECT COUNT(*) AS recent_count, MAX(created_at) AS latest_created
             FROM password_reset_otps
             WHERE user_id = :user_id AND created_at >= UTC_TIMESTAMP() - INTERVAL 1 HOUR'
        );
        $limits->execute(['user_id' => $userId]);
        $rate = $limits->fetch();
        $recentCount = (int) ($rate['recent_count'] ?? 0);
        $latestCreated = is_string($rate['latest_created'] ?? null) ? strtotime($rate['latest_created'] . ' UTC') : false;
        if (
            $recentCount >= 5
            || ($latestCreated !== false && $latestCreated > time() - $otpSettings['resend_cooldown_seconds'])
        ) {
            $pdo->commit();
            json_response($genericResponse);
        }

        $code = generate_sms_otp($otpSettings['length']);
        $codeHash = password_hash($code, PASSWORD_DEFAULT);
        if ($codeHash === false) {
            throw new RuntimeException('Password reset code hashing failed.');
        }
        $expiresAt = otp_expiry_utc($otpSettings['expiry_minutes']);

        $pdo->prepare(
            'UPDATE password_reset_otps
             SET consumed_at = IF(consumed_at IS NULL, UTC_TIMESTAMP(), consumed_at),
                 verified_token_hash = NULL,
                 verified_until = NULL
             WHERE user_id = :user_id'
        )->execute(['user_id' => $userId]);
        $pdo->prepare(
            'DELETE FROM password_reset_otps
             WHERE user_id = :user_id AND created_at < UTC_TIMESTAMP() - INTERVAL 1 DAY'
        )->execute(['user_id' => $userId]);
        $insert = $pdo->prepare(
            'INSERT INTO password_reset_otps
                (user_id, code_hash, expires_at, last_sent_at, sms_status)
             VALUES
                (:user_id, :code_hash, :expires_at, UTC_TIMESTAMP(), :sms_status)'
        );
        $insert->execute([
            'user_id' => $userId,
            'code_hash' => $codeHash,
            'expires_at' => $expiresAt,
            'sms_status' => 'pending',
        ]);
        $otpId = (int) $pdo->lastInsertId();
        $pdo->commit();
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        error_log('TanimTrack password reset request could not be prepared (' . get_class($error) . ').');
        json_response($genericResponse);
    }

    try {
        $smsResult = send_otp_sms($mobile, $code, 'password reset', $otpSettings['expiry_minutes']);
        record_otp_sms_result($pdo, 'password_reset_otps', $otpId, $smsResult);
    } catch (Throwable $error) {
        $failure = sms_failure_result($error);
        try {
            $pdo->beginTransaction();
            $pdo->prepare('UPDATE password_reset_otps SET consumed_at = UTC_TIMESTAMP() WHERE id = :id')
                ->execute(['id' => $otpId]);
            record_otp_sms_result($pdo, 'password_reset_otps', $otpId, $failure);
            $pdo->commit();
        } catch (Throwable $recordError) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            error_log('TanimTrack password reset SMS result could not be recorded (' . $failure['error_code'] . ', ' . get_class($recordError) . ').');
        }
        error_log('TanimTrack password reset SMS request failed (' . $failure['error_code'] . ').');
    }

    json_response($genericResponse);
}

if ($action === 'verify') {
    $code = is_string($data['otp'] ?? null) ? trim($data['otp']) : '';
    if (!sms_otp_code_is_valid($code, $otpSettings['length'])) {
        json_response(['success' => false, 'message' => 'Enter the six-digit reset code.'], 422);
    }

    $pdo = pdo_connection();
    $pdo->beginTransaction();
    try {
        $lookup = $pdo->prepare(
            'SELECT requests.id, requests.user_id, requests.code_hash, requests.expires_at, requests.attempts
             FROM password_reset_otps AS requests
             INNER JOIN users ON users.id = requests.user_id
             WHERE users.mobile_number = :mobile_number
               AND requests.consumed_at IS NULL
               AND requests.attempts < :max_attempts
             ORDER BY requests.id DESC
             LIMIT 1
             FOR UPDATE'
        );
        $lookup->execute([
            'mobile_number' => $mobile,
            'max_attempts' => $otpSettings['max_attempts'],
        ]);
        $reset = $lookup->fetch();
        if ($reset === false) {
            $pdo->commit();
            json_response(['success' => false, 'message' => 'The code is invalid or has expired. Request a new code.'], 422);
        }

        $expiresAt = DateTimeImmutable::createFromFormat('!Y-m-d H:i:s', (string) $reset['expires_at'], new DateTimeZone('UTC'));
        if ($expiresAt === false || $expiresAt <= new DateTimeImmutable('now', new DateTimeZone('UTC'))) {
            $pdo->prepare('UPDATE password_reset_otps SET consumed_at = UTC_TIMESTAMP() WHERE id = :id')
                ->execute(['id' => $reset['id']]);
            $pdo->commit();
            json_response(['success' => false, 'message' => 'The code is invalid or has expired. Request a new code.'], 422);
        }

        $storedHash = (string) $reset['code_hash'];
        $codeIsValid = password_verify($code, $storedHash);
        if (!$codeIsValid && preg_match('/^[a-f0-9]{64}$/iD', $storedHash) === 1) {
            $codeIsValid = hash_equals(strtolower($storedHash), hash('sha256', $code));
        }
        if (!$codeIsValid) {
            $attempts = (int) $reset['attempts'] + 1;
            $update = $pdo->prepare(
                'UPDATE password_reset_otps
                 SET attempts = :attempts,
                     consumed_at = IF(:attempts_for_lock >= :max_attempts, UTC_TIMESTAMP(), consumed_at)
                 WHERE id = :id'
            );
            $update->execute([
                'attempts' => $attempts,
                'attempts_for_lock' => $attempts,
                'max_attempts' => $otpSettings['max_attempts'],
                'id' => $reset['id'],
            ]);
            $pdo->commit();
            json_response(['success' => false, 'message' => 'The code is invalid or has expired. Request a new code.'], 422);
        }

        $resetToken = bin2hex(random_bytes(32));
        $tokenHash = hash('sha256', $resetToken);
        $pdo->prepare(
            'UPDATE password_reset_otps
             SET consumed_at = UTC_TIMESTAMP(),
                 verified_token_hash = :verified_token_hash,
                 verified_until = UTC_TIMESTAMP() + INTERVAL 5 MINUTE
             WHERE id = :id'
        )->execute([
            'verified_token_hash' => $tokenHash,
            'id' => $reset['id'],
        ]);
        $pdo->commit();
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        error_log('TanimTrack password reset code verification failed (' . get_class($error) . ').');
        json_response(['success' => false, 'message' => 'Unable to verify the reset code right now. Please try again.'], 500);
    }

    json_response([
        'success' => true,
        'message' => 'The code is verified. Set your new password to complete the reset.',
        'reset_token' => $resetToken,
        'expires_in_seconds' => 300,
    ]);
}

if ($action !== 'reset') {
    json_response(['success' => false, 'message' => 'Choose a valid password reset action.'], 422);
}

$resetToken = is_string($data['reset_token'] ?? null) ? trim($data['reset_token']) : '';
$password = is_string($data['password'] ?? null) ? $data['password'] : '';
$errors = [];
if (preg_match('/^[a-f0-9]{64}$/iD', $resetToken) !== 1) {
    $errors['reset_token'] = 'Verify a valid reset code before choosing a new password.';
}
if (strlen($password) < 8 || strlen($password) > 72
    || preg_match('/[A-Z]/', $password) !== 1
    || preg_match('/[a-z]/', $password) !== 1
    || preg_match('/[0-9]/', $password) !== 1
    || preg_match('/[^\p{L}\p{N}\s]/u', $password) !== 1
    || preg_match('/\s/u', $password) === 1
) {
    $errors['password'] = 'Password must meet the account password requirements.';
}
if ($errors !== []) {
    json_response(['success' => false, 'message' => 'Please correct the reset information.', 'errors' => $errors], 422);
}

$pdo = pdo_connection();
$pdo->beginTransaction();
try {
    $lookup = $pdo->prepare(
        'SELECT requests.id, requests.user_id
         FROM password_reset_otps AS requests
         INNER JOIN users ON users.id = requests.user_id
         WHERE users.mobile_number = :mobile_number
           AND requests.verified_token_hash = :token_hash
           AND requests.verified_until > UTC_TIMESTAMP()
         ORDER BY requests.id DESC
         LIMIT 1
         FOR UPDATE'
    );
    $lookup->execute([
        'mobile_number' => $mobile,
        'token_hash' => hash('sha256', $resetToken),
    ]);
    $reset = $lookup->fetch();
    if ($reset === false) {
        $pdo->commit();
        json_response(['success' => false, 'message' => 'Reset authorization is invalid or has expired. Verify a new reset code.'], 422);
    }

    $passwordHash = password_hash($password, PASSWORD_DEFAULT);
    if ($passwordHash === false) {
        throw new RuntimeException('Password reset password hashing failed.');
    }
    $pdo->prepare('UPDATE users SET password_hash = :password_hash WHERE id = :user_id')
        ->execute(['password_hash' => $passwordHash, 'user_id' => $reset['user_id']]);
    $pdo->prepare(
        'UPDATE password_reset_otps
         SET consumed_at = IF(consumed_at IS NULL, UTC_TIMESTAMP(), consumed_at),
             verified_token_hash = NULL,
             verified_until = NULL
         WHERE user_id = :user_id'
    )->execute(['user_id' => $reset['user_id']]);
    $pdo->commit();
} catch (Throwable $error) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('TanimTrack password reset failed (' . get_class($error) . ').');
    json_response(['success' => false, 'message' => 'Unable to reset the password right now.'], 500);
}

json_response(['success' => true, 'message' => 'Your password has been reset. You can sign in now.']);
