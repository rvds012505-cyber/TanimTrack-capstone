<?php
declare(strict_types=1);

require_once __DIR__ . '/common.php';

final class SmsProviderException extends RuntimeException
{
    public ?int $httpStatus;
    public string $errorCode;
    public string $deliveryStatus;

    public function __construct(
        string $message,
        string $errorCode,
        ?int $httpStatus = null,
        string $deliveryStatus = 'failed'
    ) {
        parent::__construct($message);
        $this->httpStatus = $httpStatus;
        $this->errorCode = $errorCode;
        $this->deliveryStatus = $deliveryStatus;
    }
}

function sms_otp_setting(string $name, int $default, int $minimum, int $maximum): int
{
    $rawValue = getenv($name);
    if ($rawValue === false || trim($rawValue) === '') {
        return $default;
    }

    $value = filter_var($rawValue, FILTER_VALIDATE_INT);
    if ($value === false || $value < $minimum || $value > $maximum) {
        error_log('TanimTrack OTP configuration contains an invalid value for ' . $name . '.');
        json_response(['success' => false, 'message' => 'SMS verification is temporarily unavailable. Please contact support.'], 503);
    }

    return $value;
}

function sms_otp_settings(): array
{
    $length = sms_otp_setting('TEXTBEE_OTP_LENGTH', 6, 6, 6);
    return [
        'expiry_minutes' => sms_otp_setting('TEXTBEE_OTP_EXPIRY_MINUTES', 5, 1, 30),
        'length' => $length,
        'resend_cooldown_seconds' => sms_otp_setting('TEXTBEE_OTP_RESEND_COOLDOWN', 60, 1, 3600),
        'max_attempts' => sms_otp_setting('TEXTBEE_OTP_MAX_ATTEMPTS', 5, 1, 10),
    ];
}

function textbee_is_enabled(): bool
{
    $rawValue = strtolower(trim(getenv('TEXTBEE_ENABLED') ?: 'false'));
    if (in_array($rawValue, ['true', '1', 'yes'], true)) {
        return true;
    }
    if (in_array($rawValue, ['false', '0', 'no', ''], true)) {
        return false;
    }

    error_log('TanimTrack SMS configuration contains an invalid TEXTBEE_ENABLED value.');
    json_response(['success' => false, 'message' => 'SMS verification is temporarily unavailable. Please contact support.'], 503);
}

function textbee_api_base_url(): ?string
{
    $baseUrl = rtrim(trim(getenv('TEXTBEE_BASE_URL') ?: 'https://api.textbee.dev/api/v1'), '/');
    $baseParts = parse_url($baseUrl);
    if (
        $baseParts === false
        || strtolower((string) ($baseParts['scheme'] ?? '')) !== 'https'
        || empty($baseParts['host'])
        || isset($baseParts['user'])
        || isset($baseParts['pass'])
        || isset($baseParts['query'])
        || isset($baseParts['fragment'])
    ) {
        return null;
    }

    return $baseUrl;
}

function otp_sms_provider_name(): string
{
    return 'textbee';
}

function otp_sms_configured(): bool
{
    $enabled = textbee_is_enabled();
    $apiKey = trim(getenv('TEXTBEE_API_KEY') ?: '');
    $deviceId = trim(getenv('TEXTBEE_DEVICE_ID') ?: '');
    $rawSimSlotIndex = getenv('TEXTBEE_SIM_SLOT_INDEX');
    $simSlotIndex = $rawSimSlotIndex === false || trim($rawSimSlotIndex) === ''
        ? false
        : filter_var($rawSimSlotIndex, FILTER_VALIDATE_INT);

    return $enabled
        && $apiKey !== ''
        && preg_match('/[\r\n]/', $apiKey) !== 1
        && textbee_api_base_url() !== null
        && preg_match('/^[a-f0-9]{24}$/iD', $deviceId) === 1
        && $simSlotIndex !== false
        && $simSlotIndex >= 0
        && $simSlotIndex <= 7;
}

