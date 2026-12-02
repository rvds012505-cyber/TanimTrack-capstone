<?php
declare(strict_types=1);

require __DIR__ . '/common.php';
require_once __DIR__ . '/notification-localization.php';

$method = $_SERVER['REQUEST_METHOD'] ?? '';
if (!in_array($method, ['GET', 'POST'], true)) {
    header('Allow: GET, POST');
    json_response(['success' => false, 'message' => 'Method not allowed.'], 405);
}
start_app_session();
$user = session_user();
if ($user === null) json_response(['success' => false, 'message' => 'Authentication is required.'], 401);

try {
    $pdo = pdo_connection();
    if ($method === 'GET') {
        $statement = $pdo->prepare(
            'SELECT n.id, n.notification_type, n.title, n.message, n.localized_content,
                    n.related_module, n.related_record_id, n.related_plant_id, n.scheduled_at,
                    n.is_read, n.is_completed, n.created_at, u.preferred_language, p.name AS plant_name
             FROM notifications n
             JOIN users u ON u.id = n.user_id
             LEFT JOIN plants p ON p.user_id = n.user_id AND p.id = n.related_plant_id
             WHERE n.user_id = :user_id AND n.dismissed_at IS NULL
             ORDER BY n.created_at DESC, n.id DESC LIMIT 50'
        );
        $statement->execute(['user_id' => $user['id']]);
        $rows = array_map(static function (array $row): array {
            $language = $row['preferred_language'] === 'English' ? 'English' : 'Filipino';
            $content = notification_content_for_language(
                $row['localized_content'],
                $language,
                (string) $row['title'],
                (string) $row['message']
            );
            if ($language === 'Filipino' && $row['localized_content'] === null) {
                $content = legacy_notification_content($row);
            }
            return [
                'id' => (int) $row['id'],
                'type' => (string) $row['notification_type'],
                'title' => $content['title'],
                'message' => $content['message'],
                'module' => (string) $row['related_module'],
                'related_record_id' => $row['related_record_id'] !== null ? (string) $row['related_record_id'] : null,
                'plant_id' => $row['related_plant_id'] !== null ? (string) $row['related_plant_id'] : null,
                'scheduled_at' => $row['scheduled_at'] !== null ? (string) $row['scheduled_at'] : null,
                'is_read' => (bool) $row['is_read'],
                'created_at' => (string) $row['created_at'],
                'is_completed' => (bool) $row['is_completed'],
            ];
        }, $statement->fetchAll());
        json_response(['success' => true, 'notifications' => $rows]);
    }

    $data = read_json_request();
    if (($data['action'] ?? '') === 'mark-read') {
        $id = filter_var($data['id'] ?? null, FILTER_VALIDATE_INT);
        if ($id === false || $id < 1) json_response(['success' => false, 'message' => 'Select a valid notification.'], 422);
        $update = $pdo->prepare('UPDATE notifications SET is_read = 1 WHERE id = :id AND user_id = :user_id');
        $update->execute(['id' => $id, 'user_id' => $user['id']]);
        if ($update->rowCount() === 0) {
            $check = $pdo->prepare('SELECT id FROM notifications WHERE id = :id AND user_id = :user_id');
            $check->execute(['id' => $id, 'user_id' => $user['id']]);
            if ($check->fetchColumn() === false) json_response(['success' => false, 'message' => 'Notification not found.'], 404);
        }
        json_response(['success' => true]);
    }
    if (($data['action'] ?? '') === 'mark-all-read') {
        $update = $pdo->prepare('UPDATE notifications SET is_read = 1 WHERE user_id = :user_id AND is_read = 0');
        $update->execute(['user_id' => $user['id']]);
        json_response(['success' => true]);
    }
    if (($data['action'] ?? '') === 'dismiss') {
        $id = filter_var($data['id'] ?? null, FILTER_VALIDATE_INT);
        if ($id === false || $id < 1) json_response(['success' => false, 'message' => 'Select a valid notification.'], 422);
        $update = $pdo->prepare(
            'UPDATE notifications SET dismissed_at = :dismissed_at
             WHERE id = :id AND user_id = :user_id AND dismissed_at IS NULL'
        );
        $update->execute([
            'dismissed_at' => (new DateTimeImmutable('now', new DateTimeZone('Asia/Manila')))->format('Y-m-d H:i:s'),
            'id' => $id, 'user_id' => $user['id'],
        ]);
        if ($update->rowCount() === 0) {
            $check = $pdo->prepare('SELECT id FROM notifications WHERE id = :id AND user_id = :user_id');
            $check->execute(['id' => $id, 'user_id' => $user['id']]);
            if ($check->fetchColumn() === false) json_response(['success' => false, 'message' => 'Notification not found.'], 404);
        }
        json_response(['success' => true]);
    }
    json_response(['success' => false, 'message' => 'Unknown notification action.'], 400);
} catch (PDOException $error) {
    error_log('TanimTrack notification request failed: ' . $error->getMessage());
    json_response(['success' => false, 'message' => 'Unable to load or update notifications.'], 503);
}

function legacy_notification_content(array $row): array
{
    $plantName = is_string($row['plant_name'] ?? null) ? $row['plant_name'] : '';
    $scheduledAt = is_string($row['scheduled_at'] ?? null) ? $row['scheduled_at'] : '';
    switch ((string) $row['notification_type']) {
        case 'watering_due':
        case 'watering_overdue':
            return [
                'title' => ((string) $row['notification_type'] === 'watering_overdue'
                    ? 'Pagdidilig na lampas sa iskedyul'
                    : 'Iskedyul ng pagdidilig ngayong araw') . ($plantName !== '' ? ': ' . $plantName : ''),
                'message' => 'Suriin muna ang halumigmig ng lupa bago magdilig.'
                    . ($scheduledAt !== '' ? ' Naka-iskedyul: ' . $scheduledAt . '.' : ''),
            ];
        case 'fertilizer_due':
        case 'fertilizer_overdue':
            return [
                'title' => ((string) $row['notification_type'] === 'fertilizer_overdue'
                    ? 'Patabang gawain na lampas sa iskedyul'
                    : 'Gawain sa pataba ngayong araw') . ($plantName !== '' ? ': ' . $plantName : ''),
                'message' => 'Oras na para suriin ang rekomendasyon sa pataba para sa halaman.'
                    . ($scheduledAt !== '' ? ' Naka-iskedyul: ' . $scheduledAt . '.' : ''),
            ];
        default:
            return ['title' => (string) $row['title'], 'message' => (string) $row['message']];
    }
}
