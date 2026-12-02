<?php
declare(strict_types=1);

require __DIR__ . '/common.php';

$requestMethod = $_SERVER['REQUEST_METHOD'] ?? '';
if (!in_array($requestMethod, ['GET', 'POST', 'PUT'], true)) {
    header('Allow: GET, POST, PUT');
    json_response(['success' => false, 'message' => 'Method not allowed.'], 405);
}

start_app_session();
$sessionUser = session_user();
if ($sessionUser === null) {
    json_response(['success' => false, 'message' => 'Authentication is required.'], 401);
}

$pdo = pdo_connection();

if ($requestMethod === 'GET') {
    try {
        $statement = $pdo->prepare(
            'SELECT p.id, p.name, p.species, p.location, p.planted_on, p.estimated_maturity_days, p.created_at,
                    latest_scan.id AS latest_scan_id, latest_scan.created_at AS latest_scanned_at,
                    latest_scan.health_status AS latest_health_status, latest_scan.image_path AS latest_image_path,
                    COALESCE(latest_scan_growth.growth_stage, latest_stage.growth_stage) AS growth_stage,
                    latest_scan.leaf_count AS latest_leaf_count,
                    latest_scan.plant_size_cm AS latest_plant_size_cm,
                    latest_scan.plant_height_cm AS latest_plant_height_cm
             FROM plants AS p
             LEFT JOIN (
                 SELECT h.user_id, h.plant_id, h.id, h.created_at, h.health_status, h.image_path,
                        h.leaf_count, h.plant_size_cm, h.plant_height_cm,
                        ROW_NUMBER() OVER (
                            PARTITION BY h.user_id, h.plant_id
                            ORDER BY h.created_at DESC, h.id DESC
                        ) AS scan_rank
                 FROM plant_analysis_history AS h
                 WHERE h.user_id = :scan_user_id AND h.plant_id IS NOT NULL
             ) AS latest_scan
                 ON latest_scan.user_id = p.user_id
                AND latest_scan.plant_id = p.id
                AND latest_scan.scan_rank = 1
             LEFT JOIN (
                 SELECT h.user_id, h.plant_id,
                        JSON_UNQUOTE(JSON_EXTRACT(h.analysis_result, \'$.growth_stage\')) AS growth_stage,
                        ROW_NUMBER() OVER (
                            PARTITION BY h.user_id, h.plant_id
                            ORDER BY h.created_at DESC, h.id DESC
                        ) AS growth_rank
                 FROM plant_analysis_history AS h
                 WHERE h.user_id = :growth_user_id
                   AND h.plant_id IS NOT NULL
                   AND JSON_UNQUOTE(JSON_EXTRACT(h.analysis_result, \'$.growth_stage\')) IS NOT NULL
                   AND JSON_UNQUOTE(JSON_EXTRACT(h.analysis_result, \'$.growth_stage\')) <> \'\'
                   AND JSON_UNQUOTE(JSON_EXTRACT(h.analysis_result, \'$.growth_stage\')) <> \'Unable to Determine\'
             ) AS latest_scan_growth
                 ON latest_scan_growth.user_id = p.user_id
                AND latest_scan_growth.plant_id = p.id
                AND latest_scan_growth.growth_rank = 1
             LEFT JOIN (
                 SELECT a.user_id, a.plant_id, a.growth_stage,
                        ROW_NUMBER() OVER (
                            PARTITION BY a.user_id, a.plant_id
                            ORDER BY a.activity_date DESC, a.created_at DESC, a.id DESC
                        ) AS stage_rank
                 FROM farm_activities AS a
                 WHERE a.user_id = :stage_user_id
                   AND a.activity_type = \'Plant Growth\'
                   AND a.plant_id IS NOT NULL
                   AND a.growth_stage IS NOT NULL
                   AND a.growth_stage <> \'\'
             ) AS latest_stage
                 ON latest_stage.user_id = p.user_id
                AND latest_stage.plant_id = p.id
                AND latest_stage.stage_rank = 1
             WHERE p.user_id = :user_id
             ORDER BY p.created_at DESC, p.id DESC'
        );
        $statement->execute([
            'scan_user_id' => $sessionUser['id'],
            'growth_user_id' => $sessionUser['id'],
            'stage_user_id' => $sessionUser['id'],
            'user_id' => $sessionUser['id'],
        ]);
        $plants = array_map(static fn (array $row): array => [
            'id' => (string) $row['id'],
            'name' => (string) $row['name'],
            'species' => $row['species'] !== null ? (string) $row['species'] : '',
            'location' => $row['location'] !== null ? (string) $row['location'] : '',
            'planted_on' => $row['planted_on'] !== null ? (string) $row['planted_on'] : null,
            'estimated_maturity_days' => $row['estimated_maturity_days'] !== null
                ? (int) $row['estimated_maturity_days']
                : null,
            'created_at' => (string) $row['created_at'],
            'growth_stage' => $row['growth_stage'] !== null ? (string) $row['growth_stage'] : '',
            'latest_scan' => $row['latest_scan_id'] !== null ? [
                'id' => (string) $row['latest_scan_id'],
                'scanned_at' => (string) $row['latest_scanned_at'],
                'image_url' => $row['latest_image_path'] !== null
                    ? '/api/plant-monitoring.php?image=' . rawurlencode((string) $row['latest_scan_id'])
                    : null,
                'health_status' => (string) $row['latest_health_status'],
                'leaf_count' => $row['latest_leaf_count'] !== null ? (int) $row['latest_leaf_count'] : null,
                'plant_size_cm' => $row['latest_plant_size_cm'] !== null ? (float) $row['latest_plant_size_cm'] : null,
                'plant_height_cm' => $row['latest_plant_height_cm'] !== null ? (float) $row['latest_plant_height_cm'] : null,
            ] : null,
        ], $statement->fetchAll());
    } catch (PDOException $error) {
        error_log('TanimTrack plant lookup failed: ' . $error->getMessage());
        json_response(['success' => false, 'message' => 'Unable to load registered plants. Please try again.'], 503);
    }

    json_response(['success' => true, 'plants' => $plants]);
}

$data = read_json_request();
$name = trim(is_string($data['name'] ?? null) ? $data['name'] : '');
$species = trim(is_string($data['species'] ?? null) ? $data['species'] : '');
$location = trim(is_string($data['location'] ?? null) ? $data['location'] : '');
$plantedOn = trim(is_string($data['planted_on'] ?? null) ? $data['planted_on'] : '');
$plantId = trim(is_string($data['id'] ?? null) ? $data['id'] : '');
$maturityInput = $data['estimated_maturity_days'] ?? null;
$maturityText = is_int($maturityInput) || is_string($maturityInput) ? trim((string) $maturityInput) : '';
$estimatedMaturityDays = null;

$errors = [];
if ($name === '' || mb_strlen($name, 'UTF-8') > 120) {
    $errors['name'] = 'Enter a plant name (up to 120 characters).';
}
if (mb_strlen($species, 'UTF-8') > 120) {
    $errors['species'] = 'Species must be 120 characters or fewer.';
}
if (mb_strlen($location, 'UTF-8') > 200) {
    $errors['location'] = 'Location must be 200 characters or fewer.';
}
if ($plantedOn !== '') {
    $parsedDate = DateTimeImmutable::createFromFormat('!Y-m-d', $plantedOn);
    if ($parsedDate === false || $parsedDate->format('Y-m-d') !== $plantedOn) {
        $errors['planted_on'] = 'Enter a valid planting date.';
    }
}
if ($maturityInput !== null && $maturityInput !== '') {
    if ((!is_int($maturityInput) && !is_string($maturityInput))
        || preg_match('/^\d{1,5}$/D', $maturityText) !== 1
        || (int) $maturityText < 1
        || (int) $maturityText > 65535) {
        $errors['estimated_maturity_days'] = 'Enter an estimated maturity duration from 1 to 65535 days.';
    } else {
        $estimatedMaturityDays = (int) $maturityText;
    }
}
if ($requestMethod === 'PUT'
    && preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iD', $plantId) !== 1) {
    $errors['id'] = 'Choose a valid registered plant to update.';
}
if ($errors !== []) {
    json_response(['success' => false, 'message' => 'Please correct the plant details.', 'errors' => $errors], 422);
}

if ($requestMethod === 'PUT') {
    try {
        $existing = $pdo->prepare(
            'SELECT created_at FROM plants WHERE id = :id AND user_id = :user_id LIMIT 1'
        );
        $existing->execute(['id' => $plantId, 'user_id' => $sessionUser['id']]);
        $createdAt = $existing->fetchColumn();
        if ($createdAt === false) {
            json_response(['success' => false, 'message' => 'This plant is no longer available.'], 404);
        }

        $statement = $pdo->prepare(
            'UPDATE plants
             SET name = :name, species = :species, location = :location,
                 planted_on = :planted_on, estimated_maturity_days = :estimated_maturity_days
             WHERE id = :id AND user_id = :user_id'
        );
        $statement->execute([
            'id' => $plantId,
            'user_id' => $sessionUser['id'],
            'name' => $name,
            'species' => $species !== '' ? $species : null,
            'location' => $location !== '' ? $location : null,
            'planted_on' => $plantedOn !== '' ? $plantedOn : null,
            'estimated_maturity_days' => $estimatedMaturityDays,
        ]);
        json_response([
            'success' => true,
            'plant' => [
                'id' => $plantId,
                'name' => $name,
                'species' => $species,
                'location' => $location,
                'planted_on' => $plantedOn !== '' ? $plantedOn : null,
                'estimated_maturity_days' => $estimatedMaturityDays,
                'created_at' => (string) $createdAt,
            ],
        ]);
    } catch (Throwable $error) {
        error_log('TanimTrack plant update failed: ' . $error->getMessage());
        json_response(['success' => false, 'message' => 'Unable to update this plant. Please try again.'], 503);
    }
}

try {
    $plant = [
        'id' => app_uuid_v4(),
        'name' => $name,
        'species' => $species !== '' ? $species : null,
        'location' => $location !== '' ? $location : null,
        'planted_on' => $plantedOn !== '' ? $plantedOn : null,
        'estimated_maturity_days' => $estimatedMaturityDays,
    ];
    $statement = $pdo->prepare(
        'INSERT INTO plants (id, user_id, name, species, location, planted_on, estimated_maturity_days)
         VALUES (:id, :user_id, :name, :species, :location, :planted_on, :estimated_maturity_days)'
    );
    $statement->execute([
        'id' => $plant['id'],
        'user_id' => $sessionUser['id'],
        'name' => $plant['name'],
        'species' => $plant['species'],
        'location' => $plant['location'],
        'planted_on' => $plant['planted_on'],
        'estimated_maturity_days' => $plant['estimated_maturity_days'],
    ]);
    $plant['created_at'] = (new DateTimeImmutable())->format('Y-m-d H:i:s');
} catch (Throwable $error) {
    error_log('TanimTrack plant registration failed: ' . $error->getMessage());
    json_response(['success' => false, 'message' => 'Unable to register this plant. Please try again.'], 503);
}

json_response(['success' => true, 'plant' => $plant], 201);
