<?php
declare(strict_types=1);

function checklist_analysis_from_scan(array $scan): array
{
    $analysis = [];
    if (($scan['analysis_result'] ?? null) !== null) {
        $decoded = json_decode((string) $scan['analysis_result'], true);
        if (!is_array($decoded)) {
            throw new UnexpectedValueException('The saved scan analysis is not a JSON object.');
        }
        $analysis = $decoded;
    }

    foreach (['health_status', 'severity', 'detected_issue'] as $field) {
        if (!array_key_exists($field, $analysis) && isset($scan[$field]) && is_string($scan[$field])) {
            $analysis[$field] = $scan[$field];
        }
    }

    foreach (['visible_symptoms', 'possible_causes', 'recommendations', 'prevention_tips'] as $field) {
        if (is_array($analysis[$field] ?? null)) {
            continue;
        }

        $value = $scan[$field] ?? null;
        if (is_array($value)) {
            $analysis[$field] = $value;
            continue;
        }
        if (!is_string($value) || trim($value) === '') {
            continue;
        }

        $decoded = json_decode($value, true);
        if (json_last_error() !== JSON_ERROR_NONE || !is_array($decoded)) {
            throw new UnexpectedValueException('A saved scan list field is not valid JSON.');
        }
        $analysis[$field] = $decoded;
    }

    if (!array_key_exists('watering_advice', $analysis) && is_string($scan['watering_advice'] ?? null)) {
        $analysis['watering_advice'] = $scan['watering_advice'];
    }

    return $analysis;
}

function checklist_recommendations(array $analysis): array
{
    $savedCandidates = [];
    foreach (['recommendations', 'prevention_tips'] as $field) {
        if (!is_array($analysis[$field] ?? null)) {
            continue;
        }
        foreach ($analysis[$field] as $recommendation) {
            if (is_string($recommendation)) {
                $savedCandidates[] = trim($recommendation);
            }
        }
    }
    if (is_string($analysis['watering_advice'] ?? null)) {
        $savedCandidates[] = trim($analysis['watering_advice']);
    }

    $candidates = [];
    $healthStatus = is_string($analysis['health_status'] ?? null) ? $analysis['health_status'] : '';
    $leafCondition = is_string($analysis['leaf_condition'] ?? null) ? $analysis['leaf_condition'] : '';
    $discoloration = is_string($analysis['discoloration'] ?? null) ? $analysis['discoloration'] : '';
    $diseaseRisk = is_string($analysis['disease_risk'] ?? null) ? $analysis['disease_risk'] : '';
    $growthStage = is_string($analysis['growth_stage'] ?? null) ? $analysis['growth_stage'] : '';
    $uncertain = ($analysis['needs_verification'] ?? false) === true
        || $healthStatus === 'Uncertain'
        || ($analysis['plant_health'] ?? null) === 'Unable to Determine';

    if ($uncertain) {
        $candidates[] = 'Check the plant and its visible condition in person; this scan could not determine a diagnosis.';
        $candidates[] = 'Retake a clear, well-lit scan of the same plant so you can compare its visible condition.';
    } else {
        $leafTasks = [
            'Yellowing' => 'Inspect yellowing leaves over the next few days and record whether it spreads.',
            'Wilting' => 'Check soil moisture directly and note whether wilting continues before changing your watering routine.',
            'Browning' => 'Inspect browned leaves and nearby stems, then record any new changes.',
            'Visible spots' => 'Recheck spotted leaves and note whether spots spread to new growth.',
            'Holes or damage' => 'Inspect damaged leaves and nearby stems for visible pest activity; record what you find.',
            'Other visible abnormalities' => 'Recheck the visible leaf or stem changes and record whether they change.',
        ];
        if (isset($leafTasks[$leafCondition])) {
            $candidates[] = $leafTasks[$leafCondition];
        }

        $discolorationTasks = [
            'Yellowing' => 'Check whether yellowing is appearing on additional leaves and record any changes.',
            'Browning' => 'Check whether browning is appearing on additional leaves and record any changes.',
            'Other visible changes' => 'Monitor the visible color changes and note whether they spread.',
        ];
        if ($discoloration !== $leafCondition && isset($discolorationTasks[$discoloration])) {
            $candidates[] = $discolorationTasks[$discoloration];
        }

        if ($diseaseRisk === 'Possible disease symptoms') {
            $candidates[] = 'Watch for changes or spread in the visible symptoms; seek local agricultural advice if they worsen.';
        } elseif ($diseaseRisk === 'Possible pest damage') {
            $candidates[] = 'Inspect nearby leaves for visible pest activity and record what you find before considering any treatment.';
        }

        if ($healthStatus === 'Healthy') {
            $candidates[] = 'Check soil moisture directly before watering; a visual scan cannot measure soil moisture.';
            $stageTasks = [
                'Seedling' => 'Check new seedling growth for changes and protect it from harsh conditions.',
                'Vegetative Growth' => 'Record new leaf growth and compare it with your next scan.',
                'Mature Plant' => 'Inspect mature leaves and stems for new changes before your next scan.',
                'Ready for Harvest' => 'Inspect harvestable parts and check readiness before harvesting.',
            ];
            if (isset($stageTasks[$growthStage])) {
                $candidates[] = $stageTasks[$growthStage];
            }
        } elseif ($healthStatus !== '' && $healthStatus !== 'Uncertain') {
            $candidates[] = !empty($analysis['detected_issue'])
                ? 'Recheck the area flagged in this scan and note whether the visible changes worsen or spread.'
                : 'Recheck the previously flagged visible condition and note whether it changes or spreads.';
        }
    }

    if (!$uncertain) {
        foreach ($savedCandidates as $recommendation) {
            $candidates[] = $recommendation;
        }
    }
    $candidates[] = 'Record your observations and compare them with the next scan.';

    $unique = [];
    $keys = [];
    foreach ($candidates as $recommendation) {
        $recommendation = preg_replace('/\s+/u', ' ', trim($recommendation)) ?? '';
        if ($recommendation === ''
            || preg_match('/\b(?:pesticide|insecticide|fungicide|herbicide|fertili[sz]er|chemical(?:s)?|neem oil|spray(?:ing)?)\b/i', $recommendation) === 1) {
            continue;
        }
        if (preg_match('/^.{0,500}/us', $recommendation, $matches) === 1) {
            $recommendation = rtrim($matches[0]);
        }
        $key = strtolower($recommendation);
        if (isset($keys[$key])) {
            continue;
        }
        $keys[$key] = true;
        $unique[] = $recommendation;
        if (count($unique) >= 12) {
            break;
        }
    }
    return $unique;
}
