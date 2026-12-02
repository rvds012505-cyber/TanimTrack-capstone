<?php
declare(strict_types=1);

function app_mysql_lock_name(string $prefix, string $identity): string
{
    $maxLength = 64;
    if ($prefix === '' || strlen($prefix) >= $maxLength) {
        throw new InvalidArgumentException('A MySQL lock prefix must be between 1 and 63 bytes.');
    }

    return $prefix . substr(hash('sha256', $identity), 0, $maxLength - strlen($prefix));
}
