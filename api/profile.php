<?php
declare(strict_types=1);

require __DIR__ . '/common.php';
require_once __DIR__ . '/sms-service.php';

$requestMethod = $_SERVER['REQUEST_METHOD'] ?? '';
if (!in_array($requestMethod, ['GET', 'POST', 'PUT'], true)) {
    header('Allow: GET, POST, PUT');
    json_response(['success' => false, 'message' => 'Method not allowed.'], 405);
}

start_app_session();
$sessionUser = session_user();
$pendingProfileUserId = $sessionUser === null ? pending_profile_user_id() : null;
$profileUserId = $sessionUser !== null ? $sessionUser['id'] : $pendingProfileUserId;
$isPendingProfileSetup = $sessionUser === null && $pendingProfileUserId !== null;
if ($profileUserId === null) {
    json_response(['success' => false, 'message' => 'Authentication is required.'], 401);
}

if ($requestMethod === 'POST') {
    $pdo = pdo_connection();
    $newPicture = save_profile_picture($_FILES['profile_picture'] ?? []);

    try {
        $lookup = $pdo->prepare('SELECT profile_picture FROM users WHERE id = :id LIMIT 1');
        $lookup->execute(['id' => $profileUserId]);
        $user = $lookup->fetch();
        if ($user === false) {
            delete_profile_picture($newPicture);
            $_SESSION = [];
            session_destroy();
            json_response(['success' => false, 'message' => 'Your session has expired. Please sign in again.'], 401);
        }

        $update = $pdo->prepare('UPDATE users SET profile_picture = :profile_picture WHERE id = :id');
        $update->execute(['profile_picture' => $newPicture, 'id' => $profileUserId]);
    } catch (PDOException $error) {
        delete_profile_picture($newPicture);
        error_log('TanimTrack profile picture update failed: ' . $error->getMessage());
        json_response(['success' => false, 'message' => 'Unable to save your profile picture right now.'], 503);
    }

    delete_profile_picture(is_string($user['profile_picture'] ?? null) ? $user['profile_picture'] : null);
    json_response([
        'success' => true,
        'profile_picture' => $newPicture,
    ]);
}

