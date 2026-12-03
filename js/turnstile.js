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
    script.onload = () => {
      if (!window.turnstile?.render) return fail()
      clearTimeout(timer)
      resolve(window.turnstile)
    }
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

export function mountInlineTurnstile(form) {
  if (!siteKey) return null

  const slot = document.createElement('div')
  slot.style.cssText = 'display:flex;justify-content:center;margin:16px 0'
  const forgot = form.querySelector('a[href="#reset"]')
  const anchor = forgot?.parentElement ?? form.querySelector('button[type="submit"]')
  anchor.before(slot)

  let client
  let widgetId
  let token
  let disposed = false
  const clear = () => { token = undefined }

  loadTurnstile().then((turnstile) => {
    if (disposed || !slot.isConnected) return
    client = turnstile
    widgetId = client.render(slot, {
      sitekey: siteKey,
      action: form.dataset.authForm,
      theme: 'dark',
      size: 'flexible',
      appearance: 'always',
      'response-field': false,
      'refresh-expired': 'auto',
      callback: (value) => { token = value },
      'expired-callback': clear,
      'timeout-callback': clear,
      'error-callback': clear,
    })
  }).catch(() => {
    if (!disposed) slot.textContent = 'Could not load the security check. Reload the page to retry.'
  })

  return {
    takeToken() {
      if (!token) throw new Error('Complete the Cloudflare security check and try again.')
      const value = token
      clear()
      return value
    },
    reset() {
      clear()
      if (!disposed && widgetId !== undefined) client.reset(widgetId)
    },
    dispose() {
      disposed = true
      clear()
      if (widgetId !== undefined) client.remove(widgetId)
    },
  }
}
