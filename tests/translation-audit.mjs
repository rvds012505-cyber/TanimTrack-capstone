import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const dictionaryPath = new URL('../js/dashboard-i18n.js', import.meta.url)
const dictionarySource = await readFile(dictionaryPath, 'utf8')
const entries = [...dictionarySource.matchAll(
  /^\s*\['((?:\\.|[^'])*)',\s*'((?:\\.|[^'])*)'\],?\s*$/gm,
)].map(([, key, value]) => [
  key.replace(/\\'/g, "'").replace(/\\\\/g, '\\'),
  value.replace(/\\'/g, "'").replace(/\\\\/g, '\\'),
])

assert.ok(entries.length > 0, 'The translation dictionary should contain entries.')
const keys = entries.map(([key]) => key)
assert.equal(new Set(keys).size, keys.length, 'English translation keys must be unique.')
assert.ok(entries.every(([, value]) => value.trim()), 'Filipino translations must not be empty.')

const requiredKeys = [
  'Home',
  'Scan Plant',
  'Plant Health',
  'Growth Stage',
  'Start Live Camera',
  'Pause Analysis',
  'Garden Logs',
  'Watering Guide',
  'Climate Risk Forecaster',
  'TanimTrack AI is thinking…',
  'Retry',
  'No monitoring records yet. Add a plant scan to start tracking growth and health.',
  'Personal Information',
  'Basic Information',
  'Farming Information',
  'Preferences and Notifications',
  'Full Name',
  'Email Address',
  'Phone Number',
  'Profile Picture',
  'Plants Being Grown',
  'Registered Plants',
  'Preferred Language',
  'Daily Weather Notifications',
  'Daily Weather SMS',
  'Change Phone Number',
  'Send Verification Code',
  'Verify and Update Number',
  'Account unavailable',
  'Not available',
  'Unable to load account information.',
]
for (const key of requiredKeys) {
  assert.ok(keys.includes(key), `Missing Filipino translation for "${key}".`)
}

const landingPage = await readFile(new URL('../index.html', import.meta.url), 'utf8')
const onboardingScript = await readFile(new URL('../TANIMTRACK/script.js', import.meta.url), 'utf8')
const landingStyles = await readFile(new URL('../TANIMTRACK/styles.css', import.meta.url), 'utf8')
const profilePage = await readFile(new URL('../profile-setup.html', import.meta.url), 'utf8')
const authScript = await readFile(new URL('../js/app.js', import.meta.url), 'utf8')
const dashboardPage = await readFile(new URL('../TanimTrack Dashboard/index (1).html', import.meta.url), 'utf8')
const phoneApi = await readFile(new URL('../api/profile-phone.php', import.meta.url), 'utf8')
assert.match(landingPage, /name="viewport" content="width=device-width, initial-scale=1\.0, viewport-fit=cover"/)
assert.match(landingPage, /id="landing-app" class="phone-frame"[^>]*data-i18n-ignore>/)
assert.match(landingPage, /<div class="app-shell">[\s\S]*id="intro-screen" class="screen journey-screen welcome-screen active intro-entrance"/)
assert.match(landingPage, /<h1 id="welcome-title">TanimTrack<\/h1>/)
assert.match(landingPage, /<p class="welcome-tagline">Keep your plants alive<\/p>/)
assert.doesNotMatch(landingPage, /Used by over 10m plant lovers|welcome-support/)
assert.match(landingPage, /Get Started With TanimTrack/)
assert.match(landingPage, /Already a member\? <a href="#signin">Sign in here →<\/a>/)
assert.doesNotMatch(landingPage, /GROWING TOGETHER|YOUR GARDEN, MADE SIMPLE|Grow confidently, one plant at a time/)
assert.match(landingStyles, /url\("\.\.\/newbackground\.jpg"\)/)
assert.match(landingStyles, /\.welcome-screen::before\s*\{[^}]*background-image:\s*url\("\.\.\/newbackground\.jpg"\);[^}]*mask-image:\s*linear-gradient\(to bottom,\s*#000 0%,\s*#000 85%,\s*transparent 97%,\s*transparent 100%\)/s)
assert.doesNotMatch(landingStyles, /linear-gradient\(180deg,\s*rgba\(243, 245, 236/)
assert.match(landingStyles, /background-size:\s*cover/)
assert.match(landingStyles, /background-position:\s*center top/)
assert.match(landingStyles, /welcome-background-reveal/)
assert.match(landingStyles, /welcome-content-rise/)
assert.match(landingStyles, /@media \(prefers-reduced-motion: reduce\)/)
assert.match(landingStyles, /#landing-app > \.app-shell\s*\{[^}]*max-width:\s*var\(--tb-shell-width,\s*430px\)/s)
assert.match(landingStyles, /#landing-app\.phone-frame\[hidden\]\s*\{\s*display:\s*none;/)
assert.match(landingStyles, /\.journey-screen\s*\{[^}]*height:\s*100%/s)
assert.match(landingStyles, /@media \(min-width: 768px\)[\s\S]*?#landing-app > \.app-shell[\s\S]*?border-radius:\s*24px/)
assert.match(landingPage, /data-action="start"/)
assert.match(landingPage, /<a href="#signin">Sign in here →<\/a>/)
assert.match(landingPage, /data-screen="locations"[^>]*aria-hidden="true"/)
assert.match(landingPage, /data-screen="interest"[^>]*aria-hidden="true"/)
assert.match(landingPage, /data-screen="experience"[^>]*aria-hidden="true"/)
for (const option of [
  'Potted plants indoor',
  'Potted plants outdoor',
  'Garden, plants in ground',
  'How interested are you in plant care?',
  'How good are you at taking care of plants?',
  'Hopeless',
  'Beginner',
  'Experienced',
  'Skilled',
  'Master',
]) {
  assert.ok(landingPage.includes(option), `The onboarding flow should include "${option}".`)
}
assert.match(landingPage, /data-choice-group="locations"/)
assert.match(landingPage, /data-choice-group="interest"/)
assert.match(landingPage, /data-choice-group="experience"/)
assert.match(landingPage, /data-choice-value="low"[\s\S]*?<img src="low%20medium%20high%20plants%20image\/low\.webp"/)
assert.match(landingPage, /data-choice-value="medium"[\s\S]*?<img src="low%20medium%20high%20plants%20image\/medium\.jpg"/)
assert.match(landingPage, /data-choice-value="high"[\s\S]*?<img src="low%20medium%20high%20plants%20image\/high\.webp"/)
assert.match(landingPage, /data-choice-value="hopeless"[^>]*>[\s\S]*?<img src="how%20good%20are%20you\/hopeless\.webp"/)
assert.match(landingPage, /data-choice-value="beginner"[^>]*>[\s\S]*?<img src="how%20good%20are%20you\/low\.jpg"/)
assert.match(landingPage, /data-choice-value="experienced"[^>]*>[\s\S]*?<img src="how%20good%20are%20you\/experienced\.jpg"/)
assert.match(landingPage, /data-choice-value="skilled"[^>]*>[\s\S]*?<img src="how%20good%20are%20you\/skilled\.avif"/)
assert.match(landingPage, /data-choice-value="master"[^>]*>[\s\S]*?<img src="how%20good%20are%20you\/master\.jpg"/)
assert.match(landingStyles, /\.choice-photo\s*\{[^}]*object-fit:\s*cover/s)
assert.match(onboardingScript, /locations: new Set\(\)/)
assert.match(onboardingScript, /aria-pressed/)
assert.match(onboardingScript, /case 'start':\s*case 'next':\s*advance\(\)/)
assert.match(onboardingScript, /window\.location\.hash = '#signin'/)
assert.match(onboardingScript, /function clearIntroEntrance\(\)/)
assert.match(onboardingScript, /window\.addEventListener\('hashchange', \(\) => \{[\s\S]*?resetSignInTransition\(\)/)
assert.match(onboardingScript, /case 'skip':\s*navigateToSignIn\(\)/)
assert.match(onboardingScript, /if \(signInNavigationLocked\) return/)
assert.match(onboardingScript, /active\.classList\.add\('is-routing-out'\)/)
assert.match(onboardingScript, /window\.setTimeout\(navigate, 260\)/)
assert.match(onboardingScript, /if \(reducedMotionPreference\.matches\) \{\s*navigate\(\)/)
assert.match(onboardingScript, /event\.animationName === 'auth-login-reveal'/)
assert.match(onboardingScript, /landingApp\.querySelector\('\.journey-screen\.active'\)\?\.dataset\.screen/)
assert.match(landingStyles, /\.journey-screen\s*\{[^}]*transition:/s)
assert.match(landingStyles, /\.journey-screen\.is-routing-out\s*\{[^}]*onboarding-route-exit 260ms/s)
assert.match(landingStyles, /@keyframes onboarding-route-exit/)
assert.match(landingStyles, /\.auth-app\.onboarding-login-enter\s*\{[^}]*auth-login-reveal 300ms/s)
assert.match(landingStyles, /@keyframes auth-login-reveal/)
assert.match(profilePage, /<body lang="en" data-i18n-ignore>/)
assert.match(authScript, /setAuthLanguage\(state\.route !== 'reset'\)/)
for (const [triggerId, panelId] of [
  ['personal-information-trigger', 'personal-information-panel'],
  ['notifications-accordion-trigger', 'notifications-accordion-panel'],
  ['language-accordion-trigger', 'language-accordion-panel'],
]) {
  assert.match(dashboardPage, new RegExp(`id="${triggerId}" aria-expanded="false" aria-controls="${panelId}"`))
  assert.match(dashboardPage, new RegExp(`id="${panelId}"[^>]*aria-hidden="true" inert`))
}
assert.match(dashboardPage, /id="edit-profile-basic-heading"/)
assert.match(dashboardPage, /id="edit-profile-farming-heading"/)
assert.match(dashboardPage, /id="profile-edit-button"/)
assert.doesNotMatch(dashboardPage, /profile-information-section|PROFILE INFORMATION/)
for (const fieldId of [
  'profile-info-email',
  'profile-info-phone',
  'profile-info-picture',
  'edit-profile-name',
  'edit-profile-barangay',
  'edit-profile-age',
  'edit-profile-gender',
  'profile-language-select',
  'daily-weather-notifications',
  'daily-weather-sms',
]) {
  assert.equal(dashboardPage.split(`id="${fieldId}"`).length - 1, 1, `Profile field "${fieldId}" must appear once.`)
}
assert.match(phoneApi, /if \(\$account === null\)/)
assert.match(phoneApi, /UPDATE users SET mobile_number = :mobile_number WHERE id = :id/)

console.log(`Checked ${entries.length} unique English-to-Filipino translation entries and profile settings accordions.`)
