<?php
declare(strict_types=1);

ini_set('display_errors', '0');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: SAMEORIGIN');
header('Referrer-Policy: strict-origin-when-cross-origin');

const APP_PRIVACY_POLICY_VERSION = 'v2';
const APP_TERMS_VERSION = 'v2';

function json_response(array $payload, int $status = 200): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function require_method(string $method): void
{
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== $method) {
        header('Allow: ' . $method);
        json_response(['success' => false, 'message' => 'Method not allowed.'], 405);
    }
}

function read_json_request(): array
{
    $contentType = strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0]));
    if ($contentType !== 'application/json') {
        json_response(['success' => false, 'message' => 'Send request data as JSON.'], 415);
    }

    $data = json_decode(file_get_contents('php://input'), true);
    if (!is_array($data)) {
        json_response(['success' => false, 'message' => 'The request body must be valid JSON.'], 400);
    }
    return $data;
}

function start_app_session(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }

    $scriptDirectory = str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/'));
    $basePath = basename($scriptDirectory) === 'api' ? dirname($scriptDirectory) : $scriptDirectory;
    $basePath = str_replace('\\', '/', $basePath);
    $cookiePath = rtrim($basePath, '/') . '/';
    if ($cookiePath === '//') {
        $cookiePath = '/';
    }

    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    session_name('tanodbukid_session');
    $forwardedProtocol = strtolower(trim(explode(',', $_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')[0]));
    $cloudflareVisitor = json_decode($_SERVER['HTTP_CF_VISITOR'] ?? '', true);
    $secureForwardedRequest = $forwardedProtocol === 'https'
        || (is_array($cloudflareVisitor) && ($cloudflareVisitor['scheme'] ?? null) === 'https');
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => $cookiePath,
        'secure' => (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || $secureForwardedRequest,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
}

function destroy_app_session(): bool
{
    if (session_status() !== PHP_SESSION_ACTIVE) {
        return true;
    }

    $_SESSION = [];
    $cookie = session_get_cookie_params();
    $cookieExpired = setcookie(session_name(), '', [
        'expires' => time() - 42000,
        'path' => $cookie['path'],
        'domain' => $cookie['domain'],
        'secure' => $cookie['secure'],
        'httponly' => $cookie['httponly'],
        'samesite' => $cookie['samesite'] ?? 'Lax',
    ]);

    return session_destroy() && $cookieExpired;
}

function pdo_connection(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $databaseUrl = trim((string) (getenv('DATABASE_URL') ?: ''));
    $driver = $databaseUrl !== '' ? 'pgsql' : 'mysql';
    if ($databaseUrl !== '') {
        $parts = parse_url($databaseUrl);
        if (!is_array($parts) || empty($parts['host']) || empty($parts['user']) || !isset($parts['pass'])) {
            json_response(['success' => false, 'message' => 'DATABASE_URL is invalid.'], 503);
        }
        $host = (string) $parts['host'];
        $port = (int) ($parts['port'] ?? 5432);
        $database = ltrim((string) ($parts['path'] ?? '/postgres'), '/');
        $username = urldecode((string) $parts['user']);
        $password = urldecode((string) $parts['pass']);
        $dsn = "pgsql:host={$host};port={$port};dbname={$database};sslmode=require";
    } else {
        $host = getenv('TANODBUKID_DB_HOST') ?: '127.0.0.1';
        $database = getenv('TANODBUKID_DB_NAME') ?: 'tanodbukid_db';
        $username = getenv('TANODBUKID_DB_USER') ?: 'root';
        $password = getenv('TANODBUKID_DB_PASSWORD') ?: '';
        $dsn = "mysql:host={$host};dbname={$database};charset=utf8mb4";
    }

    try {
        $pdo = new PDO(
            $dsn,
            $username,
            $password,
            [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES => false,
            ]
        );
    } catch (PDOException $error) {
        error_log('TanimTrack database connection failed: ' . $error->getMessage());
        json_response([
            'success' => false,
            'message' => "Unable to connect to the {$driver} database. Check the private database configuration.",
        ], 503);
    }

    return $pdo;
}

function db_is_postgres(): bool
{
    return trim((string) (getenv('DATABASE_URL') ?: '')) !== '';
}

function app_uuid_v4(): string
{
    $bytes = random_bytes(16);
    $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
    $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);
    $hex = bin2hex($bytes);
    return substr($hex, 0, 8) . '-' . substr($hex, 8, 4) . '-' . substr($hex, 12, 4) . '-' . substr($hex, 16, 4) . '-' . substr($hex, 20);
}

function save_profile_picture(array $upload): string
{
    if (!isset($upload['error']) || !is_int($upload['error'])) {
        json_response(['success' => false, 'message' => 'Choose a profile picture to upload.'], 422);
    }
    if ($upload['error'] === UPLOAD_ERR_INI_SIZE || $upload['error'] === UPLOAD_ERR_FORM_SIZE) {
        json_response(['success' => false, 'message' => 'The profile picture must be 5 MB or smaller.'], 413);
    }
    if ($upload['error'] !== UPLOAD_ERR_OK || !isset($upload['tmp_name']) || !is_string($upload['tmp_name']) || !is_uploaded_file($upload['tmp_name'])) {
        json_response(['success' => false, 'message' => 'The profile picture upload failed. Please try again.'], 400);
    }

    $size = filesize($upload['tmp_name']);
    if ($size === false || $size <= 0 || $size > 5 * 1024 * 1024) {
        json_response(['success' => false, 'message' => 'The profile picture must be 5 MB or smaller.'], 413);
    }

    $image = @getimagesize($upload['tmp_name']);
    $mimeType = (new finfo(FILEINFO_MIME_TYPE))->file($upload['tmp_name']);
    $extensions = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];
    if ($image === false || !isset($extensions[$mimeType]) || ($image['mime'] ?? null) !== $mimeType) {
        json_response(['success' => false, 'message' => 'Upload a valid JPG, PNG, or WebP image.'], 415);
    }

    $directory = __DIR__ . '/../uploads/profile';
    if (!is_dir($directory) && !mkdir($directory, 0755, true) && !is_dir($directory)) {
        error_log('TanimTrack profile upload directory could not be created.');
        json_response(['success' => false, 'message' => 'Unable to save the profile picture right now.'], 500);
    }
    if (!is_writable($directory)) {
        error_log('TanimTrack profile upload directory is not writable.');
        json_response(['success' => false, 'message' => 'Unable to save the profile picture right now.'], 500);
    }

    try {
        $filename = bin2hex(random_bytes(16)) . '.' . $extensions[$mimeType];
    } catch (Throwable $error) {
        error_log('TanimTrack profile picture filename generation failed: ' . $error->getMessage());
        json_response(['success' => false, 'message' => 'Unable to save the profile picture right now.'], 500);
    }

    if (!move_uploaded_file($upload['tmp_name'], $directory . '/' . $filename)) {
        error_log('TanimTrack profile picture could not be moved into the upload directory.');
        json_response(['success' => false, 'message' => 'Unable to save the profile picture right now.'], 500);
    }

    return 'uploads/profile/' . $filename;
}

function delete_profile_picture(?string $relativePath): void
{
    if (!is_string($relativePath) || preg_match('#^uploads/profile/[a-f0-9]{32}\.(?:jpg|png|webp)$#D', $relativePath) !== 1) {
        return;
    }

    $path = __DIR__ . '/../' . $relativePath;
    if (is_file($path) && !unlink($path)) {
        error_log('TanimTrack replaced profile picture could not be removed.');
    }
}

function normalize_mobile_number(string $mobile): ?string
{
    $mobile = preg_replace('/[\s().-]+/', '', trim($mobile));
    if (!is_string($mobile)) {
        return null;
    }

    if (str_starts_with($mobile, '+63')) {
        $mobile = '0' . substr($mobile, 3);
    } elseif (str_starts_with($mobile, '63')) {
        $mobile = '0' . substr($mobile, 2);
    } elseif (preg_match('/^9\d{9}$/', $mobile) === 1) {
        $mobile = '0' . $mobile;
    }

    return preg_match('/^09\d{9}$/', $mobile) === 1 ? $mobile : null;
}

function session_user(): ?array
{
    if (!isset($_SESSION['user_id'])) {
        return null;
    }

    $userId = filter_var($_SESSION['user_id'], FILTER_VALIDATE_INT);
    if ($userId === false || $userId < 1) {
        if (!destroy_app_session()) {
            error_log('TanimTrack invalid authenticated session could not be fully destroyed.');
        }
        return null;
    }

    try {
        $statement = pdo_connection()->prepare(
            'SELECT id, full_name, role FROM users WHERE id = :id LIMIT 1'
        );
        $statement->execute(['id' => $userId]);
        $user = $statement->fetch();
    } catch (PDOException $error) {
        error_log('TanimTrack authenticated session lookup failed (' . get_class($error) . ').');
        return null;
    }

    if ($user === false) {
        if (!destroy_app_session()) {
            error_log('TanimTrack revoked session could not be fully destroyed.');
        }
        return null;
    }

    $_SESSION['full_name'] = (string) $user['full_name'];
    $_SESSION['role'] = (string) $user['role'];

    return [
        'id' => (int) $user['id'],
        'full_name' => (string) $user['full_name'],
        'role' => (string) $user['role'],
    ];
}

function begin_profile_setup_session(int $userId): void
{
    start_app_session();
    if (session_user() !== null) {
        throw new RuntimeException('An authenticated session cannot be replaced by profile setup.');
    }
    if (!session_regenerate_id(true)) {
        throw new RuntimeException('Unable to secure the profile setup session.');
    }

    $_SESSION = [
        'pending_profile_user_id' => $userId,
        'pending_profile_expires_at' => time() + 86400,
    ];
}

function pending_profile_user_id(): ?int
{
    $userId = filter_var($_SESSION['pending_profile_user_id'] ?? null, FILTER_VALIDATE_INT);
    $expiresAt = filter_var($_SESSION['pending_profile_expires_at'] ?? null, FILTER_VALIDATE_INT);
    if ($userId === false || $userId < 1 || $expiresAt === false || $expiresAt <= time()) {
        clear_pending_profile_setup();
        return null;
    }

    return $userId;
}

function clear_pending_profile_setup(): void
{
    unset($_SESSION['pending_profile_user_id'], $_SESSION['pending_profile_expires_at']);
}

function current_project_base_path(): string
{
    $scriptDirectory = str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/'));
    $basePath = basename($scriptDirectory) === 'api' ? dirname($scriptDirectory) : $scriptDirectory;
    $basePath = str_replace('\\', '/', $basePath);
    return $basePath === '/' || $basePath === '.' ? '' : rtrim($basePath, '/');
}