if ($requestMethod === 'PUT') {
    $data = read_json_request();
    $errors = [];
    $updates = [];
    $parameters = ['id' => $profileUserId];
    $smsOptInRequested = false;

    $barangays = [
        'Bagbaguin', 'Balasing', 'Buenavista', 'Bulac', 'Camangyanan', 'Catmon',
        'Caypombo', 'Caysio', 'Guyong', 'Lalakhan', 'Mag-asawang Sapa',
        'Mahabang Parang', 'Manggahan', 'Parada', 'Poblacion', 'Pulong Buhangin',
        'San Gabriel', 'San Jose Patag', 'San Vicente', 'Silangan', 'Sta. Clara',
        'Sta. Cruz', 'Tabing Bakod', 'Tumana',
    ];
    if (array_key_exists('full_name', $data)) {
        $fullName = is_string($data['full_name']) ? trim($data['full_name']) : '';
        if ($fullName === '' || strlen($fullName) > 150) {
            $errors['full_name'] = 'Enter a name no longer than 150 characters.';
        } else {
            $updates[] = 'full_name = :full_name';
            $parameters['full_name'] = $fullName;
        }
    }

    if (array_key_exists('barangay', $data) || $isPendingProfileSetup) {
        $barangay = is_string($data['barangay'] ?? null) ? trim($data['barangay']) : '';
        if (!in_array($barangay, $barangays, true)) {
            $errors['barangay'] = 'Select a barangay in Santa Maria, Bulacan.';
        } else {
            $updates[] = 'barangay = :barangay';
            $updates[] = 'municipality = :municipality';
            $updates[] = 'province = :province';
            $updates[] = 'farm_location = :farm_location';
            $parameters['barangay'] = $barangay;
            $parameters['municipality'] = 'Santa Maria';
            $parameters['province'] = 'Bulacan';
            $parameters['farm_location'] = sprintf('Barangay %s, Santa Maria, Bulacan', $barangay);
        }
    }

    if (array_key_exists('gardening_profile', $data)) {
        $gardeningData = $data['gardening_profile'];
        if (!is_array($gardeningData)) {
            $errors['gardening_profile'] = 'Submit valid gardening profile information.';
            $gardeningData = [];
        }

        $multiSelectOptions = [
            'current_gardening_practices' => [
                'Watering', 'Weeding', 'Pruning', 'Fertilizing/composting',
                'Pest and disease management', 'Other',
            ],
            'common_plant_problems' => [
                'Plant diseases', 'Pest problems', 'No known problems', 'Not sure', 'Other',
            ],
            'weather_related_risks' => [
                'Heavy rain/flooding', 'Dry periods/water shortage', 'Extreme heat',
                'Strong winds/typhoons', 'None experienced', 'Not sure', 'Other',
            ],
        ];
        $profile = [];
        foreach ($multiSelectOptions as $key => $allowedOptions) {
            $values = $gardeningData[$key] ?? [];
            if (!is_array($values)) {
                $errors[$key] = 'Choose valid options.';
                $values = [];
            }
            $selected = [];
            foreach ($values as $value) {
                if (!is_string($value) || !in_array($value, $allowedOptions, true)) {
                    $errors[$key] = 'Choose valid options.';
                    continue;
                }
                if (!in_array($value, $selected, true)) {
                    $selected[] = $value;
                }
            }
            $profile[$key] = $selected;
        }
        $updates[] = 'gardening_profile = JSON_MERGE_PATCH(COALESCE(gardening_profile, JSON_OBJECT()), CAST(:gardening_profile AS JSON))';
        $parameters['gardening_profile'] = json_encode($profile, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
    }

    if (array_key_exists('age', $data)) {
        $age = $data['age'];
        if ($age !== null && (!is_int($age) || $age < 13 || $age > 120)) {
            $errors['age'] = 'Age must be a whole number from 13 to 120.';
        } else {
            $updates[] = 'age = :age';
            $parameters['age'] = $age;
        }
    }

    if (array_key_exists('gender', $data)) {
        $gender = $data['gender'];
        if ($gender !== null && (!is_string($gender) || strlen(trim($gender)) > 32)) {
            $errors['gender'] = 'Choose a valid gender value.';
        } else {
            $updates[] = 'gender = :gender';
            $parameters['gender'] = is_string($gender) ? trim($gender) : null;
        }
    }

    if (array_key_exists('preferred_language', $data)) {
        $language = $data['preferred_language'];
        if (!is_string($language) || !in_array($language, ['English', 'Filipino'], true)) {
            $errors['preferred_language'] = 'Choose English or Filipino.';
        } else {
            $updates[] = 'preferred_language = :preferred_language';
            $parameters['preferred_language'] = $language;
        }
    }

    if (array_key_exists('notification_preferences', $data)) {
        $preferences = $data['notification_preferences'];
        if (!is_array($preferences)) {
            $errors['notification_preferences'] = 'Submit valid notification preferences.';
        } else {
            foreach ([
                'daily_weather_notifications' => 'daily_weather_notifications',
                'daily_weather_sms' => 'daily_weather_sms',
            ] as $input => $column) {
                if (!array_key_exists($input, $preferences)) {
                    continue;
                }
                if (!is_bool($preferences[$input])) {
                    $errors[$input] = 'Choose whether this notification is enabled.';
                    continue;
                }
                if ($input === 'daily_weather_sms' && $preferences[$input]) {
                    if (!otp_sms_configured()) {
                        json_response(['success' => false, 'message' => 'Daily SMS is unavailable until the SMS provider is configured.'], 503);
                    }
                    $smsOptInRequested = true;
                }
                $updates[] = $column . ' = :' . $column;
                $parameters[$column] = $preferences[$input] ? 1 : 0;
            }
        }
    }

    if ($errors !== []) {
        json_response([
            'success' => false,
            'message' => 'Please correct the highlighted profile information.',
            'errors' => $errors,
        ], 422);
    }

    if ($isPendingProfileSetup) {
        $updates[] = 'profile_setup_completed_at = COALESCE(profile_setup_completed_at, UTC_TIMESTAMP())';
    }

    try {
        $pdo = pdo_connection();
        if ($smsOptInRequested) {
            $phoneQuery = $pdo->prepare('SELECT mobile_number FROM users WHERE id = :id LIMIT 1');
            $phoneQuery->execute(['id' => $profileUserId]);
            $mobileNumber = $phoneQuery->fetchColumn();
            if (!is_string($mobileNumber) || normalize_mobile_number($mobileNumber) === null) {
                json_response([
                    'success' => false,
                    'message' => 'A valid mobile number is required to enable SMS updates.',
                    'errors' => ['daily_weather_sms' => 'A valid mobile number is required to enable SMS updates.'],
                ], 422);
            }
        }
        if ($updates !== []) {
            $update = $pdo->prepare('UPDATE users SET ' . implode(', ', $updates) . ' WHERE id = :id');
            $update->execute($parameters);
        }
        if ($updates === [] || $update->rowCount() === 0) {
            $lookup = $pdo->prepare('SELECT id FROM users WHERE id = :id LIMIT 1');
            $lookup->execute(['id' => $profileUserId]);
            if ($lookup->fetchColumn() === false) {
                $_SESSION = [];
                session_destroy();
                json_response(['success' => false, 'message' => 'Your session has expired. Please sign in again.'], 401);
            }
        }
        $savedProfile = profile_response($pdo, $profileUserId);
        if ($savedProfile === null) {
            $_SESSION = [];
            session_destroy();
            json_response(['success' => false, 'message' => 'Your session has expired. Please sign in again.'], 401);
        }
    } catch (PDOException $error) {
        error_log('TanimTrack profile update failed: ' . $error->getMessage());
        json_response(['success' => false, 'message' => 'Unable to save your profile right now.'], 503);
    } catch (JsonException $error) {
        error_log('TanimTrack profile data could not be encoded: ' . $error->getMessage());
        json_response(['success' => false, 'message' => 'Unable to save your profile right now.'], 500);
    }

    if ($isPendingProfileSetup) {
        clear_pending_profile_setup();
    }
    json_response([
        'success' => true,
        'profile' => $savedProfile,
        'login_required' => $isPendingProfileSetup,
    ]);
}

try {
    $profile = profile_response(pdo_connection(), $profileUserId);
} catch (PDOException $error) {
    error_log('TanimTrack profile lookup failed: ' . $error->getMessage());
    json_response(['success' => false, 'message' => 'Unable to load your account information right now.'], 503);
} catch (JsonException $error) {
    error_log('TanimTrack gardening profile could not be decoded: ' . $error->getMessage());
    json_response(['success' => false, 'message' => 'Unable to load your profile right now.'], 500);
}

if ($profile === null) {
    $_SESSION = [];
    session_destroy();
    json_response(['success' => false, 'message' => 'Your session has expired. Please sign in again.'], 401);
}

json_response(['success' => true, 'profile' => $profile]);

function profile_response(PDO $pdo, int $userId): ?array
{
    $statement = $pdo->prepare(
        'SELECT id, full_name, respondent_name, email, mobile_number, age, gender, barangay,
                municipality, province, farm_location, gardening_profile, preferred_language,
                daily_weather_notifications, daily_weather_sms, created_at, profile_picture
         FROM users WHERE id = :id LIMIT 1'
    );
    $statement->execute(['id' => $userId]);
    $user = $statement->fetch();
    if ($user === false) {
        return null;
    }

    $plantQuery = $pdo->prepare('SELECT name FROM plants WHERE user_id = :user_id ORDER BY created_at DESC, id DESC');
    $plantQuery->execute(['user_id' => $userId]);
    $plants = array_values(array_filter(array_map(
        static fn (mixed $name): string => is_string($name) ? $name : '',
        $plantQuery->fetchAll(PDO::FETCH_COLUMN)
    ), static fn (string $name): bool => $name !== ''));

    $gardeningProfile = $user['gardening_profile'] === null
        ? []
        : json_decode((string) $user['gardening_profile'], true, 512, JSON_THROW_ON_ERROR);
    if (!is_array($gardeningProfile)) {
        throw new JsonException('Gardening profile must decode to an object.');
    }

    $location = null;
    if (is_string($user['barangay']) && $user['barangay'] !== ''
        && is_string($user['municipality']) && $user['municipality'] !== ''
        && is_string($user['province']) && $user['province'] !== ''
    ) {
        $location = sprintf(
            'Barangay %s, %s, %s.',
            $user['barangay'],
            $user['municipality'],
            $user['province']
        );
    }

    return [
        'id' => (int) $user['id'],
        'full_name' => (string) $user['full_name'],
        'respondent_name' => is_string($user['respondent_name']) ? $user['respondent_name'] : null,
        'email' => (string) $user['email'],
        'mobile_number' => (string) $user['mobile_number'],
        'age' => $user['age'] === null ? null : (int) $user['age'],
        'gender' => is_string($user['gender']) ? $user['gender'] : null,
        'barangay' => is_string($user['barangay']) ? $user['barangay'] : null,
        'municipality' => is_string($user['municipality']) ? $user['municipality'] : null,
        'province' => is_string($user['province']) ? $user['province'] : null,
        'location' => $location ?? (is_string($user['farm_location']) && trim($user['farm_location']) !== ''
            ? trim($user['farm_location'])
            : null),
        'plants' => $plants,
        'gardening_profile' => (object) $gardeningProfile,
        'preferred_language' => $user['preferred_language'] === 'English' ? 'English' : 'Filipino',
        'notification_preferences' => [
            'daily_weather_notifications' => (bool) $user['daily_weather_notifications'],
            'daily_weather_sms' => (bool) $user['daily_weather_sms'],
        ],
        'sms_notifications_available' => otp_sms_configured(),
        'created_at' => $user['created_at'],
        'profile_picture' => is_string($user['profile_picture']) ? $user['profile_picture'] : null,
    ];
}
