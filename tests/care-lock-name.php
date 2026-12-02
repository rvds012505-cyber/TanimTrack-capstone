<?php
declare(strict_types=1);

require __DIR__ . '/../api/mysql-lock-name.php';

function assertLockName(bool $condition, string $message): void
{
    if (!$condition) {
        throw new RuntimeException($message);
    }
}

$plantId = '95dd8c8f-cce8-4ed8-bdcb-372e4b54a3d8';
$userOne = app_mysql_lock_name('care:', '1:' . $plantId);
$userOneAgain = app_mysql_lock_name('care:', '1:' . $plantId);
$userTwo = app_mysql_lock_name('care:', '2:' . $plantId);
$otherPlant = app_mysql_lock_name('care:', '1:8f3d16a1-44bc-4fa2-bb05-4d463d609cc8');
$otherOperation = app_mysql_lock_name('water:', '1:' . $plantId);

assertLockName(strlen($userOne) <= 64, 'The generated lock name exceeds MySQL’s 64-character limit.');
assertLockName($userOne === $userOneAgain, 'The same identity did not produce a deterministic lock name.');
assertLockName($userOne !== $userTwo, 'Different users produced the same lock name.');
assertLockName($userOne !== $otherPlant, 'Different plants produced the same lock name.');
assertLockName($userOne !== $otherOperation, 'Different operations produced the same lock name.');

echo "Care lock-name tests passed.\n";
