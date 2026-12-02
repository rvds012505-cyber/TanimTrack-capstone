const landingApp = document.getElementById('landing-app')
const authApp = document.getElementById('auth-app')
const screenOrder = ['intro', 'locations', 'interest', 'experience']
const screens = new Map(
  Array.from(landingApp.querySelectorAll('.journey-screen'), (screen) => [screen.dataset.screen, screen]),
)
const answers = {
  locations: new Set(),
  interest: null,
  experience: null,
}

if (screenOrder.some((screenName) => !screens.has(screenName))) {
  throw new Error('The TanimTrack introduction and onboarding screens are incomplete.')
}
if (!authApp) {
  throw new Error('The existing TanimTrack sign-in page is unavailable.')
}

let activeScreen = 'intro'
let navigationLocked = false
let signInNavigationLocked = false
let signInNavigationTimer = null
const introScreen = screens.get('intro')
const reducedMotionPreference = window.matchMedia('(prefers-reduced-motion: reduce)')

function clearIntroEntrance() {
  introScreen.classList.remove('intro-entrance')
}

introScreen.querySelector('.welcome-signin').addEventListener('animationend', clearIntroEntrance, { once: true })

function resetSignInTransition() {
  if (signInNavigationTimer !== null) {
    window.clearTimeout(signInNavigationTimer)
    signInNavigationTimer = null
  }

  signInNavigationLocked = false
  const active = landingApp.querySelector('.journey-screen.active')
  screens.forEach((screen) => {
    screen.classList.remove('is-routing-out')
    screen.setAttribute('aria-hidden', String(screen !== active))
  })
  authApp.classList.remove('onboarding-login-enter')
}

authApp.addEventListener('animationend', (event) => {
  if (event.target === authApp && event.animationName === 'auth-login-reveal') {
    authApp.classList.remove('onboarding-login-enter')
  }
})

window.addEventListener('hashchange', () => {
  clearIntroEntrance()
  if (window.location.hash !== '#signin') resetSignInTransition()
})
reducedMotionPreference.addEventListener('change', (event) => {
  if (!event.matches) return

  clearIntroEntrance()
  if (signInNavigationTimer !== null) {
    window.clearTimeout(signInNavigationTimer)
    signInNavigationTimer = null
    window.location.hash = '#signin'
  }
  authApp.classList.remove('onboarding-login-enter')
})

if (reducedMotionPreference.matches || window.location.hash) {
  clearIntroEntrance()
}

function showScreen(screenName) {
  const nextScreen = screens.get(screenName)
  if (!nextScreen || navigationLocked || activeScreen === screenName) return

  if (activeScreen === 'intro') clearIntroEntrance()

  navigationLocked = true
  const currentScreen = screens.get(activeScreen)
  const focusedElement = document.activeElement
  if (focusedElement instanceof HTMLElement && currentScreen?.contains(focusedElement)) {
    focusedElement.blur()
  }
  const focusTarget = nextScreen.querySelector('h1')
  nextScreen.classList.add('active')
  nextScreen.setAttribute('aria-hidden', 'false')
  if (focusTarget) focusTarget.tabIndex = -1
  screens.forEach((screen, name) => {
    if (name === screenName) return
    screen.classList.remove('active')
    screen.setAttribute('aria-hidden', 'true')
  })
  activeScreen = screenName
  if (focusTarget) {
    window.setTimeout(() => {
      if (nextScreen.classList.contains('active')) focusTarget.focus({ preventScroll: true })
    }, reducedMotionPreference.matches ? 0 : 360)
  }

  window.setTimeout(() => {
    navigationLocked = false
  }, 300)
}

function advance() {
  const currentScreen = landingApp.querySelector('.journey-screen.active')?.dataset.screen
  const currentIndex = screenOrder.indexOf(currentScreen)
  if (currentIndex < 0) {
    throw new Error('The active TanimTrack onboarding screen is not recognized.')
  }

  activeScreen = currentScreen
  const nextScreen = screenOrder[currentIndex + 1]
  if (!nextScreen) {
    navigateToSignIn()
    return
  }

  showScreen(nextScreen)
}

function navigateToSignIn() {
  if (signInNavigationLocked) return

  const active = landingApp.querySelector('.journey-screen.active')
  if (!active) {
    throw new Error('Cannot leave onboarding because there is no active screen.')
  }

  signInNavigationLocked = true
  clearIntroEntrance()
  const focusedElement = document.activeElement
  if (focusedElement instanceof HTMLElement && active.contains(focusedElement)) {
    focusedElement.blur()
  }
  active.classList.add('is-routing-out')
  active.setAttribute('aria-hidden', 'true')

  authApp.classList.remove('onboarding-login-enter')
  if (!reducedMotionPreference.matches) {
    void authApp.offsetWidth
    authApp.classList.add('onboarding-login-enter')
  }

  const navigate = () => {
    signInNavigationTimer = null
    window.location.hash = '#signin'
  }
  if (reducedMotionPreference.matches) {
    navigate()
    return
  }

  signInNavigationTimer = window.setTimeout(navigate, 260)
}

function goBack() {
  const previousIndex = screenOrder.indexOf(activeScreen) - 1
  if (previousIndex >= 0) showScreen(screenOrder[previousIndex])
}

function selectChoice(button) {
  const { choiceGroup, choiceValue } = button.dataset
  if (!choiceGroup || !choiceValue) return

  if (choiceGroup === 'locations') {
    const selected = answers.locations.has(choiceValue)
    if (selected) answers.locations.delete(choiceValue)
    else answers.locations.add(choiceValue)

    button.classList.toggle('is-selected', !selected)
    button.setAttribute('aria-pressed', String(!selected))
    return
  }

  const screen = button.closest('[data-screen]')
  screen.querySelectorAll(`[data-choice-group="${choiceGroup}"]`).forEach((choice) => {
    const isSelected = choice === button
    choice.classList.toggle('is-selected', isSelected)
    choice.setAttribute('aria-pressed', String(isSelected))
  })
  answers[choiceGroup] = choiceValue
}

landingApp.addEventListener('click', (event) => {
  if (signInNavigationLocked) return

  const button = event.target.closest('button')
  if (!button || !landingApp.contains(button)) return

  switch (button.dataset.action) {
    case 'start':
    case 'next':
      advance()
      break
    case 'skip':
      navigateToSignIn()
      break
    case 'back':
      goBack()
      break
    default:
      selectChoice(button)
  }
})
