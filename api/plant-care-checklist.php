<?php
declare(strict_types=1);

require __DIR__ . '/common.php';
require __DIR__ . '/plant-care-checklist-recommendations.php';

$method = $_SERVER['REQUEST_METHOD'] ?? '';
if (!in_array($method, ['GET', 'POST'], true)) {
    header('Allow: GET, POST');
    json_response(['success' => false, 'message' => 'Method not allowed.'], 405);
}

start_app_session();
$user = session_user();
if ($user === null) {
    json_response(['success' => false, 'message' => 'Sign in to manage plant care tasks.'], 401);
}

try {
    $pdo = pdo_connection();
    if ($method === 'GET') {
        $taskId = $_GET['task_id'] ?? null;
        if (is_string($taskId) && $taskId !== '') {
            if (!valid_checklist_uuid($taskId)) {
                json_response(['success' => false, 'message' => 'Choose a valid care task.'], 422);
            }
            $scanLookup = $pdo->prepare(
                'SELECT source_scan_id, plant_id
                 FROM plant_care_checklist_items
                 WHERE id = :id AND user_id = :user_id LIMIT 1'
            );
            $scanLookup->execute(['id' => $taskId, 'user_id' => $user['id']]);
            $task = $scanLookup->fetch();
            if ($task === false) {
                json_response(['success' => false, 'message' => 'This care task was not found.'], 404);
            }
            $scanId = (string) $task['source_scan_id'];
        } else {
            $scanId = is_string($_GET['scan_id'] ?? null) ? $_GET['scan_id'] : '';
            if (!valid_checklist_uuid($scanId)) {
                json_response(['success' => false, 'message' => 'Choose a valid plant scan.'], 422);
            }
            $scanLookup = $pdo->prepare(
                'SELECT plant_id FROM plant_analysis_history
                 WHERE id = :scan_id AND user_id = :user_id LIMIT 1'
            );
            $scanLookup->execute(['scan_id' => $scanId, 'user_id' => $user['id']]);
            $task = $scanLookup->fetch();
            if ($task === false) {
                json_response(['success' => false, 'message' => 'This scan was not found in your account.'], 404);
            }
        }

        json_response([
            'success' => true,
            'scan_id' => $scanId,
            'plant_id' => $task['plant_id'] !== null ? (string) $task['plant_id'] : null,
            'items' => checklist_items($pdo, $scanId, (int) $user['id']),
        ]);
    }

    $data = read_json_request();
    $action = $data['action'] ?? '';
    if ($action === 'ensure') {
        $scanId = is_string($data['scan_id'] ?? null) ? $data['scan_id'] : '';
        if (!valid_checklist_uuid($scanId)) {
            json_response(['success' => false, 'message' => 'Choose a valid plant scan.'], 422);
        }

        $scanQuery = $pdo->prepare(
            'SELECT plant_id, health_status, severity, detected_issue, analysis_result,
                    recommendations, prevention_tips, watering_advice
             FROM plant_analysis_history
             WHERE id = :scan_id AND user_id = :user_id LIMIT 1'
        );
        $scanQuery->execute(['scan_id' => $scanId, 'user_id' => $user['id']]);
        $scan = $scanQuery->fetch();
        if ($scan === false) {
            json_response(['success' => false, 'message' => 'This scan was not found in your account.'], 404);
        }

        try {
            $analysis = checklist_analysis_from_scan($scan);
        } catch (UnexpectedValueException $error) {
            error_log('TanimTrack checklist source scan has invalid analysis JSON.');
            json_response(['success' => false, 'message' => 'Unable to read care recommendations for this scan.'], 503);
        }
        $recommendations = checklist_recommendations($analysis);
        if ($recommendations !== []) {
            $pdo->beginTransaction();
            $insert = $pdo->prepare(
                'INSERT IGNORE INTO plant_care_checklist_items
                 (id, user_id, source_scan_id, plant_id, item_key, task_text)
                 VALUES (:id, :user_id, :scan_id, :plant_id, :item_key, :task_text)'
            );
            foreach ($recommendations as $recommendation) {
                $insert->execute([
                    'id' => app_uuid_v4(),
                    'user_id' => $user['id'],
                    'scan_id' => $scanId,
                    'plant_id' => $scan['plant_id'],
                    'item_key' => hash('sha256', strtolower($recommendation)),
                    'task_text' => $recommendation,
                ]);
            }
            $pdo->commit();
        }

        json_response([
            'success' => true,
            'scan_id' => $scanId,
            'plant_id' => $scan['plant_id'] !== null ? (string) $scan['plant_id'] : null,
            'items' => checklist_items($pdo, $scanId, (int) $user['id']),
        ]);
    }

    $itemId = is_string($data['item_id'] ?? null) ? $data['item_id'] : '';
    if (!valid_checklist_uuid($itemId)) {
        json_response(['success' => false, 'message' => 'Choose a valid care task.'], 422);
    }

    if ($action === 'complete') {
        if (!is_bool($data['completed'] ?? null)) {
            json_response(['success' => false, 'message' => 'Choose whether this task is complete.'], 422);
        }
        update_checklist_completion($pdo, (int) $user['id'], $itemId, $data['completed']);
        json_response(['success' => true]);
    }

    if ($action === 'schedule') {
        $dueAt = parse_checklist_due_time($data['due_at'] ?? null);
        update_checklist_due_time($pdo, (int) $user['id'], $itemId, $dueAt);
        json_response(['success' => true, 'due_at' => $dueAt]);
    }

    json_response(['success' => false, 'message' => 'Unknown care checklist action.'], 400);
} catch (PDOException $error) {
    if (isset($pdo) && $pdo instanceof PDO && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('TanimTrack care checklist request failed: ' . $error->getMessage());
    json_response(['success' => false, 'message' => 'Unable to load or save plant care tasks right now.'], 503);
} catch (Throwable $error) {
    if (isset($pdo) && $pdo instanceof PDO && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('TanimTrack care checklist request failed: ' . $error->getMessage());
    json_response(['success' => false, 'message' => 'Unable to load or save plant care tasks right now.'], 503);
}

function valid_checklist_uuid(string $value): bool
{
    return preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/iD', $value) === 1;
}

function checklist_items(PDO $pdo, string $scanId, int $userId): array
{
    $query = $pdo->prepare(
        'SELECT id, source_scan_id, plant_id, task_text, due_at, is_completed, completed_at
         FROM plant_care_checklist_items
         WHERE user_id = :user_id AND source_scan_id = :scan_id
         ORDER BY created_at ASC, id ASC'
    );
    $query->execute(['user_id' => $userId, 'scan_id' => $scanId]);
    return array_map(static function (array $row): array {
        $dueAt = $row['due_at'] !== null ? (string) $row['due_at'] : null;
        return [
            'id' => (string) $row['id'],
            'scan_id' => (string) $row['source_scan_id'],
            'plant_id' => $row['plant_id'] !== null ? (string) $row['plant_id'] : null,
            'task_text' => (string) $row['task_text'],
            'due_at' => $dueAt,
            'due_local' => $dueAt !== null ? str_replace(' ', 'T', substr($dueAt, 0, 16)) : '',
            'is_completed' => (bool) $row['is_completed'],
            'completed_at' => $row['completed_at'] !== null ? (string) $row['completed_at'] : null,
        ];
    }, $query->fetchAll());
}

function parse_checklist_due_time(mixed $value): ?string
{
    if ($value === null || $value === '') {
        return null;
    }
    if (!is_string($value) || preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/D', $value) !== 1) {
        json_response(['success' => false, 'message' => 'Enter a valid reminder date and time.'], 422);
    }
    $date = DateTimeImmutable::createFromFormat('!Y-m-d\TH:i', $value, new DateTimeZone('Asia/Manila'));
    $errors = DateTimeImmutable::getLastErrors();
    if ($date === false
        || ($errors !== false && ($errors['warning_count'] > 0 || $errors['error_count'] > 0))
        || $date->format('Y-m-d\TH:i') !== $value
        || $date > new DateTimeImmutable('+1 year', new DateTimeZone('Asia/Manila'))
    ) {
        json_response(['success' => false, 'message' => 'Enter a valid reminder date and time within the next year.'], 422);
    }
    return $date->format('Y-m-d H:i:s');
}

function update_checklist_completion(PDO $pdo, int $userId, string $itemId, bool $completed): void
{
    $now = new DateTimeImmutable('now', new DateTimeZone('Asia/Manila'));
    $notificationParameters = [
        'user_id' => $userId,
        'module' => 'care-checklist',
        'record_id' => $itemId,
    ];
    $pdo->beginTransaction();
    $select = $pdo->prepare(
        'SELECT id FROM plant_care_checklist_items
         WHERE id = :id AND user_id = :user_id FOR UPDATE'
    );
    $select->execute(['id' => $itemId, 'user_id' => $userId]);
    if ($select->fetchColumn() === false) {
        $pdo->rollBack();
        json_response(['success' => false, 'message' => 'This care task was not found.'], 404);
    }
    if ($completed) {
        $update = $pdo->prepare(
            'UPDATE plant_care_checklist_items
             SET is_completed = 1, completed_at = :completed_at
             WHERE id = :id AND user_id = :user_id'
        );
        $update->execute([
            'completed_at' => $now->format('Y-m-d H:i:s'),
            'id' => $itemId,
            'user_id' => $userId,
        ]);
        $notifications = $pdo->prepare(
            'UPDATE notifications
             SET is_completed = 1, is_read = 1
             WHERE user_id = :user_id AND related_module = :module AND related_record_id = :record_id
               AND dismissed_at IS NULL'
        );
    } else {
        $update = $pdo->prepare(
            'UPDATE plant_care_checklist_items
             SET is_completed = 0, completed_at = NULL, reminder_cycle = reminder_cycle + 1,
                 approaching_reminder_sent_at = NULL, overdue_reminder_sent_at = NULL
             WHERE id = :id AND user_id = :user_id'
        );
        $update->execute(['id' => $itemId, 'user_id' => $userId]);
        $notifications = $pdo->prepare(
            'UPDATE notifications
             SET dismissed_at = :dismissed_at
             WHERE user_id = :user_id AND related_module = :module AND related_record_id = :record_id
               AND dismissed_at IS NULL'
        );
        $notificationParameters['dismissed_at'] = $now->format('Y-m-d H:i:s');
    }
    $notifications->execute($notificationParameters);
    $pdo->commit();
}

function update_checklist_due_time(PDO $pdo, int $userId, string $itemId, ?string $dueAt): void
{
    $now = new DateTimeImmutable('now', new DateTimeZone('Asia/Manila'));
    $pdo->beginTransaction();
    $select = $pdo->prepare(
        'SELECT due_at, is_completed FROM plant_care_checklist_items
         WHERE id = :id AND user_id = :user_id FOR UPDATE'
    );
    $select->execute(['id' => $itemId, 'user_id' => $userId]);
    $item = $select->fetch();
    if ($item === false) {
        $pdo->rollBack();
        json_response(['success' => false, 'message' => 'This care task was not found.'], 404);
    }
    if ((bool) $item['is_completed']) {
        $pdo->rollBack();
        json_response(['success' => false, 'message' => 'A completed task cannot be rescheduled.'], 409);
    }

    $currentDueAt = $item['due_at'] !== null ? (string) $item['due_at'] : null;
    if ($currentDueAt !== $dueAt) {
        $update = $pdo->prepare(
            'UPDATE plant_care_checklist_items
             SET due_at = :due_at, reminder_cycle = reminder_cycle + 1,
                 approaching_reminder_sent_at = NULL, overdue_reminder_sent_at = NULL
             WHERE id = :id AND user_id = :user_id'
        );
        $update->execute(['due_at' => $dueAt, 'id' => $itemId, 'user_id' => $userId]);
        $dismiss = $pdo->prepare(
            'UPDATE notifications SET dismissed_at = :dismissed_at
             WHERE user_id = :user_id AND related_module = :module AND related_record_id = :record_id
               AND dismissed_at IS NULL'
        );
        $dismiss->execute([
            'dismissed_at' => $now->format('Y-m-d H:i:s'),
            'user_id' => $userId,
            'module' => 'care-checklist',
            'record_id' => $itemId,
        ]);
    }
    $pdo->commit();
}
