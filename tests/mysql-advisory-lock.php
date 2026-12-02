<?php
declare(strict_types=1);

require __DIR__ . '/../api/mysql-lock-name.php';

$host = getenv('TANODBUKID_DB_TEST_HOST') ?: '127.0.0.1';
$port = getenv('TANODBUKID_DB_TEST_PORT') ?: '3306';
$database = getenv('TANODBUKID_DB_NAME') ?: 'tanodbukid_db';
$username = getenv('TANODBUKID_DB_USER') ?: 'root';
$password = getenv('TANODBUKID_DB_PASSWORD') ?: '';
$dsn = "mysql:host={$host};port={$port};dbname={$database};charset=utf8mb4";
$options = [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_EMULATE_PREPARES => false];
$firstConnection = new PDO($dsn, $username, $password, $options);
$secondConnection = new PDO($dsn, $username, $password, $options);
$lockName = app_mysql_lock_name('care:', 'lock-test:' . bin2hex(random_bytes(16)));
$firstAcquired = false;
$secondAcquired = false;

try {
    if (strlen($lockName) > 64) {
        throw new RuntimeException('The generated lock name exceeds MySQL’s 64-character limit.');
    }

    $acquire = $firstConnection->prepare('SELECT GET_LOCK(:lock_name, :timeout)');
    $acquire->execute(['lock_name' => $lockName, 'timeout' => 1]);
    $firstAcquired = (int) $acquire->fetchColumn() === 1;
    if (!$firstAcquired) {
        throw new RuntimeException('The first connection failed to acquire the lock.');
    }

    $acquire = $secondConnection->prepare('SELECT GET_LOCK(:lock_name, :timeout)');
    $acquire->execute(['lock_name' => $lockName, 'timeout' => 0]);
    $secondAcquired = (int) $acquire->fetchColumn() === 1;
    if ($secondAcquired) {
        throw new RuntimeException('A concurrent connection acquired an already-held lock.');
    }

    $release = $firstConnection->prepare('SELECT RELEASE_LOCK(:lock_name)');
    $release->execute(['lock_name' => $lockName]);
    if ((int) $release->fetchColumn() !== 1) {
        throw new RuntimeException('The owning connection failed to release the lock.');
    }
    $firstAcquired = false;

    $acquire = $secondConnection->prepare('SELECT GET_LOCK(:lock_name, :timeout)');
    $acquire->execute(['lock_name' => $lockName, 'timeout' => 0]);
    $secondAcquired = (int) $acquire->fetchColumn() === 1;
    if (!$secondAcquired) {
        throw new RuntimeException('The lock was not available after the owner released it.');
    }

    $release = $secondConnection->prepare('SELECT RELEASE_LOCK(:lock_name)');
    $release->execute(['lock_name' => $lockName]);
    if ((int) $release->fetchColumn() !== 1) {
        throw new RuntimeException('The second owning connection failed to release the lock.');
    }
    $secondAcquired = false;

    echo 'MySQL advisory lock checks passed (length: ' . strlen($lockName) . ").\n";
} finally {
    foreach ([[$firstConnection, $firstAcquired], [$secondConnection, $secondAcquired]] as [$connection, $acquired]) {
        if ($acquired) {
            $release = $connection->prepare('SELECT RELEASE_LOCK(:lock_name)');
            $release->execute(['lock_name' => $lockName]);
        }
    }
}
