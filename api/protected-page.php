<?php
declare(strict_types=1);

require __DIR__ . '/common.php';

start_app_session();
$pages = [
    'profile-setup' => __DIR__ . '/../profile-setup.html',
    'scanner' => __DIR__ . '/../dashboard.html',
    'plant-monitoring' => __DIR__ . '/../plant-monitoring.html',
    'dashboard' => __DIR__ . '/../TanimTrack Dashboard/index (1).html',
    'dist-profile-setup' => __DIR__ . '/../dist/profile-setup.html',
    'dist-scanner' => __DIR__ . '/../dist/dashboard.html',
    'dist-dashboard' => __DIR__ . '/../dist/TanimTrack Dashboard/index (1).html',
];
$page = is_string($_GET['page'] ?? null) ? $_GET['page'] : '';
if (!isset($pages[$page])) {
    http_response_code(404);
    exit('Page not found.');
}

$isProfileSetupPage = in_array($page, ['profile-setup', 'dist-profile-setup'], true);
if (session_user() === null && !($isProfileSetupPage && pending_profile_user_id() !== null)) {
    header('Location: ' . current_project_base_path() . '/index.html#signin', true, 302);
    exit;
}

header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-store');
readfile($pages[$page]);
