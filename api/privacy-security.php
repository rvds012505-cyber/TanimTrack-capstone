<?php
declare(strict_types=1);

require __DIR__ . '/common.php';

$method = $_SERVER['REQUEST_METHOD'] ?? '';
if (!in_array($method, ['GET', 'POST'], true)) {
    header('Allow: GET, POST');
    json_response(['success' => false, 'message' => 'Method not allowed.'], 405);
}

start_app_session();
$user = session_user();
if ($user === null) {
    json_response(['success' => false, 'message' => 'Authentication is required.'], 401);
}

$pdo = pdo_connection();

if ($method === 'GET') {
    try {
        $currentPolicies = $pdo->query(
            'SELECT policy_key, version FROM policy_versions WHERE is_current = 1'
        )->fetchAll();
        $versions = [];
        foreach ($currentPolicies as $policy) {
            $versions[(string) $policy['policy_key']] = (string) $policy['version'];
        }
        if (($versions['privacy_policy'] ?? null) !== APP_PRIVACY_POLICY_VERSION
            || ($versions['terms'] ?? null) !== APP_TERMS_VERSION
        ) {
            json_response(['success' => false, 'message' => 'Current policy versions are unavailable.'], 503);
        }

        $consentQuery = $pdo->prepare(
            'SELECT policy_key, policy_version, accepted_at
             FROM privacy_consents
             WHERE user_id = :user_id
             ORDER BY accepted_at DESC'
        );
        $consentQuery->execute(['user_id' => $user['id']]);
        $consents = $consentQuery->fetchAll();
        $requestQuery = $pdo->prepare(
            'SELECT request_type, status, created_at
             FROM data_access_requests
             WHERE user_id = :user_id AND request_type = \'access\'
             ORDER BY id DESC
             LIMIT 10'
        );
        $requestQuery->execute(['user_id' => $user['id']]);
        $requests = $requestQuery->fetchAll();

        if (!isset($_SESSION['privacy_csrf_token']) || !is_string($_SESSION['privacy_csrf_token'])) {
            $_SESSION['privacy_csrf_token'] = bin2hex(random_bytes(32));
        }
        json_response([
            'success' => true,
            'current_versions' => $versions,
            'consents' => $consents,
            'requests' => $requests,
            'csrf_token' => $_SESSION['privacy_csrf_token'],
        ]);
    } catch (PDOException $error) {
        error_log('TanimTrack privacy settings lookup failed (' . get_class($error) . ').');
        json_response(['success' => false, 'message' => 'Unable to load privacy settings right now.'], 503);
    }
}

$csrfToken = $_SESSION['privacy_csrf_token'] ?? '';
$submittedToken = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
if (!is_string($csrfToken) || $csrfToken === ''
    || !is_string($submittedToken) || !hash_equals($csrfToken, $submittedToken)
) {
    json_response(['success' => false, 'message' => 'Your session security check expired. Reload this section and try again.'], 403);
}

$data = read_json_request();
$action = is_string($data['action'] ?? null) ? $data['action'] : '';

if ($action === 'accept_policies') {
    if (($data['accepted'] ?? false) !== true
        || ($data['privacy_policy_version'] ?? null) !== APP_PRIVACY_POLICY_VERSION
        || ($data['terms_version'] ?? null) !== APP_TERMS_VERSION
    ) {
        json_response(['success' => false, 'message' => 'Explicitly review and accept both current documents.'], 422);
    }

    try {
        $pdo->beginTransaction();
        $insertConsent = $pdo->prepare(
            'INSERT IGNORE INTO privacy_consents (user_id, policy_key, policy_version, accepted_at)
             VALUES (:user_id, :policy_key, :policy_version, UTC_TIMESTAMP())'
        );
        $insertConsent->execute([
            'user_id' => $user['id'],
            'policy_key' => 'privacy_policy',
            'policy_version' => APP_PRIVACY_POLICY_VERSION,
        ]);
        $insertConsent->execute([
            'user_id' => $user['id'],
            'policy_key' => 'terms',
            'policy_version' => APP_TERMS_VERSION,
        ]);
        $audit = $pdo->prepare(
            'INSERT INTO security_audit_logs (user_id, event_type)
             VALUES (:user_id, :event_type)'
        );
        $audit->execute(['user_id' => $user['id'], 'event_type' => 'policy_consent_recorded']);
        $pdo->commit();
        json_response(['success' => true, 'message' => 'Your current policy acceptance has been recorded.']);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        error_log('TanimTrack policy consent could not be recorded (' . get_class($error) . ').');
        json_response(['success' => false, 'message' => 'Unable to record policy acceptance right now.'], 500);
    }
}

