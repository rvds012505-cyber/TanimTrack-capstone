<?php
declare(strict_types=1);

require __DIR__ . '/common.php';

require_method('POST');
start_app_session();
if (!destroy_app_session()) {
    error_log('TanimTrack session destruction failed.');
    json_response(['success' => false, 'message' => 'Unable to end the session. Please try again.'], 500);
}

json_response(['success' => true, 'message' => 'You have signed out.']);
