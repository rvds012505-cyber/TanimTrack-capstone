<?php
declare(strict_types=1);

function localized_notification_content(
    string $englishTitle,
    string $englishMessage,
    string $filipinoTitle,
    string $filipinoMessage
): string {
    return json_encode([
        'English' => ['title' => $englishTitle, 'message' => $englishMessage],
        'Filipino' => ['title' => $filipinoTitle, 'message' => $filipinoMessage],
    ], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
}

function notification_content_for_language(
    mixed $localizedContent,
    string $language,
    string $fallbackTitle,
    string $fallbackMessage
): array {
    $content = is_string($localizedContent) ? json_decode($localizedContent, true) : null;
    $languageContent = is_array($content) ? ($content[$language] ?? null) : null;
    if (!is_array($languageContent)
        || !is_string($languageContent['title'] ?? null)
        || !is_string($languageContent['message'] ?? null)
    ) {
        return ['title' => $fallbackTitle, 'message' => $fallbackMessage];
    }
    return [
        'title' => $languageContent['title'],
        'message' => $languageContent['message'],
    ];
}
