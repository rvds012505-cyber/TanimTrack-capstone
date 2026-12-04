<?php
declare(strict_types=1);

function classify_plant_image(string $path, string $mimeType, string $language): array
{
    $url = trim((string) getenv('CLASSIFIER_URL'));
    $token = trim((string) getenv('CLASSIFIER_TOKEN'));
    if (strlen($token) < 32 || !filter_var($url, FILTER_VALIDATE_URL)
        || parse_url($url, PHP_URL_SCHEME) !== 'https') {
        json_response(['success' => false, 'message' => 'Plant analysis service is not configured.'], 503);
    }

    $request = curl_init($url);
    curl_setopt_array($request, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => ['image' => new CURLFile($path, $mimeType, 'crop-image')],
        CURLOPT_HTTPHEADER => ['Accept: application/json', 'Authorization: Bearer ' . $token],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 8,
        CURLOPT_TIMEOUT => 55,
    ]);
    $body = curl_exec($request);
    $status = (int) curl_getinfo($request, CURLINFO_RESPONSE_CODE);
    $timedOut = curl_errno($request) === CURLE_OPERATION_TIMEDOUT;
    curl_close($request);

    if ($status !== 200 || !is_string($body)) {
        error_log('TanimTrack classifier HTTP ' . $status);
        $code = in_array($status, [413, 415], true) ? $status : ($timedOut ? 504 : 503);
        $message = match ($code) {
            413 => 'Choose a smaller image.',
            415 => 'Choose a valid JPEG, PNG, or WebP image.',
            504 => 'The scanner took too long. Please retry.',
            default => 'The plant analysis service is unavailable. Please retry.',
        };
        json_response(['success' => false, 'message' => $message], $code);
    }

    $prediction = json_decode($body, true);
    $label = $prediction['label'] ?? null;
    if (!is_array($prediction) || !array_key_exists('label', $prediction)
        || ($label !== null && (!is_string($label) || strlen($label) > 140
            || !preg_match('/\A[a-zA-Z0-9 _,()-]+___[a-zA-Z0-9 _,()-]+\z/', $label)))) {
        json_response(['success' => false, 'message' => 'The scanner returned an invalid result. Please retry.'], 502);
    }

    $plant = $condition = null;
    if ($label !== null) {
        [$plant, $condition] = array_map(static fn(string $part): string => trim(str_replace('_', ' ', $part)), explode('___', $label, 2));
    }
    $healthy = $condition === 'healthy';
    $fruit = $plant !== null && ($prediction['kind'] ?? null) === 'fruit';
    $issue = $healthy || ($fruit && $condition === 'Fresh-looking fruit') ? null : $condition;
    $filipino = $language === 'Filipino';
    $retake = $filipino ? 'Kunan nang malinaw ang isang dahon sa natural na liwanag.' : 'Take a clear photo of one leaf in natural light.';
    $explanation = $plant === null
        ? ($filipino ? 'Hindi matukoy ang halaman o kondisyon mula sa larawang ito.' : 'Unable to identify a supported leaf with sufficient confidence.')
        : ($filipino ? 'Ito ang pinakamalapit na tugma sa mga dahong kasama sa PlantVillage classifier.' : 'This is the closest match among the PlantVillage leaf classes.');
    if ($fruit) {
        $explanation = $issue === null
            ? ($filipino ? 'Mukhang sariwa ang bunga sa larawan. Suriin ang dahon para malaman ang kondisyon ng halaman.' : 'The fruit looks fresh in this photo. Scan a leaf to assess the plant.')
            : ($filipino ? 'May posibleng pagkabulok sa bunga. Suriin ang bunga at dahon para matukoy ang sanhi.' : 'The fruit shows possible spoilage. Inspect the fruit and leaves to determine the cause.');
    }
    return [
        'success' => true,
        'plant_name' => $plant,
        'alternative_identifications' => [],
        'identification_explanation' => $explanation,
        'detected_issue' => $issue,
        'health_status' => $healthy ? 'Healthy' : 'Uncertain',
        'plant_health' => $healthy ? 'Healthy' : 'Unable to Determine',
        'leaf_condition' => 'Unable to Determine',
        'growth_stage' => 'Unable to Determine',
        'disease_risk' => 'Requires further inspection',
        'discoloration' => 'Unable to Determine',
        'severity' => $healthy ? 'None' : 'Unknown',
        'confidence' => $plant === null ? 'Unknown' : 'Medium',
        'analysis' => $explanation,
        'needs_verification' => true,
        'visible_symptoms' => [],
        'possible_causes' => $fruit || $issue === null ? [] : [$issue],
        'recommendations' => [$retake],
        'prevention_tips' => [],
        'provider' => $fruit ? 'BanNano fruit classifier' : 'PlantVillage DINOv2',
    ];
}
