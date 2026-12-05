(() => {
  'use strict'

  const pageTitle = document.querySelector('#page-title')
  const pageSubtitle = document.querySelector('#page-subtitle')
  const pageCard = document.querySelector('#page-card')
  const landingApp = document.querySelector('#landing-app')
  const authApp = document.querySelector('#auth-app')
  const projectBaseUrl = new URL('/', window.location.origin)
  const apiBaseUrl = new URL('api/', projectBaseUrl)
  const dashboardHomePath = 'TanimTrack Dashboard/index (1).html'
  const currentPolicyVersions = { privacy_policy: 'v2', terms: 'v2' }
  const turnstileSiteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY || ''
  const state = { route: window.location.hash.slice(1) }
  let pendingRegistration = null
  let resendCooldownTimer = null
  let resetAuthorizationToken = null
  let turnstileScriptPromise = null
  let signinTurnstileWidgetId = null
  let signinTurnstileToken = ''

  try {
    localStorage.removeItem('tanodbukid_users')
  } catch (error) {
    console.warn('Unable to remove old browser-stored account data:', error)
  }

  const pages = {
    signin: ['WELCOME', 'Sign in to your TanimTrack account'],
    register: ['CREATE YOUR ACCOUNT', 'Join TanimTrack for free'],
    verify: ['VERIFY YOUR NUMBER', ''],
    reset: ['RESET PASSWORD', 'Verify a mobile reset code and choose a new password']
  }
  const passwordRules = [
    ['length', 'At least 8 characters'],
    ['uppercase', 'One uppercase letter (A–Z)'],
    ['lowercase', 'One lowercase letter (a–z)'],
    ['number', 'One number (0–9)'],
    ['special', 'One special character (!@#$%)'],
    ['spaces', 'No spaces'],
    ['maxLength', 'No more than 72 bytes']
  ]

  function field(label, id, placeholder, type = 'text', autocomplete = 'off') {
    return `<div class="field"><label for="${id}" class="label">${label}</label><input id="${id}" name="${id}" class="input" type="${type}" placeholder="${placeholder || ''}" autocomplete="${autocomplete}" required></div>`
  }

  function passwordField(id, autocomplete, label = 'Password') {
    return `<div class="field"><label for="${id}" class="label">${label}</label><div class="password-row"><input id="${id}" name="${id}" class="input" type="password" autocomplete="${autocomplete}" required><button type="button" class="password-toggle" data-toggle-password="${id}">Show</button></div></div>`
  }

  function authLayout(content) {
    stopResendCooldown()
    clearSigninTurnstile()
    landingApp.hidden = true
    authApp.hidden = false
    setAuthLanguage(state.route !== 'reset')
    pageCard.innerHTML = `<p id="auth-feedback" class="auth-feedback" role="alert" hidden></p>${content}`
    bindEvents()
    if (state.route === 'reset') window.TanimTrackI18n?.translate(authApp)
    window.scrollTo(0, 0)
  }

  function setAuthLanguage(englishOnly) {
    if (englishOnly) {
      authApp.lang = 'en'
      authApp.setAttribute('data-i18n-ignore', '')
    } else {
      authApp.removeAttribute('lang')
      authApp.removeAttribute('data-i18n-ignore')
    }
  }

  function renderSignin() {
    pageTitle.textContent = pages.signin[0]
    pageSubtitle.textContent = pages.signin[1]
    authLayout(`<form data-auth-form="login">${field('Email or Mobile Number', 'signin-identifier', 'Email or mobile number', 'text', 'username')}${passwordField('signin-password', 'current-password')}<div id="signin-turnstile" style="display:flex;justify-content:center;max-width:100%;margin:0 0 12px;overflow:hidden"></div><div style="text-align:right;margin-bottom:12px"><a href="#reset" class="link">Forgot password?</a></div><button class="primary-btn" type="submit">SIGN IN</button></form><div class="footer">Don't have an account? <a href="#register" class="link">Register</a></div>`)
    mountSigninTurnstile()
    pageCard.querySelector('#signin-identifier')?.focus()
  }

  function clearSigninTurnstile() {
    if (signinTurnstileWidgetId !== null && window.turnstile) {
      window.turnstile.remove(signinTurnstileWidgetId)
    }
    signinTurnstileWidgetId = null
    signinTurnstileToken = ''
  }

  function loadTurnstileApi() {
    if (window.turnstile) return Promise.resolve(window.turnstile)
    if (turnstileScriptPromise) return turnstileScriptPromise

    turnstileScriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
      script.async = true
      script.defer = true
      script.onload = () => {
        if (window.turnstile) {
          resolve(window.turnstile)
        } else {
          turnstileScriptPromise = null
          script.remove()
          reject(new Error('Cloudflare Turnstile did not initialize.'))
        }
      }
      script.onerror = () => {
        turnstileScriptPromise = null
        script.remove()
        reject(new Error('Cloudflare Turnstile could not be loaded.'))
      }
      document.head.appendChild(script)
    })
    return turnstileScriptPromise
  }

  async function mountSigninTurnstile() {
    const container = pageCard.querySelector('#signin-turnstile')
    if (!container) return
    if (!turnstileSiteKey) {
      showFeedback('Human verification is unavailable. Please contact support.')
      return
    }

    try {
      const turnstile = await loadTurnstileApi()
      if (!container.isConnected || state.route !== 'signin') return
      signinTurnstileWidgetId = turnstile.render(container, {
        sitekey: turnstileSiteKey,
        size: 'flexible',
        appearance: 'always',
        callback: token => {
          signinTurnstileToken = token
        },
        'expired-callback': () => {
          signinTurnstileToken = ''
          if (container.isConnected) showFeedback('Human verification expired. Please verify again.')
        },
        'error-callback': () => {
          signinTurnstileToken = ''
          if (container.isConnected) showFeedback('Human verification failed. Please try again.')
        }
      })
    } catch {
      if (container.isConnected) showFeedback('Human verification could not be loaded. Please try again.')
    }
  }

  function renderRegister() {
    pageTitle.textContent = pages.register[0]
    pageSubtitle.textContent = pages.register[1]
    const checklist = passwordRules.map(([rule, label]) => `<li data-password-rule="${rule}" style="color:#777;font-size:12px;line-height:1.5"><span aria-hidden="true">×</span> ${label}</li>`).join('')
    authLayout(`<form data-auth-form="register"><div style="display:flex;gap:10px"><div style="flex:1">${field('First Name', 'reg-first', 'First name', 'text', 'given-name')}</div><div style="flex:1">${field('Last Name', 'reg-last', 'Last name', 'text', 'family-name')}</div></div>${field('Mobile Number', 'reg-mobile', '09XX XXX XXXX', 'tel', 'tel')}${field('Email address', 'reg-email', 'youremail@gmail.com', 'email', 'email')}${passwordField('reg-password', 'new-password')}<div aria-live="polite" style="margin:-8px 0 12px"><strong style="font-size:12px">Password requirements</strong><ul id="password-checklist" style="display:grid;grid-template-columns:1fr 1fr;gap:1px 10px;margin:4px 0 6px;padding:0;list-style:none">${checklist}</ul><p id="password-strength" style="margin:0;font-size:12px">Strength: Weak</p><p id="password-match" role="status" style="margin:3px 0 0;font-size:12px"></p><p id="register-status" style="margin:3px 0 0;font-size:12px">Complete all required fields and password requirements.</p></div>${passwordField('reg-confirm-password', 'new-password', 'Confirm Password')}<label for="registration-weather-sms" style="display:flex;align-items:flex-start;gap:9px;margin:12px 0;font-size:13px;line-height:1.5"><input id="registration-weather-sms" type="checkbox" checked style="width:18px;min-width:18px;height:18px;accent-color:#276348"><span>Send me one daily weather SMS to my verified number, around 8:00 AM Philippine time. Optional: uncheck to opt out or turn it off later in Notifications.</span></label><label for="policy-consent" style="display:flex;align-items:flex-start;gap:9px;margin:12px 0;font-size:13px;line-height:1.5;color:#536258"><input id="policy-consent" type="checkbox" required style="width:18px;min-width:18px;height:18px;margin:1px 0 0;accent-color:#276348"><span>I have read and agree to the <a href="privacy-policy.html" target="_blank" rel="noopener">Privacy Policy</a> and <a href="terms-and-conditions.html" target="_blank" rel="noopener">Terms and Conditions</a>.</span></label><button class="primary-btn" type="submit" disabled>CREATE ACCOUNT</button></form><div class="footer">Already Registered? <a href="#signin" class="link">Sign In</a></div>`)
  }

  function renderRegistrationVerify(mobileNumber, expiresInSeconds = 300, resendAfterSeconds = 60, requestMessage = '') {
    pageTitle.textContent = pages.verify[0]
    pageSubtitle.textContent = 'Enter the one-time code sent to your phone'
    const expiresInMinutes = Math.ceil(Number(expiresInSeconds) / 60)
    authLayout(`<form id="registration-otp-form" data-mobile-number="${mobileNumber}"><div style="text-align:center;font-size:14px;color:#333;margin-bottom:16px">An SMS request was accepted for ${mobileNumber}. Delivery is not guaranteed.</div><div class="field"><label class="label" for="registration-otp">Verification code</label><input id="registration-otp" class="input" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></div><button class="primary-btn" type="submit">VERIFY PHONE</button></form><button type="button" class="link" id="resend-registration-otp" data-default-label="Resend code">Resend code</button><button type="button" class="link" id="change-registration-details">Change registration details</button><div class="info-box">The code expires in ${expiresInMinutes} minutes. Only the latest code can be used.</div>`)
    startResendCountdown(pageCard.querySelector('#resend-registration-otp'), resendAfterSeconds)
    showFeedback(requestMessage || 'Enter the code from the SMS to finish creating your account.', false)
    pageCard.querySelector('#registration-otp').focus()
  }

  function renderReset() {
    pageTitle.textContent = pages.reset[0]
    pageSubtitle.textContent = pages.reset[1]
    resetAuthorizationToken = null
    authLayout(`<form id="password-reset-request">${field('Mobile Number', 'reset-mobile', '09XX XXX XXXX', 'tel', 'tel')}<button class="primary-btn" type="submit">SEND RESET CODE</button></form><form id="password-reset-confirm" hidden><div class="field"><label class="label" for="reset-otp">6-digit reset code</label><input id="reset-otp" class="input" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></div><button class="primary-btn" type="submit">VERIFY CODE</button></form><form id="password-reset-new-password" hidden>${passwordField('reset-password', 'new-password', 'New Password')}${passwordField('reset-confirm-password', 'new-password', 'Confirm New Password')}<button class="primary-btn" type="submit">RESET PASSWORD</button></form><button type="button" class="link" id="resend-reset-otp" data-default-label="Resend reset code" hidden>Resend reset code</button><button type="button" class="link" id="change-reset-number" hidden>Change mobile number</button><div class="info-box">Reset codes expire after 5 minutes. Only the latest code can be used. For privacy, TanimTrack will not confirm whether a number is registered.</div><div class="footer">Remember password? <a href="#signin" class="link">Sign In</a></div>`)
  }

  function stopResendCooldown() {
    if (resendCooldownTimer !== null) {
      window.clearInterval(resendCooldownTimer)
      resendCooldownTimer = null
    }
  }

  function startResendCountdown(button, cooldownSeconds) {
    stopResendCooldown()
    if (!button) return

    const defaultLabel = button.dataset.defaultLabel || button.textContent
    let remainingSeconds = Math.max(0, Math.ceil(Number(cooldownSeconds) || 0))
    if (remainingSeconds === 0) {
      button.disabled = false
      button.textContent = defaultLabel
      return
    }

    button.disabled = true
    button.textContent = `RESEND IN ${remainingSeconds}s`
    resendCooldownTimer = window.setInterval(() => {
      remainingSeconds -= 1
      if (remainingSeconds <= 0) {
        stopResendCooldown()
        button.disabled = false
        button.textContent = defaultLabel
      } else {
        button.textContent = `RESEND IN ${remainingSeconds}s`
      }
    }, 1000)
  }

  function showFeedback(message, isError = true) {
    const feedback = pageCard.querySelector('#auth-feedback')
    feedback.hidden = !message
    feedback.dataset.kind = isError ? 'error' : 'success'
    feedback.textContent = message
  }

  function passwordState(password) {
    const categories = [
      /[A-Z]/.test(password),
      /[a-z]/.test(password),
      /[0-9]/.test(password),
      /[^\p{L}\p{N}\s]/u.test(password),
    ]
    const rules = {
      length: password.length >= 8,
      uppercase: categories[0],
      lowercase: categories[1],
      number: categories[2],
      special: categories[3],
      spaces: !/\s/.test(password),
      maxLength: new TextEncoder().encode(password).length <= 72,
    }
    const valid = Object.values(rules).every(Boolean)
    const variety = categories.filter(Boolean).length
    const strength = valid
      ? password.length >= 14 ? 'Very strong' : password.length >= 10 ? 'Strong' : 'Fair'
      : password.length >= 8 && variety >= 2 ? 'Fair' : 'Weak'
    return { rules, valid, strength }
  }

  function updateRegistrationState(form) {
    if (!form || form.dataset.authForm !== 'register') return
    const password = form.querySelector('#reg-password').value
    const confirmation = form.querySelector('#reg-confirm-password').value
    const { rules, valid, strength } = passwordState(password)
    const checklist = form.querySelector('#password-checklist')
    passwordRules.forEach(([rule]) => {
      const item = checklist.querySelector(`[data-password-rule="${rule}"]`)
      const passed = rules[rule]
      item.style.color = passed ? '#20563c' : '#777'
      item.querySelector('span').textContent = passed ? '✓' : '×'
    })

    const strengthElement = form.querySelector('#password-strength')
    strengthElement.textContent = `Strength: ${strength}`
    strengthElement.style.color = strength === 'Very strong' || strength === 'Strong'
      ? '#20563c'
      : strength === 'Fair' ? '#8a6d1d' : '#8a2020'

    const matchElement = form.querySelector('#password-match')
    const passwordsMatch = confirmation.length > 0 && password === confirmation
    matchElement.textContent = confirmation.length === 0
      ? 'Confirm your password.'
      : passwordsMatch ? 'Passwords match.' : 'Passwords do not match.'
    matchElement.style.color = passwordsMatch ? '#20563c' : confirmation.length === 0 ? '#777' : '#8a2020'

    const fieldsValid = form.checkValidity()
    const button = form.querySelector('button[type="submit"]')
    button.disabled = !(valid && passwordsMatch && fieldsValid)
    const status = form.querySelector('#register-status')
    if (!valid) {
      status.textContent = 'Meet all password requirements above to continue.'
    } else if (!passwordsMatch) {
      status.textContent = 'Enter the same password in both fields.'
    } else if (!fieldsValid) {
      status.textContent = 'Complete the required registration fields to continue.'
    } else {
      status.textContent = 'All requirements met.'
    }
  }

  async function requestAuth(endpoint, body) {
    let response
    try {
      response = await fetch(new URL(endpoint, apiBaseUrl), {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body)
      })
    } catch {
      throw new Error('Unable to contact the authentication server. Check that the PHP server is running.')
    }

    let result
    try {
      result = await response.json()
    } catch {
      throw new Error('The authentication server returned an invalid response.')
    }

    if (!response.ok || !result.success) {
      const validationMessages = result.errors ? Object.values(result.errors).join(' ') : ''
      const error = new Error(validationMessages || result.message || 'Authentication failed.')
      error.resendAfterSeconds = result.resend_after_seconds
      error.profileSetupRequired = result.profile_setup_required === true
      throw error
    }
    return result
  }

  async function submitAuthForm(event) {
    event.preventDefault()
    const form = event.currentTarget
    const button = form.querySelector('button[type="submit"]')
    if (button.disabled || !form.checkValidity()) {
      updateRegistrationState(form)
      return
    }
    if (form.dataset.authForm === 'login' && !signinTurnstileToken) {
      showFeedback('Complete human verification before signing in.')
      return
    }
    const originalText = button.textContent
    const values = Object.fromEntries(new FormData(form))
    button.disabled = true
    button.textContent = 'PLEASE WAIT'
    showFeedback('')

    try {
      if (form.dataset.authForm === 'register') {
        const registration = {
          first_name: values['reg-first'],
          last_name: values['reg-last'],
          mobile_number: values['reg-mobile'],
          email: values['reg-email'],
          password: values['reg-password'],
          daily_weather_sms: form.querySelector('#registration-weather-sms').checked,
          accepted_privacy_policy: form.querySelector('#policy-consent').checked,
          accepted_terms: form.querySelector('#policy-consent').checked,
          privacy_policy_version: currentPolicyVersions.privacy_policy,
          terms_version: currentPolicyVersions.terms
        }
        const result = await requestAuth('register.php', registration)
        pendingRegistration = registration
        renderRegistrationVerify(result.mobile_number, result.expires_in_seconds, result.resend_after_seconds, result.message)
        return
      }

      await requestAuth('login.php', {
        identifier: values['signin-identifier'],
        password: values['signin-password'],
        turnstile_token: signinTurnstileToken
      })
      window.location.assign(new URL(dashboardHomePath, projectBaseUrl))
    } catch (error) {
      if (error.profileSetupRequired) {
        window.location.assign(new URL('profile-setup.html', projectBaseUrl))
        return
      }
      if (form.dataset.authForm === 'login') {
        clearSigninTurnstile()
        mountSigninTurnstile()
      }
      showFeedback(error.message)
      button.disabled = false
      button.textContent = originalText
      updateRegistrationState(form)
    }
  }

  async function verifyRegistrationCode(event) {
    event.preventDefault()
    const form = event.currentTarget
    if (!form.checkValidity()) {
      form.reportValidity()
      return
    }

    const button = form.querySelector('button[type="submit"]')
    const originalText = button.textContent
    button.disabled = true
    button.textContent = 'PLEASE WAIT'
    showFeedback('')
    try {
      await requestAuth('verify-registration.php', {
        mobile_number: form.dataset.mobileNumber,
        otp: form.querySelector('#registration-otp').value
      })
      pendingRegistration = null
      window.location.assign(new URL('profile-setup.html', projectBaseUrl))
    } catch (error) {
      showFeedback(error.message)
      button.disabled = false
      button.textContent = originalText
    }
  }

  async function resendRegistrationCode(button) {
    if (!pendingRegistration) {
      showFeedback('Return to registration and submit your details to request another code.')
      return
    }

    button.disabled = true
    button.textContent = 'PLEASE WAIT'
    showFeedback('')
    let cooldownSeconds = 60
    try {
      const result = await requestAuth('register.php', pendingRegistration)
      pageCard.querySelector('#registration-otp').value = ''
      showFeedback(result.message, false)
      cooldownSeconds = result.resend_after_seconds || cooldownSeconds
    } catch (error) {
      showFeedback(error.message)
      cooldownSeconds = error.resendAfterSeconds || cooldownSeconds
    } finally {
      startResendCountdown(button, cooldownSeconds)
    }
  }

  async function requestPasswordReset(event) {
    event.preventDefault()
    const form = event.currentTarget
    if (!form.checkValidity()) {
      form.reportValidity()
      return
    }
    const button = form.querySelector('button[type="submit"]')
    const originalText = button.textContent
    button.disabled = true
    button.textContent = 'PLEASE WAIT'
    showFeedback('')

    try {
      const mobileNumber = form.querySelector('#reset-mobile').value
      const result = await requestAuth('password-reset.php', {
        action: 'send',
        mobile_number: mobileNumber
      })
      const confirmForm = pageCard.querySelector('#password-reset-confirm')
      confirmForm.dataset.mobileNumber = mobileNumber
      confirmForm.hidden = false
      pageCard.querySelector('#password-reset-new-password').dataset.mobileNumber = mobileNumber
      form.hidden = true
      const resendButton = pageCard.querySelector('#resend-reset-otp')
      resendButton.hidden = false
      pageCard.querySelector('#change-reset-number').hidden = false
      const expiryMinutes = Math.ceil(Number(result.expires_in_seconds || 300) / 60)
      pageCard.querySelector('.info-box').textContent = `If the number is registered, a reset code was requested. SMS delivery is not guaranteed. The code expires in ${expiryMinutes} minutes; only the latest code works. If no code arrives, use Resend after the countdown.`
      showFeedback(result.message, false)
      startResendCountdown(resendButton, result.resend_after_seconds || 60)
      confirmForm.querySelector('#reset-otp').focus()
    } catch (error) {
      showFeedback(error.message)
    } finally {
      button.disabled = false
      button.textContent = originalText
    }
  }

  async function resendPasswordResetCode(button) {
    const confirmForm = pageCard.querySelector('#password-reset-confirm')
    const mobileNumber = confirmForm.dataset.mobileNumber
    resetAuthorizationToken = null
    confirmForm.hidden = false
    pageCard.querySelector('#password-reset-new-password').hidden = true
    pageCard.querySelector('#reset-otp').value = ''
    button.disabled = true
    button.textContent = 'PLEASE WAIT'
    showFeedback('')
    let cooldownSeconds = 60
    try {
      const result = await requestAuth('password-reset.php', {
        action: 'send',
        mobile_number: mobileNumber
      })
      cooldownSeconds = result.resend_after_seconds || cooldownSeconds
      showFeedback(result.message, false)
    } catch (error) {
      cooldownSeconds = error.resendAfterSeconds || cooldownSeconds
      showFeedback(error.message)
    } finally {
      startResendCountdown(button, cooldownSeconds)
    }
  }

  function changeResetNumber() {
    stopResendCooldown()
    resetAuthorizationToken = null
    pageCard.querySelector('#password-reset-confirm').hidden = true
    pageCard.querySelector('#password-reset-new-password').hidden = true
    pageCard.querySelector('#password-reset-request').hidden = false
    pageCard.querySelector('#resend-reset-otp').hidden = true
    pageCard.querySelector('#change-reset-number').hidden = true
    pageCard.querySelector('#reset-otp').value = ''
    pageCard.querySelector('#reset-password').value = ''
    pageCard.querySelector('#reset-confirm-password').value = ''
    pageCard.querySelector('#reset-mobile').focus()
  }

  async function verifyPasswordResetCode(event) {
    event.preventDefault()
    const form = event.currentTarget
    if (!form.checkValidity()) {
      form.reportValidity()
      return
    }

    const button = form.querySelector('button[type="submit"]')
    const originalText = button.textContent
    button.disabled = true
    button.textContent = 'PLEASE WAIT'
    showFeedback('')
    try {
      const result = await requestAuth('password-reset.php', {
        action: 'verify',
        mobile_number: form.dataset.mobileNumber,
        otp: form.querySelector('#reset-otp').value
      })
      resetAuthorizationToken = result.reset_token
      button.disabled = false
      button.textContent = originalText
      form.hidden = true
      pageCard.querySelector('#password-reset-new-password').hidden = false
      const expiryMinutes = Math.ceil(Number(result.expires_in_seconds || 300) / 60)
      pageCard.querySelector('.info-box').textContent = `Code verified. Set your new password within ${expiryMinutes} minutes.`
      showFeedback(result.message, false)
      pageCard.querySelector('#reset-password').focus()
    } catch (error) {
      showFeedback(error.message)
      button.disabled = false
      button.textContent = originalText
    }
  }

  async function confirmPasswordReset(event) {
    event.preventDefault()
    const form = event.currentTarget
    const password = form.querySelector('#reset-password').value
    const confirmation = form.querySelector('#reset-confirm-password').value
    const { valid } = passwordState(password)
    if (!form.checkValidity() || !valid || password !== confirmation) {
      showFeedback(password !== confirmation ? 'The new passwords do not match.' : 'Enter a valid six-digit code and a password that meets all requirements.')
      return
    }

    const button = form.querySelector('button[type="submit"]')
    const originalText = button.textContent
    button.disabled = true
    button.textContent = 'PLEASE WAIT'
    showFeedback('')
    try {
      const result = await requestAuth('password-reset.php', {
        action: 'reset',
        mobile_number: form.dataset.mobileNumber,
        reset_token: resetAuthorizationToken,
        password
      })
      resetAuthorizationToken = null
      showFeedback(result.message, false)
      window.setTimeout(() => { window.location.hash = 'signin' }, 1000)
    } catch (error) {
      showFeedback(error.message)
      button.disabled = false
      button.textContent = originalText
    }
  }

  function bindEvents() {
    pageCard.querySelectorAll('[data-toggle-password]').forEach(button => button.addEventListener('click', () => {
      const input = document.getElementById(button.dataset.togglePassword)
      input.type = input.type === 'password' ? 'text' : 'password'
      button.textContent = input.type === 'password' ? 'Show' : 'Hide'
    }))
    const authForm = pageCard.querySelector('form[data-auth-form]')
    authForm?.addEventListener('submit', submitAuthForm)
    if (authForm?.dataset.authForm === 'register') {
      authForm.addEventListener('input', () => updateRegistrationState(authForm))
      authForm.addEventListener('change', () => updateRegistrationState(authForm))
      updateRegistrationState(authForm)
    }
    pageCard.querySelector('#password-reset-request')?.addEventListener('submit', requestPasswordReset)
    pageCard.querySelector('#password-reset-confirm')?.addEventListener('submit', verifyPasswordResetCode)
    pageCard.querySelector('#password-reset-new-password')?.addEventListener('submit', confirmPasswordReset)
    pageCard.querySelector('#resend-reset-otp')?.addEventListener('click', event => resendPasswordResetCode(event.currentTarget))
    pageCard.querySelector('#change-reset-number')?.addEventListener('click', changeResetNumber)
    pageCard.querySelector('#registration-otp-form')?.addEventListener('submit', verifyRegistrationCode)
    pageCard.querySelector('#resend-registration-otp')?.addEventListener('click', event => resendRegistrationCode(event.currentTarget))
    pageCard.querySelector('#change-registration-details')?.addEventListener('click', () => {
      pendingRegistration = null
      window.location.hash = 'register'
    })
    pageCard.querySelectorAll('.otp').forEach((input, index, inputs) => input.addEventListener('input', () => {
      if (input.value && index < inputs.length - 1) inputs[index + 1].focus()
    }))
  }

  function render() {
    if (state.route === 'dashboard') {
      window.location.replace(new URL(dashboardHomePath, projectBaseUrl))
      return
    }
    if (!state.route) {
      landingApp.hidden = false
      authApp.hidden = true
      return
    }
    setAuthLanguage(state.route !== 'reset')
    ;({ signin: renderSignin, register: renderRegister, reset: renderReset }[state.route] || renderSignin)()
    if (state.route === 'signin') {
      try {
        const deletionNotice = window.sessionStorage.getItem('tanimtrack-account-deletion-notice')
        if (deletionNotice) {
          window.sessionStorage.removeItem('tanimtrack-account-deletion-notice')
          showFeedback(
            deletionNotice === 'cleanup_pending'
              ? 'Your account was deleted, but some uploaded files could not be removed. Please contact support.'
              : 'Your TanimTrack account has been successfully deleted.',
            false
          )
        }
      } catch {
        console.warn('Unable to read the account-deletion notice.')
      }
    }
  }

  window.addEventListener('hashchange', () => {
    state.route = window.location.hash.slice(1)
    render()
  })
  render()
})()