function generate_sms_otp(int $length): string
{
    if ($length !== 6) {
        throw new LogicException('Only six-digit OTP codes are supported.');
    }
    return str_pad((string) random_int(0, (10 ** $length) - 1), $length, '0', STR_PAD_LEFT);
}

function sms_otp_code_is_valid(string $code, int $length): bool
{
    return preg_match('/^\d{' . $length . '}$/D', $code) === 1;
}

function otp_expiry_utc(int $minutes): string
{
    return (new DateTimeImmutable('now', new DateTimeZone('UTC')))
        ->modify('+' . $minutes . ' minutes')
        ->format('Y-m-d H:i:s');
}

function textbee_safe_code(mixed $value): ?string
{
    if (!is_string($value) && !is_int($value)) {
        return null;
    }

    $code = trim((string) $value);
    return preg_match('/^[A-Za-z0-9_.-]{1,64}$/D', $code) === 1 ? $code : null;
}

function textbee_find_error_details(array $data): array
{
    $details = ['name' => null, 'code' => null, 'source' => null];
    $walk = function (array $node) use (&$walk, &$details): void {
        foreach (['errorName' => 'name', 'errorCode' => 'code'] as $field => $target) {
            if ($details[$target] === null && array_key_exists($field, $node)) {
                $details[$target] = textbee_safe_code($node[$field]);
            }
        }

        if ($details['source'] === null && isset($node['source']) && is_string($node['source'])) {
            $source = strtolower(trim($node['source']));
            if (in_array($source, ['device', 'push', 'server'], true)) {
                $details['source'] = $source;
            }
        }

        foreach ($node as $value) {
            if (is_array($value)) {
                $walk($value);
            }
        }
    };
    $walk($data);

    return $details;
}

function textbee_log_failure(string $event, array $details = []): void
{
    $fields = ['event=' . preg_replace('/[^a-z_]/', '', $event)];
    foreach (['http_status', 'curl_errno', 'error_name', 'provider_code', 'source', 'record_id'] as $field) {
        if (!isset($details[$field])) {
            continue;
        }
        $value = $details[$field];
        if ($field === 'source' && !in_array($value, ['device', 'push', 'server'], true)) {
            continue;
        }
        if (in_array($field, ['http_status', 'curl_errno', 'record_id'], true) && !is_int($value)) {
            continue;
        }
        if (in_array($field, ['error_name', 'provider_code'], true)) {
            $value = textbee_safe_code($value);
            if ($value === null) {
                continue;
            }
        }
        $fields[] = $field . '=' . $value;
    }

    error_log('TanimTrack TextBee SMS failure: ' . implode(' ', $fields));
}