if ($action === 'create_request') {
    $requestType = is_string($data['request_type'] ?? null) ? $data['request_type'] : '';
    if ($requestType !== 'access') {
        json_response(['success' => false, 'message' => 'Choose a valid personal-data request.'], 422);
    }
    try {
        $pdo->beginTransaction();
        $lockUser = $pdo->prepare('SELECT id FROM users WHERE id = :user_id FOR UPDATE');
        $lockUser->execute(['user_id' => $user['id']]);
        $lockedUser = $lockUser->fetch();
        if ($lockedUser === false) {
            $pdo->rollBack();
            destroy_app_session();
            json_response(['success' => false, 'message' => 'Your session has expired. Please sign in again.'], 401);
        }

        $existingRequest = $pdo->prepare(
            'SELECT id FROM data_access_requests
             WHERE user_id = :user_id AND request_type = :request_type
               AND status IN (\'pending\', \'in_review\')
             ORDER BY id DESC LIMIT 1'
        );
        $existingRequest->execute([
            'user_id' => $user['id'],
            'request_type' => $requestType,
        ]);
        $requestId = $existingRequest->fetchColumn();
        $createdRequest = $requestId === false;
        if ($createdRequest) {
            $insertRequest = $pdo->prepare(
                'INSERT INTO data_access_requests (user_id, request_type)
                 VALUES (:user_id, :request_type)'
            );
            $insertRequest->execute([
                'user_id' => $user['id'],
                'request_type' => $requestType,
            ]);
            $requestId = (int) $pdo->lastInsertId();
        }

        if ($createdRequest) {
            $audit = $pdo->prepare(
                'INSERT INTO security_audit_logs (user_id, event_type)
                 VALUES (:user_id, :event_type)'
            );
            $audit->execute(['user_id' => $user['id'], 'event_type' => 'personal_data_access_requested']);
        }
        $pdo->commit();
        json_response([
            'success' => true,
            'request_id' => (int) $requestId,
            'message' => 'Your personal-data request has been recorded for review. No data has been sent yet.',
        ], 201);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        error_log('TanimTrack personal-data request could not be recorded (' . get_class($error) . ').');
        json_response(['success' => false, 'message' => 'Unable to record your request right now.'], 500);
    }
}

if ($action === 'delete_account') {
    $currentPassword = is_string($data['current_password'] ?? null) ? $data['current_password'] : '';
    if ($currentPassword === '' || strlen($currentPassword) > 72) {
        json_response(['success' => false, 'message' => 'Enter your password to confirm account deletion.'], 422);
    }

    $ownedScanImages = [];
    $profilePicture = null;
    try {
        $pdo->beginTransaction();
        $lockUser = $pdo->prepare(
            'SELECT id, password_hash, profile_picture, mobile_number, email
             FROM users
             WHERE id = :user_id
             FOR UPDATE'
        );
        $lockUser->execute(['user_id' => $user['id']]);
        $lockedUser = $lockUser->fetch();
        if ($lockedUser === false) {
            $pdo->rollBack();
            destroy_app_session();
            json_response(['success' => false, 'message' => 'Your session has expired. Please sign in again.'], 401);
        }
        if (!password_verify($currentPassword, (string) $lockedUser['password_hash'])) {
            $pdo->rollBack();
            json_response(['success' => false, 'message' => 'The password is incorrect. Please try again.'], 403);
        }

        $profilePicture = is_string($lockedUser['profile_picture']) ? $lockedUser['profile_picture'] : null;
        $mobileNumber = (string) $lockedUser['mobile_number'];
        $emailAddress = (string) $lockedUser['email'];
        $scanImages = $pdo->prepare(
            'SELECT image_path
             FROM plant_analysis_history
             WHERE user_id = :user_id AND image_path IS NOT NULL'
        );
        $scanImages->execute(['user_id' => $user['id']]);
        $ownedScanImages = $scanImages->fetchAll(PDO::FETCH_COLUMN);

        $pdo->prepare(
            'UPDATE reports
             SET user_id = NULL,
                 author_name = :author_name,
                 author_avatar_url = NULL
             WHERE user_id = :user_id'
        )->execute([
            'author_name' => 'Former TanimTrack user',
            'user_id' => $user['id'],
        ]);

        $pdo->prepare('DELETE FROM farm_activities WHERE user_id = :user_id')
            ->execute(['user_id' => $user['id']]);
        $pdo->prepare('DELETE FROM plant_care_checklist_items WHERE user_id = :user_id')
            ->execute(['user_id' => $user['id']]);
        $pdo->prepare(
            'UPDATE watering_tasks
             SET rescheduled_from_task_id = NULL
             WHERE user_id = :user_id'
        )->execute(['user_id' => $user['id']]);
        $pdo->prepare('DELETE FROM watering_tasks WHERE user_id = :user_id')
            ->execute(['user_id' => $user['id']]);
        $pdo->prepare('DELETE FROM fertilizer_tasks WHERE user_id = :user_id')
            ->execute(['user_id' => $user['id']]);
        $pdo->prepare('DELETE FROM ai_chat_messages WHERE user_id = :user_id')
            ->execute(['user_id' => $user['id']]);
        $pdo->prepare('DELETE FROM ai_conversations WHERE user_id = :user_id')
            ->execute(['user_id' => $user['id']]);
        $pdo->prepare('DELETE FROM watering_plans WHERE user_id = :user_id')
            ->execute(['user_id' => $user['id']]);
        $pdo->prepare('DELETE FROM watering_recommendations WHERE user_id = :user_id')
            ->execute(['user_id' => $user['id']]);
        $pdo->prepare('DELETE FROM fertilizer_recommendations WHERE user_id = :user_id')
            ->execute(['user_id' => $user['id']]);
        $pdo->prepare('DELETE FROM plant_analysis_history WHERE user_id = :user_id')
            ->execute(['user_id' => $user['id']]);
        $pdo->prepare('DELETE FROM plants WHERE user_id = :user_id')
            ->execute(['user_id' => $user['id']]);
        $pdo->prepare(
            'DELETE FROM registration_otps
             WHERE mobile_number = :mobile_number AND email = :email'
        )->execute([
            'mobile_number' => $mobileNumber,
            'email' => $emailAddress,
        ]);

        $pdo->prepare(
            'INSERT INTO security_audit_logs (user_id, event_type)
             VALUES (NULL, :event_type)'
        )->execute(['event_type' => 'account_deleted']);

        $deleteUser = $pdo->prepare('DELETE FROM users WHERE id = :user_id');
        $deleteUser->execute(['user_id' => $user['id']]);
        if ($deleteUser->rowCount() !== 1) {
            throw new RuntimeException('The authenticated account could not be deleted.');
        }
        $pdo->commit();
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        error_log('TanimTrack account deletion failed (' . get_class($error) . ').');
        json_response(['success' => false, 'message' => 'Unable to delete your account right now. Please try again.'], 500);
    }

    if (!destroy_app_session()) {
        error_log('TanimTrack account was deleted, but the current PHP session could not be fully destroyed.');
    }

    $fileCleanupPending = false;
    $ownedFiles = array_unique(array_merge([$profilePicture], $ownedScanImages));
    foreach ($ownedFiles as $relativePath) {
        if (!is_string($relativePath)) {
            continue;
        }
        $isProfileImage = preg_match('#^uploads/profile/[a-f0-9]{32}\.(?:jpg|png|webp)$#D', $relativePath) === 1;
        $isScanImage = preg_match('#^uploads/plant-scans/[a-f0-9]{32}\.(?:jpg|png|webp)$#D', $relativePath) === 1;
        if (!$isProfileImage && !$isScanImage) {
            continue;
        }
        $absolutePath = __DIR__ . '/../' . str_replace('/', DIRECTORY_SEPARATOR, $relativePath);
        if (is_file($absolutePath) && !@unlink($absolutePath)) {
            $fileCleanupPending = true;
        }
    }
    if ($fileCleanupPending) {
        error_log('TanimTrack account was deleted, but one or more owned uploads could not be removed.');
    }

    json_response([
        'success' => true,
        'message' => 'Your TanimTrack account has been successfully deleted.',
        'cleanup_pending' => $fileCleanupPending,
    ]);
}

if ($action === 'change_password') {
    $currentPassword = is_string($data['current_password'] ?? null) ? $data['current_password'] : '';
    $newPassword = is_string($data['new_password'] ?? null) ? $data['new_password'] : '';
    if ($currentPassword === '' || strlen($currentPassword) > 72
        || strlen($newPassword) < 8 || strlen($newPassword) > 72
        || preg_match('/[A-Z]/', $newPassword) !== 1
        || preg_match('/[a-z]/', $newPassword) !== 1
        || preg_match('/[0-9]/', $newPassword) !== 1
        || preg_match('/[^\p{L}\p{N}\s]/u', $newPassword) !== 1
        || preg_match('/\s/u', $newPassword) === 1
    ) {
        json_response(['success' => false, 'message' => 'Enter your current password and a new password that meets the account requirements.'], 422);
    }

    try {
        $lookup = $pdo->prepare('SELECT password_hash FROM users WHERE id = :user_id LIMIT 1');
        $lookup->execute(['user_id' => $user['id']]);
        $passwordHash = $lookup->fetchColumn();
        if (!is_string($passwordHash) || !password_verify($currentPassword, $passwordHash)) {
            json_response(['success' => false, 'message' => 'The current password is incorrect.'], 403);
        }

        $newPasswordHash = password_hash($newPassword, PASSWORD_DEFAULT);
        if ($newPasswordHash === false) {
            throw new RuntimeException('Password hashing failed.');
        }
        $pdo->beginTransaction();
        $updatePassword = $pdo->prepare('UPDATE users SET password_hash = :password_hash WHERE id = :user_id');
        $updatePassword->execute(['password_hash' => $newPasswordHash, 'user_id' => $user['id']]);
        $pdo->prepare(
            'UPDATE password_reset_otps
             SET consumed_at = COALESCE(consumed_at, UTC_TIMESTAMP()),
                 verified_token_hash = NULL,
                 verified_until = NULL
             WHERE user_id = :user_id'
        )->execute(['user_id' => $user['id']]);
        $audit = $pdo->prepare(
            'INSERT INTO security_audit_logs (user_id, event_type)
             VALUES (:user_id, :event_type)'
        );
        $audit->execute(['user_id' => $user['id'], 'event_type' => 'password_changed']);
        $pdo->commit();
        if (!session_regenerate_id(true)) {
            $_SESSION = [];
            session_destroy();
            json_response(['success' => true, 'message' => 'Your password changed. Sign in again to continue.']);
        }
        json_response(['success' => true, 'message' => 'Your password has been changed.']);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        error_log('TanimTrack password change failed (' . get_class($error) . ').');
        json_response(['success' => false, 'message' => 'Unable to change your password right now.'], 500);
    }
}

json_response(['success' => false, 'message' => 'Choose a valid privacy and security action.'], 422);
