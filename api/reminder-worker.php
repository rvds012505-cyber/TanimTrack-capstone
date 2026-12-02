<?php
declare(strict_types=1);

require __DIR__ . '/sms-service.php';
require_once __DIR__ . '/notification-localization.php';

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

date_default_timezone_set('Asia/Manila');

function reminder_language(mixed $value): string
{
    return $value === 'English' ? 'English' : 'Filipino';
}

function process_care_reminders(PDO $pdo): void
{
    $now = new DateTimeImmutable('now', new DateTimeZone('Asia/Manila'));
    $today = $now->format('Y-m-d');
    $markWateringOverdue = $pdo->prepare(
        "UPDATE watering_tasks SET status = 'overdue'
         WHERE status = 'pending' AND scheduled_on < :today"
    );
    $markWateringOverdue->execute(['today' => $today]);
    $markFertilizerOverdue = $pdo->prepare(
        "UPDATE fertilizer_tasks SET status = 'overdue'
         WHERE status = 'pending' AND scheduled_on < :today"
    );
    $markFertilizerOverdue->execute(['today' => $today]);

    $watering = $pdo->prepare(
        'SELECT t.user_id, t.id, t.plant_id, t.scheduled_on, t.scheduled_time, t.reminder_time,
                p.name, u.preferred_language
         FROM watering_tasks t
         JOIN plants p ON p.user_id = t.user_id AND p.id = t.plant_id
         JOIN users u ON u.id = t.user_id
         WHERE t.status IN (\'pending\', \'overdue\')
           AND (t.scheduled_on < :before_today OR
             (t.scheduled_on = :on_today AND COALESCE(t.reminder_time, t.scheduled_time) <= :now_time))'
    );
    $watering->execute([
        'before_today' => $today, 'on_today' => $today, 'now_time' => $now->format('H:i:s'),
    ]);
    $insert = $pdo->prepare(
        'INSERT IGNORE INTO notifications
         (user_id, notification_type, title, message, localized_content, related_module,
          related_record_id, related_plant_id, scheduled_at, event_key)
         VALUES (:user_id, :type, :title, :message, :localized_content, :module,
                 :record_id, :plant_id, :scheduled_at, :event_key)'
    );
    foreach ($watering->fetchAll() as $task) {
        $isOverdue = (string) $task['scheduled_on'] < $now->format('Y-m-d');
        $dueAt = (string) $task['scheduled_on'] . ' ' . (string) $task['scheduled_time'];
        $name = (string) $task['name'];
        $scheduled = new DateTimeImmutable($dueAt, new DateTimeZone('Asia/Manila'));
        $scheduledDate = $scheduled->format('F j, Y');
        $scheduledTime = $scheduled->format('g:i A');
        $title = ($isOverdue ? 'Overdue watering: ' : 'Watering reminder: ') . $name;
        $message = $isOverdue
            ? 'You missed the scheduled watering for your ' . $name . ' on ' . $scheduledDate . ' at ' . $scheduledTime . '.'
            : 'Your ' . $name . ' needs watering today. Scheduled for ' . $scheduledDate . ' at ' . $scheduledTime . '.';
        $localizedContent = localized_notification_content(
            $title,
            $message,
            ($isOverdue ? 'Hindi natuloy ang nakatakdang pagdidilig: ' : 'Paalala sa pagdidilig: ') . $name,
            $isOverdue
                ? 'Hindi natuloy ang nakatakdang pagdidilig sa ' . $name . ' noong ' . $scheduledDate . ' nang ' . $scheduledTime . '.'
                : 'Kailangan nang diligan ang ' . $name . ' ngayong araw. Naka-iskedyul sa ' . $scheduledDate . ' nang ' . $scheduledTime . '.'
        );
        $insert->execute([
            'user_id' => $task['user_id'], 'type' => $isOverdue ? 'watering_overdue' : 'watering_due',
            'title' => $title, 'message' => $message, 'localized_content' => $localizedContent,
            'module' => 'watering', 'record_id' => $task['id'], 'plant_id' => $task['plant_id'],
            'scheduled_at' => $dueAt, 'event_key' => 'care-task:watering:' . ($isOverdue ? 'overdue:' : 'due:') . $task['id'],
        ]);
    }

    $fertilizer = $pdo->prepare(
        'SELECT t.user_id, t.id, t.plant_id, t.scheduled_on, t.scheduled_time,
                t.fertilizer_category, t.guidance, p.name, u.preferred_language
         FROM fertilizer_tasks t
         JOIN plants p ON p.user_id = t.user_id AND p.id = t.plant_id
         JOIN users u ON u.id = t.user_id
         WHERE t.status IN (\'pending\', \'overdue\')
           AND (t.scheduled_on < :before_today OR
             (t.scheduled_on = :on_today AND t.scheduled_time <= :now_time))'
    );
    $fertilizer->execute([
        'before_today' => $today, 'on_today' => $today, 'now_time' => $now->format('H:i:s'),
    ]);
    foreach ($fertilizer->fetchAll() as $task) {
        $isOverdue = (string) $task['scheduled_on'] < $now->format('Y-m-d');
        $dueAt = (string) $task['scheduled_on'] . ' ' . (string) $task['scheduled_time'];
        $scheduled = new DateTimeImmutable($dueAt, new DateTimeZone('Asia/Manila'));
        $scheduledDate = $scheduled->format('F j, Y');
        $scheduledTime = $scheduled->format('g:i A');
        $name = (string) $task['name'];
        $category = str_replace('_', ' ', (string) $task['fertilizer_category']);
        $guidance = (string) $task['guidance'];
        $title = ($isOverdue ? 'Overdue fertilizer task: ' : 'Fertilizer reminder: ') . $name;
        $message = $isOverdue
            ? 'You missed the scheduled fertilizer application for your ' . $name . ' on ' . $scheduledDate . ' at ' . $scheduledTime . '. ' . $category . '. ' . $guidance
            : 'Your ' . $name . ' is scheduled for fertilizer application today. ' . $category . '. Scheduled for ' . $scheduledDate . ' at ' . $scheduledTime . '. ' . $guidance;
        $localizedContent = localized_notification_content(
            $title,
            $message,
            ($isOverdue ? 'Lampas na sa iskedyul ang pagpapataba: ' : 'Paalala sa pagpapataba: ') . $name,
            $isOverdue
                ? 'Hindi natuloy ang nakatakdang pagpapataba sa ' . $name . ' noong ' . $scheduledDate . ' nang ' . $scheduledTime . '. ' . $category . '. ' . $guidance
                : 'Naka-iskedyul ngayong araw ang pagpapataba sa ' . $name . '. ' . $category . '. ' . $scheduledDate . ' nang ' . $scheduledTime . '. ' . $guidance
        );
        $insert->execute([
            'user_id' => $task['user_id'], 'type' => $isOverdue ? 'fertilizer_overdue' : 'fertilizer_due',
            'title' => $title, 'message' => $message, 'localized_content' => $localizedContent,
            'module' => 'plant-care', 'record_id' => $task['id'], 'plant_id' => $task['plant_id'],
            'scheduled_at' => $dueAt, 'event_key' => 'care-task:fertilizer:' . ($isOverdue ? 'overdue:' : 'due:') . $task['id'],
        ]);
    }
}

function process_checklist_reminders(PDO $pdo): void
{
    $now = new DateTimeImmutable('now', new DateTimeZone('Asia/Manila'));
    $nowText = $now->format('Y-m-d H:i:s');
    $soonText = $now->modify('+1 hour')->format('Y-m-d H:i:s');
    $query = $pdo->prepare(
        'SELECT t.id, t.user_id, t.source_scan_id, t.plant_id, t.task_text, t.due_at,
                t.reminder_cycle, t.approaching_reminder_sent_at, t.overdue_reminder_sent_at,
                u.preferred_language
         FROM plant_care_checklist_items t
         JOIN users u ON u.id = t.user_id
         WHERE t.is_completed = 0 AND t.due_at IS NOT NULL
           AND ((t.due_at <= :overdue_now AND t.overdue_reminder_sent_at IS NULL)
             OR (t.due_at > :approaching_now AND t.due_at <= :approaching_soon
                 AND t.approaching_reminder_sent_at IS NULL))
         ORDER BY t.due_at ASC LIMIT 100'
    );
    $query->execute([
        'overdue_now' => $nowText,
        'approaching_now' => $nowText,
        'approaching_soon' => $soonText,
    ]);

    $lock = $pdo->prepare(
        'SELECT due_at, reminder_cycle, is_completed,
                approaching_reminder_sent_at, overdue_reminder_sent_at
         FROM plant_care_checklist_items
         WHERE id = :id AND user_id = :user_id FOR UPDATE'
    );
    $mark = $pdo->prepare(
        'UPDATE plant_care_checklist_items
         SET approaching_reminder_sent_at = :approaching_at,
             overdue_reminder_sent_at = :overdue_at
         WHERE id = :id AND user_id = :user_id AND is_completed = 0'
    );
    $insert = $pdo->prepare(
        'INSERT IGNORE INTO notifications
         (user_id, notification_type, title, message, localized_content, related_module,
          related_record_id, related_plant_id, scheduled_at, event_key)
         VALUES (:user_id, :type, :title, :message, :localized_content, :module,
                 :record_id, :plant_id, :scheduled_at, :event_key)'
    );

    foreach ($query->fetchAll() as $candidate) {
        $pdo->beginTransaction();
        $lock->execute(['id' => $candidate['id'], 'user_id' => $candidate['user_id']]);
        $task = $lock->fetch();
        if ($task === false || (bool) $task['is_completed'] || $task['due_at'] === null) {
            $pdo->commit();
            continue;
        }

        $dueAt = (string) $task['due_at'];
        $isOverdue = $dueAt <= $nowText;
        if ($isOverdue && $task['overdue_reminder_sent_at'] !== null) {
            $pdo->commit();
            continue;
        }
        if (!$isOverdue && ($dueAt > $soonText || $task['approaching_reminder_sent_at'] !== null)) {
            $pdo->commit();
            continue;
        }

        $stage = $isOverdue ? 'overdue' : 'approaching';
        $marker = $isOverdue ? 'overdue_reminder_sent_at' : 'approaching_reminder_sent_at';
        $type = $isOverdue ? 'care_checklist_overdue' : 'care_checklist_approaching';
        $taskText = (string) $candidate['task_text'];
        $englishTitle = $isOverdue ? 'Plant care task is overdue' : 'Plant care task is due soon';
        $englishMessage = $isOverdue
            ? 'Past due: ' . $taskText . '.'
            : 'Coming up at ' . $dueAt . ': ' . $taskText . '.';
        $filipinoTitle = $isOverdue ? 'Hindi pa tapos na gawain sa halaman' : 'Paalala sa gawain sa halaman';
        $filipinoMessage = $isOverdue
            ? 'Lampas na sa takdang oras: ' . $taskText . '.'
            : 'Nakatakda sa ' . $dueAt . ': ' . $taskText . '.';
        $markerUpdate = $isOverdue ? [
            'approaching_at' => $task['approaching_reminder_sent_at'],
            'overdue_at' => $nowText,
        ] : [
            'approaching_at' => $nowText,
            'overdue_at' => $task['overdue_reminder_sent_at'],
        ];
        $mark->execute([
            ...$markerUpdate,
            'id' => $candidate['id'],
            'user_id' => $candidate['user_id'],
        ]);
        if ($mark->rowCount() !== 1) {
            $pdo->commit();
            continue;
        }
        $insert->execute([
            'user_id' => $candidate['user_id'],
            'type' => $type,
            'title' => $englishTitle,
            'message' => $englishMessage,
            'localized_content' => localized_notification_content(
                $englishTitle,
                $englishMessage,
                $filipinoTitle,
                $filipinoMessage
            ),
            'module' => 'care-checklist',
            'record_id' => $candidate['id'],
            'plant_id' => $candidate['plant_id'],
            'scheduled_at' => $dueAt,
            'event_key' => 'care-checklist:' . $stage . ':' . $candidate['id'] . ':' . (int) $task['reminder_cycle'],
        ]);
        $pdo->commit();
    }
}

function weather_daily_time_is_due(DateTimeImmutable $now): bool
{
    $configuredTime = trim(getenv('TANODBUKID_WEATHER_DAILY_TIME') ?: '07:00');
    if (preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/D', $configuredTime) !== 1) {
        error_log('TanimTrack weather reminder schedule is invalid; expected HH:MM.');
        return false;
    }
    return $now->format('H:i') >= $configuredTime;
}

function fetch_daily_weather_snapshot(): ?array
{
    $backendUrl = rtrim(trim(getenv('TANODBUKID_BACKEND_URL') ?: 'http://backend:8000'), '/');
    $parts = parse_url($backendUrl);
    if ($parts === false || !in_array(strtolower((string) ($parts['scheme'] ?? '')), ['http', 'https'], true)
        || empty($parts['host']) || isset($parts['user']) || isset($parts['pass'])
        || isset($parts['query']) || isset($parts['fragment'])
    ) {
        error_log('TanimTrack weather reminder backend URL is invalid.');
        return null;
    }

    $request = curl_init($backendUrl . '/api/climate.php');
    if ($request === false) {
        error_log('TanimTrack weather reminder request could not be initialized.');
        return null;
    }
    curl_setopt_array($request, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 5,
        CURLOPT_TIMEOUT => 20,
        CURLOPT_HTTPHEADER => ['Accept: application/json'],
    ]);
    $body = curl_exec($request);
    $status = (int) curl_getinfo($request, CURLINFO_RESPONSE_CODE);
    $curlError = curl_errno($request);
    curl_close($request);
    if (!is_string($body) || $status < 200 || $status >= 300) {
        error_log('TanimTrack scheduled weather fetch failed (HTTP ' . $status . ', curl ' . $curlError . ').');
        return null;
    }
    $result = json_decode($body, true);
    if (!is_array($result) || ($result['success'] ?? false) !== true
        || ($result['provider'] ?? null) !== 'Open-Meteo'
        || !is_array($result['current'] ?? null)
        || !is_array($result['daily'] ?? null)
        || !is_array($result['freshness'] ?? null)
        || ($result['freshness']['stale'] ?? true) !== false
    ) {
        error_log('TanimTrack scheduled weather fetch returned missing or stale weather data.');
        return null;
    }

    $today = (new DateTimeImmutable('now', new DateTimeZone('Asia/Manila')))->format('Y-m-d');
    $daily = null;
    foreach ($result['daily'] as $forecast) {
        if (is_array($forecast) && substr((string) ($forecast['forecast_at'] ?? ''), 0, 10) === $today) {
            $daily = $forecast;
            break;
        }
    }
    if ($daily === null || !is_numeric($daily['temperature_max'] ?? null)
        || !is_numeric($daily['precipitation_probability'] ?? null)
        || !is_numeric($daily['weather_code'] ?? null)
    ) {
        error_log('TanimTrack scheduled weather fetch has no valid forecast for today.');
        return null;
    }

    $maxWind = null;
    foreach (is_array($result['hourly'] ?? null) ? $result['hourly'] : [] as $hour) {
        if (!is_array($hour) || substr((string) ($hour['forecast_at'] ?? ''), 0, 10) !== $today
            || !is_numeric($hour['wind_speed'] ?? null)
        ) {
            continue;
        }
        $maxWind = max($maxWind ?? 0, (float) $hour['wind_speed']);
    }

    return [
        'location' => (string) ($result['location']['name'] ?? $result['current']['location_name'] ?? 'Sta. Maria, Bulacan'),
        'current' => $result['current'],
        'forecast' => $daily,
        'max_wind' => $maxWind,
        'date' => $today,
    ];
}

function weather_code_description(int $code, string $language): string
{
    $descriptions = [
        0 => ['Clear', 'Maaliwalas'],
        1 => ['Mostly clear', 'Kadalasang maaliwalas'],
        2 => ['Partly cloudy', 'Bahagyang maulap'],
        3 => ['Overcast', 'Maulap'],
        45 => ['Foggy', 'Maulap at mahamog'],
        48 => ['Foggy', 'Maulap at mahamog'],
        51 => ['Light drizzle', 'Mahinang ambon'],
        53 => ['Drizzle', 'Ambon'],
        55 => ['Heavy drizzle', 'Malakas na ambon'],
        61 => ['Light rain', 'Mahinang ulan'],
        63 => ['Rainy', 'Maulan'],
        65 => ['Heavy rain', 'Malakas na ulan'],
        80 => ['Rain showers', 'Pabugso-bugsong ulan'],
        81 => ['Rain showers', 'Pabugso-bugsong ulan'],
        82 => ['Heavy rain showers', 'Malalakas na bugso ng ulan'],
        95 => ['Thunderstorms', 'Kulog at pagkidlat'],
        96 => ['Thunderstorms', 'Kulog at pagkidlat'],
        99 => ['Thunderstorms', 'Kulog at pagkidlat'],
    ];
    $description = $descriptions[$code] ?? ['Variable conditions', 'Pabagu-bagong panahon'];
    return $description[$language === 'English' ? 0 : 1];
}

function weather_plant_for_user(PDO $pdo, int $userId): ?array
{
    $query = $pdo->prepare(
        "SELECT p.name,
                (SELECT JSON_UNQUOTE(JSON_EXTRACT(s.analysis_result, '$.growth_stage'))
                 FROM plant_analysis_history s
                 WHERE s.user_id = p.user_id AND s.plant_id = p.id
                 ORDER BY s.created_at DESC LIMIT 1) AS growth_stage
         FROM plants p
         WHERE p.user_id = :user_id
         ORDER BY p.created_at DESC, p.id DESC LIMIT 1"
    );
    $query->execute(['user_id' => $userId]);
    $plant = $query->fetch();
    if ($plant === false) {
        return null;
    }
    return [
        'name' => (string) $plant['name'],
        'growth_stage' => is_string($plant['growth_stage']) && $plant['growth_stage'] !== 'Unable to Determine'
            ? $plant['growth_stage']
            : null,
    ];
}

function weather_advice(array $snapshot, string $language): array
{
    $forecast = $snapshot['forecast'];
    $rainProbability = (float) $forecast['precipitation_probability'];
    $precipitation = is_numeric($forecast['precipitation'] ?? null) ? (float) $forecast['precipitation'] : 0.0;
    $temperatureMax = (float) $forecast['temperature_max'];
    $weatherCode = (int) $forecast['weather_code'];
    $maxWind = is_numeric($snapshot['max_wind'] ?? null) ? (float) $snapshot['max_wind'] : 0.0;
    $rainExpected = $rainProbability >= 60 || $precipitation >= 5 || in_array($weatherCode, [61, 63, 65, 80, 81, 82, 95, 96, 99], true);
    $advice = [];
    if ($rainExpected) {
        $advice[] = $language === 'English'
            ? 'check soil moisture and avoid extra watering while the soil is wet'
            : 'suriin ang halumigmig ng lupa at iwasang magdilig kung basa pa';
    }
    if ($temperatureMax >= 33) {
        $advice[] = $language === 'English'
            ? 'watch for heat stress and water only if the soil is dry'
            : 'bantayan ang epekto ng init at magdilig lamang kung tuyo ang lupa';
    }
    if ($maxWind >= 30) {
        $advice[] = $language === 'English'
            ? 'secure supports around vulnerable plants'
            : 'patibayin ang suporta ng mga halamang madaling tamaan ng hangin';
    }
    if ($advice === []) {
        $advice[] = $language === 'English'
            ? 'continue checking plants based on soil moisture and condition'
            : 'patuloy na suriin ang mga halaman ayon sa kondisyon ng lupa at halaman';
    }
    return [
        'rain_expected' => $rainExpected,
        'temperature_max' => $temperatureMax,
        'rain_probability' => $rainProbability,
        'max_wind' => $maxWind,
        'description' => weather_code_description($weatherCode, $language),
        'advice' => $advice,
    ];
}

function weather_update_text(array $snapshot, ?array $plant, string $language): array
{
    $advice = weather_advice($snapshot, $language);
    $date = new DateTimeImmutable($snapshot['date'], new DateTimeZone('Asia/Manila'));
    $plantLabel = '';
    if ($plant !== null) {
        $plantLabel = $plant['name'];
        if ($plant['growth_stage'] !== null) {
            $plantLabel .= ' (' . $plant['growth_stage'] . ')';
        }
    }

    if ($language === 'English') {
        $title = "Today's weather";
        $message = sprintf(
            "Today's weather in %s is %s, with a high of %.1f C and %.0f%% chance of rain. %s%s.",
            $snapshot['location'],
            strtolower($advice['description']),
            $advice['temperature_max'],
            $advice['rain_probability'],
            $plantLabel !== '' ? 'For ' . $plantLabel . ', ' : '',
            implode('; ', $advice['advice'])
        );
        $smsAdvice = $advice['rain_expected']
            ? 'avoid watering if soil is wet'
            : ($advice['temperature_max'] >= 33 ? 'check soil and heat stress' : 'check vulnerable plants');
        $sms = sprintf(
            'TanimTrack: %s today: %s, high %.0f C, %.0f%% rain chance. %s%s.',
            'Sta. Maria',
            strtolower($advice['description']),
            $advice['temperature_max'],
            $advice['rain_probability'],
            $plantLabel !== '' ? $plantLabel . ': ' : '',
            $smsAdvice
        );
    } else {
        $title = 'Ulat ng panahon ngayong araw';
        $message = sprintf(
            "Ngayong %s sa %s: %s, pinakamataas na %.1f C at %.0f%% posibilidad ng ulan. %s%s.",
            $date->format('j F'),
            $snapshot['location'],
            strtolower($advice['description']),
            $advice['temperature_max'],
            $advice['rain_probability'],
            $plantLabel !== '' ? 'Para sa ' . $plantLabel . ', ' : '',
            implode('; ', $advice['advice'])
        );
        $smsAdvice = $advice['rain_expected']
            ? 'iwasan ang dilig kung basa ang lupa'
            : ($advice['temperature_max'] >= 33 ? 'suriin ang lupa at epekto ng init' : 'suriin ang mga halaman');
        $sms = sprintf(
            'TanimTrack: Sta. Maria ngayon: %s, mataas %.0f C, %.0f%% posibilidad ng ulan. %s%s.',
            strtolower($advice['description']),
            $advice['temperature_max'],
            $advice['rain_probability'],
            $plantLabel !== '' ? $plantLabel . ': ' : '',
            $smsAdvice
        );
    }

    if (preg_match('/^.{0,157}/us', $sms, $matches) === 1 && $matches[0] !== $sms) {
        $sms = rtrim($matches[0]) . '...';
    }
    return [
        'title' => $title,
        'message' => $message,
        'sms' => $sms,
        'advice' => $advice,
        'date_label' => $language === 'English' ? $date->format('F j') : $date->format('j F'),
    ];
}

function process_daily_weather_updates(PDO $pdo): void
{
    $now = new DateTimeImmutable('now', new DateTimeZone('Asia/Manila'));
    if (!weather_daily_time_is_due($now)) {
        return;
    }
    $localDate = $now->format('Y-m-d');
    $eventKey = 'weather-daily:' . $localDate;
    $pending = $pdo->prepare(
        'SELECT COUNT(*)
         FROM users u
         WHERE (u.daily_weather_notifications = 1 AND NOT EXISTS (
                  SELECT 1 FROM notifications n WHERE n.user_id = u.id AND n.event_key = :event_key
               ))
            OR (u.daily_weather_sms = 1 AND NOT EXISTS (
                  SELECT 1 FROM weather_sms_dispatches d WHERE d.user_id = u.id AND d.local_date = :local_date
               ))'
    );
    $pending->execute(['event_key' => $eventKey, 'local_date' => $localDate]);
    if ((int) $pending->fetchColumn() === 0) {
        return;
    }

    static $lastWeatherFetchAt = 0;
    if (time() - $lastWeatherFetchAt < 600) {
        return;
    }
    $lastWeatherFetchAt = time();
    $snapshot = fetch_daily_weather_snapshot();
    if ($snapshot === null) {
        return;
    }

    $users = $pdo->query(
        'SELECT id, mobile_number, preferred_language, daily_weather_notifications, daily_weather_sms
         FROM users
         WHERE daily_weather_notifications = 1 OR daily_weather_sms = 1'
    );
    $insertNotification = $pdo->prepare(
        'INSERT IGNORE INTO notifications
         (user_id, notification_type, title, message, localized_content, related_module, event_key)
         VALUES (:user_id, :type, :title, :message, :localized_content, :module, :event_key)'
    );
    $reserveSms = $pdo->prepare(
        'INSERT IGNORE INTO weather_sms_dispatches (user_id, local_date, sms_status, attempted_at)
         VALUES (:user_id, :local_date, :status, :attempted_at)'
    );
    $updateSms = $pdo->prepare(
        'UPDATE weather_sms_dispatches
         SET sms_status = :status, sms_batch_id = :batch_id, sms_error_code = :error_code
         WHERE id = :id AND user_id = :user_id'
    );

    foreach ($users->fetchAll() as $user) {
        $language = reminder_language($user['preferred_language'] ?? null);
        $plant = weather_plant_for_user($pdo, (int) $user['id']);
        if ((bool) $user['daily_weather_notifications']) {
            $english = weather_update_text($snapshot, $plant, 'English');
            $filipino = weather_update_text($snapshot, $plant, 'Filipino');
            $insertNotification->execute([
                'user_id' => $user['id'],
                'type' => 'daily_weather',
                'title' => $language === 'English' ? $english['title'] : $filipino['title'],
                'message' => $language === 'English' ? $english['message'] : $filipino['message'],
                'localized_content' => localized_notification_content(
                    $english['title'],
                    $english['message'],
                    $filipino['title'],
                    $filipino['message']
                ),
                'module' => 'climate',
                'event_key' => $eventKey,
            ]);
        }

        if (!(bool) $user['daily_weather_sms']) {
            continue;
        }
        $reserveSms->execute([
            'user_id' => $user['id'],
            'local_date' => $localDate,
            'status' => 'reserved',
            'attempted_at' => $now->format('Y-m-d H:i:s'),
        ]);
        if ($reserveSms->rowCount() !== 1) {
            continue;
        }
        $dispatchId = (int) $pdo->lastInsertId();
        $sms = weather_update_text($snapshot, $plant, $language)['sms'];
        try {
            $receipt = send_textbee_message((string) $user['mobile_number'], $sms);
            $updateSms->execute([
                'status' => $receipt['status'],
                'batch_id' => $receipt['batch_id'],
                'error_code' => $receipt['error_code'],
                'id' => $dispatchId,
                'user_id' => $user['id'],
            ]);
        } catch (SmsProviderException $error) {
            $status = in_array($error->deliveryStatus, ['failed', 'unknown'], true)
                ? $error->deliveryStatus
                : 'failed';
            $errorCode = preg_match('/^[A-Za-z0-9_.-]{1,64}$/D', $error->errorCode) === 1 ? $error->errorCode : 'provider_error';
            $updateSms->execute([
                'status' => $status,
                'batch_id' => null,
                'error_code' => $errorCode,
                'id' => $dispatchId,
                'user_id' => $user['id'],
            ]);
            textbee_log_failure('weather_sms_failed', [
                'error_name' => $errorCode,
                'http_status' => $error->httpStatus,
                'record_id' => $dispatchId,
            ]);
        } catch (Throwable $error) {
            $updateSms->execute([
                'status' => 'unknown',
                'batch_id' => null,
                'error_code' => 'unexpected_error',
                'id' => $dispatchId,
                'user_id' => $user['id'],
            ]);
            error_log('TanimTrack daily weather SMS outcome is unknown for dispatch ' . $dispatchId . '.');
        }
    }
}

if (!defined('TANIMTRACK_WORKER_LIBRARY_ONLY')) {
    while (true) {
        try {
            $pdo = pdo_connection();
        } catch (Throwable $error) {
            error_log('TanimTrack reminder worker database connection failed (' . get_class($error) . ').');
            sleep(60);
            continue;
        }

        foreach ([
            'care reminders' => 'process_care_reminders',
            'checklist reminders' => 'process_checklist_reminders',
            'daily weather updates' => 'process_daily_weather_updates',
        ] as $label => $processor) {
            try {
                $processor($pdo);
            } catch (Throwable $error) {
                error_log('TanimTrack ' . $label . ' worker failed: ' . $error->getMessage());
            }
        }

        try {
            sync_textbee_otp_delivery_statuses($pdo);
        } catch (Throwable $error) {
            error_log('TanimTrack TextBee delivery-status worker failed (' . get_class($error) . ').');
        }
        sleep(60);
    }
}