function send_textbee_message(string $mobile, string $message): array
{
    if (!textbee_is_enabled()) {
        throw new SmsProviderException('TextBee SMS is disabled in the backend configuration.', 'provider_disabled');
    }

    $apiKey = trim(getenv('TEXTBEE_API_KEY') ?: '');
    if ($apiKey === '' || preg_match('/[\r\n]/', $apiKey) === 1) {
        throw new SmsProviderException('TextBee SMS is not configured. Please contact support.', 'configuration_error');
    }

    $normalizedMobile = normalize_mobile_number($mobile);
    if ($normalizedMobile === null || trim($message) === '' || preg_match('/^.{1,160}$/uD', $message) !== 1) {
        throw new SmsProviderException('The SMS recipient or message is invalid.', 'invalid_request');
    }

    $baseUrl = textbee_api_base_url();
    if ($baseUrl === null) {
        throw new SmsProviderException('TextBee service configuration is invalid. Please contact support.', 'configuration_error');
    }

    $deviceId = trim(getenv('TEXTBEE_DEVICE_ID') ?: '');
    if (preg_match('/^[a-f0-9]{24}$/iD', $deviceId) !== 1) {
        throw new SmsProviderException('TextBee device configuration is invalid. Please contact support.', 'configuration_error');
    }

    $rawSimSlotIndex = getenv('TEXTBEE_SIM_SLOT_INDEX');
    $simSlotIndex = $rawSimSlotIndex === false || trim($rawSimSlotIndex) === ''
        ? false
        : filter_var($rawSimSlotIndex, FILTER_VALIDATE_INT);
    if ($simSlotIndex === false || $simSlotIndex < 0 || $simSlotIndex > 7) {
        throw new SmsProviderException('TextBee SIM configuration is invalid. Please contact support.', 'configuration_error');
    }

    $endpoint = $baseUrl . '/gateway/send-sms';
    $recipient = '+63' . substr($normalizedMobile, 1);
    try {
        $requestBody = [
            'recipients' => [$recipient],
            'message' => $message,
        ];
        $requestBody['deviceId'] = $deviceId;
        $requestBody['simSlotIndex'] = $simSlotIndex;
        $payload = json_encode($requestBody, JSON_THROW_ON_ERROR);
    } catch (JsonException $error) {
        throw new SmsProviderException('Unable to prepare the SMS request.', 'request_encoding_error');
    }

    $request = curl_init($endpoint);
    if ($request === false) {
        throw new SmsProviderException('Unable to initialize the TextBee request.', 'client_init_error');
    }

    curl_setopt_array($request, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => $payload,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 5,
        CURLOPT_TIMEOUT => 20,
        CURLOPT_HTTPHEADER => [
            'Accept: application/json',
            'Content-Type: application/json',
            'x-api-key: ' . $apiKey,
        ],
    ]);
    $responseBody = curl_exec($request);
    $httpStatus = (int) curl_getinfo($request, CURLINFO_RESPONSE_CODE);
    $curlErrorNumber = curl_errno($request);
    curl_close($request);

    if (!is_string($responseBody)) {
        $isTimeout = $curlErrorNumber === CURLE_OPERATION_TIMEDOUT;
        textbee_log_failure('request_failed', ['curl_errno' => $curlErrorNumber]);
        throw new SmsProviderException(
            $isTimeout ? 'TextBee did not confirm the SMS request before timeout. Please try again later.' : 'Unable to reach TextBee. Please try again later.',
            $isTimeout ? 'request_timeout' : 'connection_error',
            null,
            'unknown'
        );
    }

    $response = json_decode($responseBody, true);
    if ($httpStatus < 200 || $httpStatus >= 300) {
        $errorDetails = is_array($response) ? textbee_find_error_details($response) : [];
        textbee_log_failure('request_rejected', [
            'http_status' => $httpStatus,
            'error_name' => $errorDetails['name'] ?? null,
            'provider_code' => $errorDetails['code'] ?? null,
            'source' => $errorDetails['source'] ?? null,
        ]);
        if ($httpStatus === 401) {
            throw new SmsProviderException('TextBee authentication failed. Please contact support.', 'invalid_api_key', $httpStatus);
        }
        if ($httpStatus === 429) {
            throw new SmsProviderException('TextBee is currently rate limited. Please try again later.', 'rate_limited', $httpStatus);
        }
        if ($httpStatus === 403) {
            throw new SmsProviderException('This TextBee account is not permitted to send messages. Please contact support.', 'account_restricted', $httpStatus);
        }
        if ($httpStatus === 404) {
            throw new SmsProviderException('The configured TextBee gateway device was not found. Check the device ID in the private environment file.', 'device_not_found', $httpStatus);
        }
        if ($httpStatus === 400) {
            if (str_contains($responseBody, 'SIM_SLOT_EMPTY')) {
                throw new SmsProviderException('The selected SIM slot is empty or unavailable on the TextBee gateway.', 'sim_slot_empty', $httpStatus);
            }
            if (str_contains($responseBody, 'SMS_PERMISSION_MISSING')) {
                throw new SmsProviderException('The TextBee gateway does not have permission to send SMS. Check permissions on the Android phone.', 'sms_permission_missing', $httpStatus);
            }
            throw new SmsProviderException('TextBee rejected the SMS request or its sending device is unavailable.', 'request_rejected', $httpStatus);
        }
        throw new SmsProviderException(
            'TextBee could not confirm the SMS request. Please try again later.',
            'provider_error',
            $httpStatus,
            $httpStatus >= 500 ? 'unknown' : 'failed'
        );
    }

    $data = is_array($response) && is_array($response['data'] ?? null) ? $response['data'] : [];
    $successCount = is_numeric($data['successCount'] ?? null) ? (int) $data['successCount'] : 0;
    $failureCount = is_numeric($data['failureCount'] ?? null) ? (int) $data['failureCount'] : 0;
    $providerDetails = is_array($response) ? textbee_find_error_details($response) : [];
    if ($failureCount > 0) {
        textbee_log_failure('request_rejected', [
            'http_status' => $httpStatus,
            'error_name' => $providerDetails['name'] ?? null,
            'provider_code' => $providerDetails['code'] ?? null,
            'source' => $providerDetails['source'] ?? null,
        ]);
        throw new SmsProviderException('The TextBee gateway could not accept the SMS request.', 'gateway_rejected', $httpStatus);
    }
    if (($data['success'] ?? false) !== true && $successCount < 1) {
        throw new SmsProviderException('TextBee returned an invalid SMS request response.', 'invalid_provider_response', $httpStatus, 'unknown');
    }

    $batchId = is_string($data['smsBatchId'] ?? null) && trim($data['smsBatchId']) !== ''
        ? trim($data['smsBatchId'])
        : null;
    $warningCode = is_array($data['warning'] ?? null)
        && ($data['warning']['code'] ?? null) === 'SMS_PERMISSION_MISSING'
        ? 'sms_permission_missing'
        : null;
    $status = $successCount > 0 ? 'dispatched' : 'accepted';
    if ($warningCode !== null) {
        textbee_log_failure('gateway_warning', [
            'http_status' => $httpStatus,
            'error_name' => $warningCode,
        ]);
    }

    return [
        'provider' => 'textbee',
        'status' => $status,
        'batch_id' => $batchId,
        'http_status' => $httpStatus,
        'error_code' => $warningCode,
    ];
}

