<?php
declare(strict_types=1);

require __DIR__ . '/../api/plant-care-checklist-recommendations.php';

function assertChecklistContains(array $items, string $expected): void
{
    foreach ($items as $item) {
        if (str_contains($item, $expected)) {
            return;
        }
    }
    throw new RuntimeException('Expected checklist task was not found: ' . $expected);
}

function assertChecklistDoesNotContain(array $items, string $unexpected): void
{
    foreach ($items as $item) {
        if (stripos($item, $unexpected) !== false) {
            throw new RuntimeException('Unexpected checklist task content: ' . $unexpected);
        }
    }
}

$healthySeedling = checklist_recommendations([
    'health_status' => 'Healthy',
    'plant_health' => 'Healthy',
    'growth_stage' => 'Seedling',
    'recommendations' => [],
    'prevention_tips' => [],
]);
assertChecklistContains($healthySeedling, 'soil moisture');
assertChecklistContains($healthySeedling, 'seedling growth');

$yellowing = checklist_recommendations([
    'health_status' => 'Diseased',
    'leaf_condition' => 'Yellowing',
    'discoloration' => 'Yellowing',
    'recommendations' => [],
]);
assertChecklistContains($yellowing, 'yellowing leaves');

$pestConcern = checklist_recommendations([
    'health_status' => 'Pest-Affected',
    'disease_risk' => 'Possible pest damage',
    'recommendations' => ['Apply a pesticide to remove pests.'],
]);
assertChecklistContains($pestConcern, 'visible pest activity');
assertChecklistDoesNotContain($pestConcern, 'pesticide');
if ($yellowing === $pestConcern) {
    throw new RuntimeException('Different scan findings produced identical checklists.');
}

$uncertain = checklist_recommendations([
    'health_status' => 'Uncertain',
    'plant_health' => 'Unable to Determine',
    'needs_verification' => true,
    'recommendations' => [],
]);
assertChecklistContains($uncertain, 'could not determine a diagnosis');
assertChecklistContains($uncertain, 'well-lit scan');

$legacyScan = checklist_analysis_from_scan([
    'analysis_result' => null,
    'health_status' => 'Healthy',
    'recommendations' => '[]',
    'prevention_tips' => '[]',
    'watering_advice' => null,
]);
assertChecklistContains(checklist_recommendations($legacyScan), 'soil moisture');

echo "Plant care checklist recommendation tests passed.\n";
