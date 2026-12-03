const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim()
let scriptPromise
let challengeQueue = Promise.resolve()

function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  scriptPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    const fail = () => {
      clearTimeout(timer)
      script.remove()
      scriptPromise = undefined
      reject(new Error('Could not load the security check. Try again.'))
    }
    const timer = setTimeout(fail, 10000)
    script.onerror = fail
    script.onload = () => window.turnstile?.ready(() => {
      clearTimeout(timer)
      resolve(window.turnstile)
    })
    document.head.append(script)
  })
  return scriptPromise
}

async function solveChallenge(action) {
  const turnstile = await loadTurnstile()
  const dialog = document.createElement('dialog')
  const label = document.createElement('p')
  label.textContent = 'Complete the security check to continue.'
  const widget = document.createElement('div')
  dialog.append(label, widget)
  document.body.append(dialog)
  let id
  let timer
  try {
    dialog.showModal()
    return await new Promise((resolve, reject) => {
      const fail = () => reject(new Error('Security check incomplete. Please try again.'))
      timer = setTimeout(fail, 120000)
      dialog.addEventListener('cancel', fail, { once: true })
      id = turnstile.render(widget, {
        sitekey: siteKey,
        action,
        callback: resolve,
        'error-callback': fail,
        'expired-callback': fail,
        'timeout-callback': fail,
        'response-field': false,
      })
    })
  } finally {
    clearTimeout(timer)
    if (id !== undefined) turnstile.remove(id)
    dialog.remove()
  }
}

export async function protectedFetch(url, options, action) {
  if (!siteKey) return fetch(url, options)
  if (new URL(url, location.href).origin !== location.origin) {
    throw new Error('The security check requires a same-origin API.')
  }
  const tokenPromise = challengeQueue.then(() => solveChallenge(action))
  challengeQueue = tokenPromise.catch(() => {})
  const headers = new Headers(options.headers)
  headers.set('X-Turnstile-Token', await tokenPromise)
  return fetch(url, { ...options, headers })
}