function send_textbee_otp(string $mobile, string $code, string $purpose, int $expiresInMinutes, string $language = 'English'): array
{
    if (!sms_otp_code_is_valid($code, 6)) {
        throw new SmsProviderException('The verification code is invalid.', 'invalid_request');
    }
    $messagePurposes = [
        'registration' => 'registration',
        'password reset' => 'password reset',
        'phone change' => 'phone change',
    ];
    if (!isset($messagePurposes[$purpose])) {
        throw new SmsProviderException('The verification purpose is invalid.', 'invalid_request');
    }
    $messagePurpose = $messagePurposes[$purpose];
    if ($purpose === 'phone change' && $language === 'Filipino') {
        return send_textbee_message(
            $mobile,
            "TanimTrack verification code sa pagpapalit ng numero: {$code}. May bisa ito sa loob ng {$expiresInMinutes} minuto. Huwag itong ibahagi."
        );
    }
    return send_textbee_message(
        $mobile,
        "TanimTrack {$messagePurpose} code: {$code}. Expires in {$expiresInMinutes} minutes. Do not share it."
    );
}

function textbee_collect_delivery_statuses(array $node, array &$records): void
{
    $allowedStatuses = ['pending', 'dispatched', 'sent', 'delivered', 'failed', 'unknown'];
    if (isset($node['status']) && is_string($node['status'])) {
        $status = strtolower(trim($node['status']));
        if (in_array($status, $allowedStatuses, true)) {
            $errorDetails = textbee_find_error_details($node);
            $records[] = [
                'status' => $status,
                'error_name' => $errorDetails['name'],
                'provider_code' => $errorDetails['code'],
                'source' => $errorDetails['source'],
            ];
        }
    }

    foreach ($node as $value) {
        if (is_array($value)) {
            textbee_collect_delivery_statuses($value, $records);
        }
    }
}

