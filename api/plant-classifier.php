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
    $kind = $plant === null ? null : ($prediction['kind'] ?? 'leaf');
    $fruit = in_array($kind, ['fruit', 'vegetable'], true);
    $issue = $healthy || ($fruit && $condition === 'Fresh-looking ' . $kind) ? null : $condition;
    $filipino = $language === 'Filipino';
    $retake = $filipino ? 'Kunan nang malinaw ang isang dahon sa natural na liwanag.' : 'Take a clear photo of one leaf in natural light.';
    $explanation = $plant === null
        ? ($filipino ? 'Hindi matukoy ang halaman o kondisyon mula sa larawang ito.' : 'Unable to identify a supported leaf with sufficient confidence.')
        : ($filipino ? 'Ito ang pinakamalapit na tugma sa mga dahong kasama sa PlantVillage classifier.' : 'This is the closest match among the PlantVillage leaf classes.');
    if ($fruit) {
        $produce = $kind === 'vegetable' ? 'vegetable' : 'fruit';
        $explanation = $issue === null
            ? ($filipino ? 'Mukhang sariwa ang ani sa larawan. Suriin ang dahon para malaman ang kondisyon ng halaman.' : "The $produce looks fresh in this photo. Scan a leaf to assess the plant.")
            : ($filipino ? 'May posibleng pagkabulok sa ani. Suriin ang ani at dahon para matukoy ang sanhi.' : "The $produce shows possible spoilage. Inspect the produce and leaves to determine the cause.");
    } elseif (($prediction['reason'] ?? null) === 'low_image_detail') {
        $explanation = $filipino ? 'Hindi matukoy. Mangyaring kumuha ng mas malinaw na larawan.' : 'Unable to identify the plant. Please take a clearer photo.';
    }
    return [
        'success' => true,
        'plant_name' => $plant,
        'plant_part' => $kind,
        'scientific_name' => match ($plant) {
            'Tomato' => 'Solanum lycopersicum',
            'Potato' => 'Solanum tuberosum',
            'Mango' => 'Mangifera indica',
            'Cucumber' => 'Cucumis sativus',
            default => null,
        },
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
