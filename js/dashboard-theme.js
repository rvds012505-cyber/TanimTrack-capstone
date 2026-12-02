const STORAGE_KEY = 'tanimtrack-dashboard-theme'
const TOGGLE_SELECTOR = '[data-dashboard-theme-toggle]'
const DESKTOP_MODE_STORAGE_KEY = 'tanimtrack-dashboard-desktop-mode'
const DESKTOP_MODE_TOGGLE_SELECTOR = '[data-dashboard-desktop-mode-toggle]'

function applyDashboardTheme(theme) {
  const isDark = theme === 'dark'
  document.documentElement.dataset.dashboardTheme = isDark ? 'dark' : 'light'
  document.documentElement.style.colorScheme = isDark ? 'dark' : 'light'

  document.querySelectorAll(TOGGLE_SELECTOR).forEach((toggle) => {
    toggle.checked = isDark
    toggle.setAttribute('aria-checked', String(isDark))
  })
}

function storedTheme() {
  return localStorage.getItem(STORAGE_KEY) === 'dark' ? 'dark' : 'light'
}

function applyDashboardDesktopMode(enabled) {
  const isEnabled = enabled === true
  document.documentElement.dataset.dashboardDesktopMode = isEnabled ? 'on' : 'off'
  document.documentElement.dataset.dashboardLayout = isEnabled ? 'desktop' : 'compact'

  document.querySelectorAll(DESKTOP_MODE_TOGGLE_SELECTOR).forEach((toggle) => {
    toggle.checked = isEnabled
    toggle.setAttribute('aria-checked', String(isEnabled))
  })

  const status = document.querySelector('[data-desktop-mode-status]')
  if (status) status.textContent = `Desktop Mode ${isEnabled ? 'ON' : 'OFF'}`
}

function storedDesktopMode() {
  return localStorage.getItem(DESKTOP_MODE_STORAGE_KEY) === 'on'
}

applyDashboardTheme(storedTheme())
applyDashboardDesktopMode(storedDesktopMode())

document.addEventListener('DOMContentLoaded', () => {
  applyDashboardTheme(storedTheme())
  applyDashboardDesktopMode(storedDesktopMode())
})

window.addEventListener('resize', () => applyDashboardDesktopMode(storedDesktopMode()))

document.addEventListener('change', (event) => {
  if (!(event.target instanceof HTMLInputElement) || !event.target.matches(TOGGLE_SELECTOR)) return

  const theme = event.target.checked ? 'dark' : 'light'
  localStorage.setItem(STORAGE_KEY, theme)
  applyDashboardTheme(theme)
})

document.addEventListener('change', (event) => {
  if (!(event.target instanceof HTMLInputElement) || !event.target.matches(DESKTOP_MODE_TOGGLE_SELECTOR)) return

  const enabled = event.target.checked
  localStorage.setItem(DESKTOP_MODE_STORAGE_KEY, enabled ? 'on' : 'off')
  applyDashboardDesktopMode(enabled)
})

window.addEventListener('storage', (event) => {
  if (event.key === STORAGE_KEY) applyDashboardTheme(event.newValue === 'dark' ? 'dark' : 'light')
  if (event.key === DESKTOP_MODE_STORAGE_KEY) applyDashboardDesktopMode(event.newValue === 'on')
})