function textbee_get_batch_delivery_status(string $batchId): ?array
{
    $apiKey = trim(getenv('TEXTBEE_API_KEY') ?: '');
    $deviceId = trim(getenv('TEXTBEE_DEVICE_ID') ?: '');
    $baseUrl = textbee_api_base_url();
    if (
        $apiKey === ''
        || preg_match('/[\r\n]/', $apiKey) === 1
        || $baseUrl === null
        || preg_match('/^[a-f0-9]{24}$/iD', $deviceId) !== 1
        || trim($batchId) === ''
    ) {
        textbee_log_failure('status_check_not_configured');
        return null;
    }

    $url = $baseUrl . '/gateway/devices/' . rawurlencode($deviceId)
        . '/sms-batch/' . rawurlencode($batchId);
    $request = curl_init($url);
    if ($request === false) {
        textbee_log_failure('status_check_init_failed');
        return null;
    }

    curl_setopt_array($request, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 3,
        CURLOPT_TIMEOUT => 6,
        CURLOPT_HTTPHEADER => [
            'Accept: application/json',
            'x-api-key: ' . $apiKey,
        ],
    ]);
    $responseBody = curl_exec($request);
    $httpStatus = (int) curl_getinfo($request, CURLINFO_RESPONSE_CODE);
    $curlErrorNumber = curl_errno($request);
    curl_close($request);

    if (!is_string($responseBody) || $httpStatus < 200 || $httpStatus >= 300) {
        $decoded = is_string($responseBody) ? json_decode($responseBody, true) : null;
        $details = is_array($decoded) ? textbee_find_error_details($decoded) : [];
        textbee_log_failure('status_check_failed', [
            'http_status' => $httpStatus,
            'curl_errno' => $curlErrorNumber,
            'error_name' => $details['name'] ?? null,
            'provider_code' => $details['code'] ?? null,
            'source' => $details['source'] ?? null,
        ]);
        return null;
    }

    $response = json_decode($responseBody, true);
    if (!is_array($response)) {
        textbee_log_failure('status_response_invalid', ['http_status' => $httpStatus]);
        return null;
    }

    $records = [];
    textbee_collect_delivery_statuses($response, $records);
    if ($records === []) {
        return null;
    }

    foreach (['failed', 'delivered', 'sent', 'dispatched', 'pending', 'unknown'] as $status) {
        foreach ($records as $record) {
            if ($record['status'] === $status) {
                return $record;
            }
        }
    }

    return null;
}

