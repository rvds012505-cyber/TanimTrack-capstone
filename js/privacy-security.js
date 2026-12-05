(() => {
  'use strict'

  const apiUrl = new URL('api/privacy-security.php', new URL('/', window.location.origin))
  let csrfToken = ''
  let activeDialog = null

  async function readResponse(response) {
    let result
    try {
      result = await response.json()
    } catch {
      throw new Error('The privacy service returned an invalid response.')
    }
    if (!response.ok || result?.success !== true) {
      throw new Error(result?.message || 'Unable to complete this privacy action.')
    }
    return result
  }

  async function sendAction(body) {
    const response = await fetch(apiUrl, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify(body),
    })
    return readResponse(response)
  }

  function closeDialog() {
    if (!activeDialog) return
    activeDialog.remove()
    activeDialog = null
  }

  function openDeletionConfirmation(trigger) {
    if (document.querySelector('.privacy-delete-backdrop')) return

    const backdrop = document.createElement('div')
    backdrop.className = 'privacy-delete-backdrop'
    backdrop.innerHTML = `
      <section class="privacy-delete-dialog" role="alertdialog" aria-modal="true" aria-labelledby="privacy-delete-title" aria-describedby="privacy-delete-description privacy-delete-warning">
        <div class="privacy-delete-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M12 3 2.8 20h18.4L12 3Z"/><path d="M12 9v5m0 3h.01"/></svg>
        </div>
        <h2 id="privacy-delete-title">Delete Your Account?</h2>
        <p id="privacy-delete-description">Are you sure you want to permanently delete your TanimTrack account?</p>
        <p class="privacy-delete-warning" id="privacy-delete-warning">This action will permanently remove your account and associated personal data where legally permitted. This action cannot be undone.</p>
        <div class="privacy-delete-password-field">
          <label for="privacy-delete-password">Type DELETE MY ACCOUNT to confirm.</label>
          <input id="privacy-delete-password" type="text" autocomplete="off" spellcheck="false" aria-describedby="privacy-delete-password-error">
          <p id="privacy-delete-password-error" class="privacy-delete-error" role="alert" aria-live="assertive"></p>
        </div>
        <div class="privacy-delete-actions">
          <button class="privacy-button privacy-button--neutral" type="button" data-delete-cancel>Cancel</button>
          <button class="privacy-button privacy-button--danger" type="button" data-delete-confirm>Yes, Delete My Account</button>
        </div>
      </section>`
    document.body.append(backdrop)
    window.TanimTrackI18n?.translate(backdrop)

    const passwordInput = backdrop.querySelector('#privacy-delete-password')
    const passwordError = backdrop.querySelector('#privacy-delete-password-error')
    const cancelButton = backdrop.querySelector('[data-delete-cancel]')
    const deleteButton = backdrop.querySelector('[data-delete-confirm]')
    const closeConfirmation = () => {
      backdrop.classList.remove('is-open')
      window.setTimeout(() => {
        backdrop.remove()
        trigger?.focus()
      }, 180)
    }

    backdrop.addEventListener('click', event => {
      if (event.target === backdrop) closeConfirmation()
    })
    backdrop.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        closeConfirmation()
        return
      }
      if (event.key !== 'Tab') return
      const focusable = [passwordInput, cancelButton, deleteButton].filter(element => !element.disabled)
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    })
    cancelButton.addEventListener('click', closeConfirmation)
    deleteButton.addEventListener('click', async () => {
      if (passwordInput.value !== 'DELETE MY ACCOUNT') {
        passwordError.textContent = 'Type DELETE MY ACCOUNT exactly to confirm account deletion.'
        window.TanimTrackI18n?.translate(backdrop)
        passwordInput.focus()
        return
      }

      passwordError.textContent = ''
      deleteButton.disabled = true
      cancelButton.disabled = true
      passwordInput.readOnly = true
      deleteButton.setAttribute('aria-busy', 'true')
      passwordInput.focus()
      try {
        const result = await sendAction({
          action: 'delete_account',
          confirmation: passwordInput.value,
        })
        try {
          window.sessionStorage.setItem(
            'tanimtrack-account-deletion-notice',
            result.cleanup_pending === true ? 'cleanup_pending' : 'deleted'
          )
        } catch {
          console.warn('Unable to retain the account-deletion notice for sign-in.')
        }
        backdrop.querySelector('#privacy-delete-title').textContent = 'Account deleted'
        backdrop.querySelector('#privacy-delete-description').textContent = result.message
        backdrop.querySelector('#privacy-delete-warning').textContent = result.cleanup_pending
          ? 'Your account is deleted. Some uploaded files still need cleanup; please contact support.'
          : 'You have been signed out and can no longer sign in to this account.'
        backdrop.querySelector('.privacy-delete-password-field').hidden = true
        deleteButton.hidden = true
        cancelButton.textContent = 'Return to Sign In'
        cancelButton.removeEventListener('click', closeConfirmation)
        cancelButton.addEventListener('click', () => {
          const signInUrl = new URL('/index.html', window.location.origin)
          signInUrl.hash = 'signin'
          window.location.replace(signInUrl)
        }, { once: true })
        cancelButton.disabled = false
        cancelButton.focus()
      } catch (error) {
        passwordError.textContent = error.message
        window.TanimTrackI18n?.translate(backdrop)
      } finally {
        deleteButton.removeAttribute('aria-busy')
        deleteButton.disabled = false
        cancelButton.disabled = false
        passwordInput.readOnly = false
        if (passwordError.textContent) passwordInput.focus()
      }
    })
    window.requestAnimationFrame(() => backdrop.classList.add('is-open'))
    passwordInput.focus()
  }

  function showMessage(dialog, message, isError = false) {
    const status = dialog.querySelector('#privacy-center-status')
    status.textContent = message
    status.dataset.kind = isError ? 'error' : 'success'
  }

  function openDialog() {
    closeDialog()
    const backdrop = document.createElement('div')
    backdrop.className = 'modal-backdrop'
    backdrop.innerHTML = `
      <section class="modal privacy-center-modal" role="dialog" aria-modal="true" aria-labelledby="privacy-center-title" aria-describedby="privacy-center-subtitle">
        <header class="privacy-center-header">
          <div>
            <h2 id="privacy-center-title">Privacy &amp; Security</h2>
            <p id="privacy-center-subtitle">Manage your privacy choices and account security.</p>
          </div>
        </header>
        <div class="privacy-center-scroll">
          <p id="privacy-center-status" class="privacy-center-status" role="status" aria-live="polite">Loading your privacy settings…</p>
          <div id="privacy-center-content" class="privacy-center-content"></div>
        </div>
        <footer class="privacy-center-footer">
          <button class="privacy-button privacy-button--neutral" type="button" data-close>Close</button>
        </footer>
      </section>`
    document.body.append(backdrop)
    activeDialog = backdrop
    backdrop.addEventListener('click', event => {
      if (event.target === backdrop || event.target.closest('[data-close]')) closeDialog()
    })
    backdrop.addEventListener('keydown', event => {
      if (event.key === 'Escape') closeDialog()
    })
    window.TanimTrackI18n?.translate(backdrop)
    return backdrop
  }

  function addCenterContent(dialog, state) {
    const content = dialog.querySelector('#privacy-center-content')
    const currentVersions = state.current_versions
    const consentRows = Array.isArray(state.consents) ? state.consents : []
    const currentConsent = key => consentRows.find(row =>
      row.policy_key === key && row.policy_version === currentVersions[key]
    )
    const hasCurrentConsent = key => Boolean(currentConsent(key))
    const acceptanceDetails = key => {
      const currentRecord = currentConsent(key)
      if (currentRecord) {
        return {
          kind: 'accepted',
          label: 'Accepted',
          detailLabel: 'Accepted on',
          detailValue: formatAcceptedAt(currentRecord.accepted_at),
        }
      }
      const previousRecord = consentRows.find(row => row.policy_key === key)
      if (previousRecord) {
        return {
          kind: 'pending',
          label: 'Needs renewed acceptance',
          detailLabel: 'Previously accepted',
          detailValue: `${previousRecord.policy_version} · ${formatAcceptedAt(previousRecord.accepted_at)}`,
        }
      }
      return {
        kind: 'pending',
        label: 'Not recorded',
        detail: 'No acceptance is recorded for this version.',
      }
    }
    const formatAcceptedAt = value => {
      if (typeof value !== 'string') return 'Not recorded'
      const timestamp = new Date(`${value.replace(' ', 'T')}Z`)
      return Number.isNaN(timestamp.getTime())
        ? 'Not recorded'
        : new Intl.DateTimeFormat(window.TanimTrackI18n?.getLanguage() === 'Filipino' ? 'fil-PH' : 'en-PH', {
          dateStyle: 'medium',
          timeStyle: 'short',
          timeZone: 'Asia/Manila',
        }).format(timestamp)
    }

    content.innerHTML = `
      <section class="privacy-center-section privacy-consent-section" aria-labelledby="privacy-consent-heading">
        <div class="privacy-section-heading">
          <span class="privacy-section-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/></svg>
          </span>
          <div>
            <h3 id="privacy-consent-heading">Policy consent</h3>
            <p class="privacy-section-description">Review the current versions and consent status for both documents.</p>
          </div>
        </div>
        <div class="privacy-policy-grid">
          <article class="privacy-policy-card" data-policy-key="privacy_policy">
            <div class="privacy-policy-card-heading">
              <div><h4>Privacy Policy</h4><p class="privacy-policy-version"></p></div>
              <span class="privacy-consent-badge" data-policy-badge></span>
            </div>
            <p class="privacy-policy-detail" data-policy-detail></p>
            <a href="../privacy-policy.html" target="_blank" rel="noopener">View Privacy Policy <span aria-hidden="true">→</span></a>
          </article>
          <article class="privacy-policy-card" data-policy-key="terms">
            <div class="privacy-policy-card-heading">
              <div><h4>Terms and Conditions</h4><p class="privacy-policy-version"></p></div>
              <span class="privacy-consent-badge" data-policy-badge></span>
            </div>
            <p class="privacy-policy-detail" data-policy-detail></p>
            <a href="../terms-and-conditions.html" target="_blank" rel="noopener">View Terms and Conditions <span aria-hidden="true">→</span></a>
          </article>
        </div>
        ${hasCurrentConsent('privacy_policy') && hasCurrentConsent('terms') ? '' : `
          <label class="privacy-center-check">
            <input id="privacy-consent-confirm" type="checkbox">
            <span>I have reviewed and accept both current documents.</span>
          </label>
          <button class="privacy-button privacy-button--primary" type="button" id="privacy-consent-accept" disabled>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>
            Record acceptance
          </button>
        `}
      </section>
      <section class="privacy-center-section" aria-labelledby="privacy-preferences-heading">
        <div class="privacy-section-heading">
          <span class="privacy-section-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></svg>
          </span>
          <div>
            <h3 id="privacy-preferences-heading">Manage Privacy Preferences</h3>
            <p class="privacy-section-description">Optional daily weather notifications and SMS can be changed in Notification Settings. SMS is sent only after you opt in.</p>
          </div>
        </div>
        <button class="privacy-button privacy-button--secondary" type="button" id="privacy-open-notifications">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16M4 12h16M4 19h16"/><circle cx="8" cy="5" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="10" cy="19" r="2"/></svg>
          Open Notification Settings
        </button>
      </section>
      <section class="privacy-center-section" aria-labelledby="privacy-password-heading">
        <div class="privacy-section-heading">
          <span class="privacy-section-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3M12 14v3"/></svg>
          </span>
          <div>
            <h3 id="privacy-password-heading">Change Password</h3>
            <p class="privacy-section-description">Use your current password to set a new one.</p>
          </div>
        </div>
        <button class="privacy-button privacy-button--primary" type="button" id="privacy-show-password-form">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 1 2.3 5.7"/><path d="M4 17v-5h5"/></svg>
          Change Password
        </button>
        <form class="privacy-settings-form" id="privacy-password-form" hidden>
          <div class="privacy-form-field">
            <label for="privacy-current-password">Current password</label>
            <input id="privacy-current-password" type="password" autocomplete="current-password" required>
          </div>
          <div class="privacy-form-field">
            <label for="privacy-new-password">New password</label>
            <input id="privacy-new-password" type="password" autocomplete="new-password" minlength="8" required>
          </div>
          <div class="privacy-form-field">
            <label for="privacy-confirm-password">Confirm new password</label>
            <input id="privacy-confirm-password" type="password" autocomplete="new-password" minlength="8" required>
          </div>
          <div class="privacy-form-actions">
            <button class="privacy-button privacy-button--primary" type="submit">Save Password</button>
          </div>
          <p id="privacy-password-feedback" role="status" aria-live="polite" tabindex="-1" hidden></p>
        </form>
      </section>
      <section class="privacy-center-section" aria-labelledby="privacy-security-heading">
        <div class="privacy-section-heading">
          <span class="privacy-section-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="M9 12h6"/></svg>
          </span>
          <div><h3 id="privacy-security-heading">Account Security Information</h3></div>
        </div>
        <ul class="privacy-security-list">
          <li><span class="privacy-info-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3"/></svg></span><span>Passwords are stored as non-reversible password hashes.</span></li>
          <li><span class="privacy-info-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 3h14v18H5z"/><path d="M9 7h6M9 11h6M9 15h3"/></svg></span><span>Account sign-in uses your password; registration and recovery include one-time phone verification.</span></li>
          <li><span class="privacy-info-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M8 19v2m8-2v2M8 9h8"/></svg></span><span>Application sessions use HttpOnly and SameSite cookies.</span></li>
          <li><span class="privacy-info-icon privacy-info-icon--notice" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 3 2.8 20h18.4L12 3Z"/><path d="M12 9v5m0 3h.01"/></svg></span><span>Multi-factor authentication and login-attempt throttling are not currently available.</span></li>
        </ul>
      </section>
      <section class="privacy-center-section" aria-labelledby="privacy-data-heading">
        <div class="privacy-section-heading">
          <span class="privacy-section-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7m-7 4h7"/></svg>
          </span>
          <div>
            <h3 id="privacy-data-heading">Your Personal Data</h3>
            <p class="privacy-section-description">Request a review of your personal data, or permanently delete your account and associated data where legally permitted.</p>
          </div>
        </div>
        <div class="privacy-center-actions">
          <button class="privacy-button privacy-button--secondary" type="button" data-data-request="access">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7m-7 4h7"/></svg>
            Request Personal Data
          </button>
        </div>
      </section>
      <section class="privacy-center-section privacy-delete-account-section" aria-labelledby="privacy-delete-account-heading">
        <div class="privacy-section-heading">
          <span class="privacy-section-icon privacy-section-icon--danger" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6m4-6v6M5 7l1 14h12l1-14M9 7V4h6v3"/></svg>
          </span>
          <div>
            <h3 id="privacy-delete-account-heading">Delete Account</h3>
            <p class="privacy-section-description">Permanently delete your TanimTrack account and associated personal information, subject to applicable legal retention requirements.</p>
          </div>
        </div>
        <div class="privacy-center-actions">
          <button class="privacy-button privacy-button--destructive" type="button" id="privacy-show-delete-confirmation">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M5 7l1 14h12l1-14M9 7V4h6v3"/></svg>
            Delete My Account
          </button>
        </div>
        <ul class="privacy-request-history" id="privacy-request-history"></ul>
      </section>`
    content.querySelectorAll('[data-policy-key]').forEach(card => {
      const key = card.dataset.policyKey
      const policyStatus = acceptanceDetails(key)
      const badge = card.querySelector('[data-policy-badge]')
      badge.textContent = policyStatus.label
      badge.classList.add(`is-${policyStatus.kind}`)
      const versionLabel = document.createElement('span')
      versionLabel.textContent = 'Version'
      const versionValue = document.createElement('span')
      versionValue.textContent = ` ${currentVersions[key]}`
      card.querySelector('.privacy-policy-version').replaceChildren(versionLabel, versionValue)
      const detail = card.querySelector('[data-policy-detail]')
      if (policyStatus.detailLabel) {
        const label = document.createElement('span')
        label.textContent = policyStatus.detailLabel
        const value = document.createElement('time')
        value.textContent = policyStatus.detailValue
        detail.replaceChildren(label, document.createTextNode(' '), value)
      } else {
        detail.textContent = policyStatus.detail
      }
    })
    renderRequestHistory(content, state.requests)

    const consentCheckbox = content.querySelector('#privacy-consent-confirm')
    const acceptButton = content.querySelector('#privacy-consent-accept')
    consentCheckbox?.addEventListener('change', () => {
      acceptButton.disabled = !consentCheckbox.checked
    })
    acceptButton?.addEventListener('click', async () => {
      if (!consentCheckbox.checked) return
      acceptButton.disabled = true
      acceptButton.setAttribute('aria-busy', 'true')
      try {
        const result = await sendAction({
          action: 'accept_policies',
          accepted: consentCheckbox.checked,
          privacy_policy_version: currentVersions.privacy_policy,
          terms_version: currentVersions.terms,
        })
        showMessage(dialog, result.message)
        const refreshed = await readResponse(await fetch(apiUrl, {
          credentials: 'same-origin',
          headers: { Accept: 'application/json' },
          cache: 'no-store',
        }))
        csrfToken = refreshed.csrf_token
        addCenterContent(dialog, refreshed)
      } catch (error) {
        showMessage(dialog, error.message, true)
      } finally {
        acceptButton.removeAttribute('aria-busy')
        acceptButton.disabled = !consentCheckbox.checked
      }
    })

    content.querySelector('#privacy-open-notifications')?.addEventListener('click', () => {
      closeDialog()
      document.getElementById('notifications-accordion-trigger')?.click()
    })

    content.querySelector('#privacy-show-password-form')?.addEventListener('click', event => {
      const form = content.querySelector('#privacy-password-form')
      form.hidden = false
      event.currentTarget.hidden = true
      form.querySelector('#privacy-current-password').focus()
    })

    content.querySelector('#privacy-password-form')?.addEventListener('submit', async event => {
      event.preventDefault()
      const form = event.currentTarget
      const feedback = form.querySelector('#privacy-password-feedback')
      const passwordMessage = (message, error = false) => {
        feedback.hidden = false
        feedback.textContent = message
        feedback.style.color = error ? '#a52b25' : '#176345'
        feedback.style.padding = '12px'
        feedback.style.background = error ? '#fff0ef' : '#e6f3e7'
        feedback.style.borderRadius = '10px'
        feedback.setAttribute('role', error ? 'alert' : 'status')
        feedback.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      }
      const newPassword = form.querySelector('#privacy-new-password').value
      if (newPassword !== form.querySelector('#privacy-confirm-password').value) {
        passwordMessage('The new passwords do not match.', true)
        return
      }
      const submit = form.querySelector('button[type="submit"]')
      submit.disabled = true
      submit.setAttribute('aria-busy', 'true')
      submit.textContent = 'Saving…'
      passwordMessage('Saving your new password…')
      try {
        const result = await sendAction({
          action: 'change_password',
          current_password: form.querySelector('#privacy-current-password').value,
          new_password: newPassword,
        })
        form.reset()
        passwordMessage(result.message || 'Your password has been changed successfully.')
        feedback.focus()
      } catch (error) {
        passwordMessage(error.message, true)
      } finally {
        submit.removeAttribute('aria-busy')
        submit.disabled = false
        submit.textContent = 'Save Password'
      }
    })

    content.querySelector('[data-data-request="access"]')?.addEventListener('click', async event => {
      const button = event.currentTarget
      button.disabled = true
      button.setAttribute('aria-busy', 'true')
      try {
        const result = await sendAction({ action: 'create_request', request_type: 'access' })
        showMessage(dialog, result.message)
      } catch (error) {
        showMessage(dialog, error.message, true)
      } finally {
        button.removeAttribute('aria-busy')
        button.disabled = false
      }
    })

    content.querySelector('#privacy-show-delete-confirmation')?.addEventListener('click', event => {
      openDeletionConfirmation(event.currentTarget)
    })
    window.TanimTrackI18n?.translate(dialog)
  }

  function renderRequestHistory(content, requests) {
    const history = content.querySelector('#privacy-request-history')
    if (!history) return
    history.replaceChildren()
    if (!Array.isArray(requests)) return
    requests.forEach(request => {
      const item = document.createElement('li')
      item.textContent = `Personal data access: ${request.status} (${request.created_at})`
      history.append(item)
    })
  }

  async function openCenter() {
    const dialog = openDialog()
    try {
      const response = await fetch(apiUrl, {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      })
      const state = await readResponse(response)
      csrfToken = state.csrf_token
      addCenterContent(dialog, state)
      showMessage(dialog, '')
      dialog.querySelector('[data-close]')?.focus()
    } catch (error) {
      showMessage(dialog, error.message, true)
    }
  }

  window.TanimTrackPrivacy = { openCenter }
})()