function sync_textbee_otp_delivery_statuses(PDO $pdo): void
{
    if (!textbee_is_enabled() || trim(getenv('TEXTBEE_API_KEY') ?: '') === '') {
        return;
    }

    foreach (['registration_otps', 'password_reset_otps', 'weather_sms_dispatches'] as $table) {
        $select = $pdo->prepare(
            "SELECT id, sms_batch_id
             FROM {$table}
             WHERE sms_batch_id IS NOT NULL
               AND sms_status IN ('accepted', 'dispatched', 'sent', 'pending', 'unknown')
               AND created_at >= UTC_TIMESTAMP() - INTERVAL 1 DAY
               AND (sms_status_checked_at IS NULL
                    OR sms_status_checked_at <= UTC_TIMESTAMP() - INTERVAL 1 MINUTE)
             ORDER BY created_at ASC
             LIMIT 5"
        );
        $select->execute();

        foreach ($select->fetchAll() as $row) {
            $status = textbee_get_batch_delivery_status((string) $row['sms_batch_id']);
            if ($status === null) {
                $checked = $pdo->prepare(
                    "UPDATE {$table} SET sms_status_checked_at = UTC_TIMESTAMP() WHERE id = :id"
                );
                $checked->execute(['id' => $row['id']]);
                continue;
            }

            $statusSql = $table === 'weather_sms_dispatches'
                ? "UPDATE {$table}
                   SET sms_status = :status,
                       sms_status_checked_at = UTC_TIMESTAMP(),
                       sms_error_code = CASE
                           WHEN :failed = 1 THEN :error_code
                           WHEN :clear_error = 1 THEN NULL
                           ELSE sms_error_code
                       END
                   WHERE id = :id"
                : "UPDATE {$table}
                   SET sms_status = :status,
                       sms_status_checked_at = UTC_TIMESTAMP(),
                       sms_error_code = CASE
                           WHEN :failed = 1 THEN :error_code
                           WHEN :clear_error = 1 THEN NULL
                           ELSE sms_error_code
                       END,
                       consumed_at = CASE
                           WHEN :consume_failed = 1 THEN COALESCE(consumed_at, UTC_TIMESTAMP())
                           ELSE consumed_at
                       END
                   WHERE id = :id";
            $update = $pdo->prepare($statusSql);
            $failed = $status['status'] === 'failed';
            $clearError = in_array($status['status'], ['sent', 'delivered'], true);
            $updateParameters = [
                'status' => $status['status'],
                'failed' => $failed ? 1 : 0,
                'error_code' => $status['error_name'] ?? $status['provider_code'],
                'clear_error' => $clearError ? 1 : 0,
                'id' => $row['id'],
            ];
            if ($table !== 'weather_sms_dispatches') {
                $updateParameters['consume_failed'] = $failed ? 1 : 0;
            }
            $update->execute($updateParameters);

            if ($failed) {
                textbee_log_failure('delivery_failed', [
                    'error_name' => $status['error_name'],
                    'provider_code' => $status['provider_code'],
                    'source' => $status['source'],
                    'record_id' => (int) $row['id'],
                ]);
            }
        }
    }
}

function send_otp_sms(string $mobile, string $code, string $purpose, int $expiresInMinutes, string $language = 'English'): array
{
    if (!textbee_is_enabled()) {
        throw new SmsProviderException('TextBee SMS is disabled in the backend configuration.', 'provider_disabled');
    }

    return send_textbee_otp($mobile, $code, $purpose, $expiresInMinutes, $language);
}

function sms_failure_result(Throwable $error): array
{
    if ($error instanceof SmsProviderException) {
        return [
            'provider' => otp_sms_provider_name(),
            'status' => $error->deliveryStatus,
            'batch_id' => null,
            'http_status' => $error->httpStatus,
            'error_code' => $error->errorCode,
        ];
    }

    return [
        'provider' => otp_sms_provider_name(),
        'status' => 'failed',
        'batch_id' => null,
        'http_status' => null,
        'error_code' => 'provider_error',
    ];
}

function record_otp_sms_result(PDO $pdo, string $table, int $id, array $result): void
{
    $allowedTables = ['registration_otps', 'password_reset_otps'];
    if (!in_array($table, $allowedTables, true)) {
        throw new LogicException('Invalid OTP table name.');
    }

    $statement = $pdo->prepare(
        "UPDATE {$table}
         SET sms_provider = :provider, sms_status = :status, sms_batch_id = :batch_id,
             sms_http_status = :http_status, sms_error_code = :error_code,
             sms_status_checked_at = NULL
         WHERE id = :id"
    );
    $statement->execute([
        'provider' => $result['provider'],
        'status' => $result['status'],
        'batch_id' => $result['batch_id'],
        'http_status' => $result['http_status'],
        'error_code' => $result['error_code'],
        'id' => $id,
    ]);
}
