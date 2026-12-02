(() => {
  'use strict'

  const endpoint = '/api/plant-care-checklist.php'

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (character) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    })[character])
  }

  async function request(url, options = {}) {
    const response = await fetch(url, {
      credentials: 'same-origin',
      headers: { Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}) },
      cache: 'no-store',
      ...options,
    })
    const result = await response.json()
    if (!response.ok || result?.success !== true) {
      throw new Error(result?.message || 'Unable to load or save this care checklist.')
    }
    return result
  }

  function render(container, result) {
    const items = Array.isArray(result.items) ? result.items : []
    const completedCount = items.filter((item) => item.is_completed === true).length
    const progressPercent = items.length ? Math.round((completedCount / items.length) * 100) : 0
    container.dataset.scanId = result.scan_id
    container.dataset.plantId = result.plant_id || ''
    container.dataset.loadedScanId = result.scan_id
    container.careItems = items
    const list = items.length
      ? `<ul class="care-checklist-items">${items.map((item) => {
        const done = item.is_completed === true
        const dueLabel = item.due_local
          ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
            .format(new Date(item.due_local))
          : ''
        return `<li class="care-checklist-item${done ? ' is-completed' : ''}" data-care-item="${escapeHtml(item.id)}">
          <div class="care-checklist-task-row">
            <label class="care-checklist-task"><input type="checkbox" data-care-complete ${done ? 'checked' : ''}><span>${escapeHtml(item.task_text)}</span></label>
            <div class="care-checklist-item-actions">
              ${done
                ? `<span class="care-checklist-status is-completed" data-care-status>Completed</span>${dueLabel ? `<span class="care-checklist-reminder-status">Reminder · ${escapeHtml(dueLabel)}</span>` : ''}`
                : item.due_at
                  ? `<span class="care-checklist-reminder-status" data-care-status>Reminder · ${escapeHtml(dueLabel)}</span><button type="button" class="care-checklist-action" data-care-open>Edit</button><button type="button" class="care-checklist-action is-muted" data-care-cancel-reminder>Cancel</button>`
                  : `<button type="button" class="care-checklist-action" data-care-open>Set reminder</button>`}
            </div>
          </div>
          ${done ? '' : `<form class="care-checklist-reminder-form" data-care-reminder-form hidden>
            <label><span>Reminder date and time</span><input type="datetime-local" data-care-due value="${escapeHtml(item.due_local || '')}" required></label>
            <button type="submit" class="care-checklist-save">${item.due_at ? 'Save changes' : 'Save reminder'}</button>
            <button type="button" class="care-checklist-action is-muted" data-care-close>Cancel</button>
          </form>`}
        </li>`
      }).join('')}</ul>`
      : '<p class="care-checklist-empty">This scan did not include specific care recommendations.</p>'
    const progress = items.length
      ? `<div class="care-checklist-progress" role="progressbar" aria-label="Care checklist progress" aria-valuemin="0" aria-valuemax="${items.length}" aria-valuenow="${completedCount}" aria-valuetext="${completedCount} of ${items.length} tasks completed">
          <span data-care-progress-fill style="width: ${progressPercent}%"></span>
        </div>`
      : ''
    container.innerHTML = `<div class="care-checklist-heading"><div><h3>Recommended plant care</h3><p>Suggestions reflect this scan's observations and are not a confirmed diagnosis.</p></div>
        ${items.length ? `<strong class="care-checklist-counter" data-care-counter aria-live="polite">${completedCount}/${items.length} Completed</strong>` : ''}
      </div>${progress}
      <p class="care-checklist-feedback" data-care-feedback role="status" aria-live="polite"></p>${list}`
  }

  function setFeedback(container, message, isError = false) {
    const feedback = container.querySelector('[data-care-feedback]')
    if (!feedback) return
    feedback.textContent = message
    feedback.dataset.kind = isError ? 'error' : ''
  }

  async function load(container, scanId, { force = false } = {}) {
    if (!container || !scanId) return
    if (!force && container.dataset.loadedScanId === scanId) return
    container.innerHTML = '<p class="care-checklist-empty">Loading care recommendations…</p>'
    try {
      const result = await request(endpoint, {
        method: 'POST',
        body: JSON.stringify({ action: 'ensure', scan_id: scanId }),
      })
      render(container, result)
      bind(container)
    } catch (error) {
      container.innerHTML = `<p class="care-checklist-error" role="alert">${escapeHtml(error.message || 'Unable to load this care checklist.')}</p>`
      delete container.dataset.loadedScanId
    }
  }

  async function loadByTask(container, taskId) {
    if (!container || !taskId) return null
    try {
      const result = await request(`${endpoint}?task_id=${encodeURIComponent(taskId)}`)
      await load(container, result.scan_id, { force: true })
      return result
    } catch (error) {
      container.innerHTML = `<p class="care-checklist-error" role="alert">${escapeHtml(error.message || 'Unable to open this care checklist.')}</p>`
      return null
    }
  }

  function bind(container) {
    if (container.dataset.handlersBound !== 'true') {
      container.dataset.handlersBound = 'true'
      container.addEventListener('change', async (event) => {
        const checkbox = event.target.closest('[data-care-complete]')
        if (!checkbox) return
        const row = checkbox.closest('[data-care-item]')
        const completed = checkbox.checked
        const item = container.careItems.find((entry) => entry.id === row.dataset.careItem)
        checkbox.disabled = true
        try {
          await request(endpoint, {
            method: 'POST',
            body: JSON.stringify({ action: 'complete', item_id: row.dataset.careItem, completed }),
          })
          item.is_completed = completed
          render(container, { scan_id: container.dataset.scanId, plant_id: container.dataset.plantId, items: container.careItems })
          setFeedback(container, 'Checklist task updated.')
        } catch (error) {
          checkbox.checked = !completed
          checkbox.disabled = false
          setFeedback(container, error.message || 'Unable to update this task.', true)
        }
      })
      container.addEventListener('click', async (event) => {
        const button = event.target.closest('button')
        if (!button) return
        const row = button.closest('[data-care-item]')
        if (button.matches('[data-care-open]')) {
          container.querySelectorAll('[data-care-reminder-form]:not([hidden])').forEach((openForm) => {
            if (openForm === row.querySelector('[data-care-reminder-form]')) return
            openForm.hidden = true
            openForm.reset()
            openForm.closest('[data-care-item]').classList.remove('is-reminder-editing')
          })
          const form = row.querySelector('[data-care-reminder-form]')
          form.hidden = false
          row.classList.add('is-reminder-editing')
          form.querySelector('[data-care-due]').focus()
        } else if (button.matches('[data-care-close]')) {
          const form = row.querySelector('[data-care-reminder-form]')
          form.reset()
          form.hidden = true
          row.classList.remove('is-reminder-editing')
        } else if (button.matches('[data-care-cancel-reminder]')) {
          button.disabled = true
          try {
            await request(endpoint, {
              method: 'POST',
              body: JSON.stringify({ action: 'schedule', item_id: row.dataset.careItem, due_at: null }),
            })
            await load(container, container.dataset.scanId, { force: true })
            setFeedback(container, 'Reminder cancelled.')
          } catch (error) {
            button.disabled = false
            setFeedback(container, error.message || 'Unable to cancel this reminder.', true)
          }
        }
      })
      container.addEventListener('submit', async (event) => {
        const form = event.target.closest('[data-care-reminder-form]')
        if (!form) return
        event.preventDefault()
        const row = form.closest('[data-care-item]')
        const input = form.querySelector('[data-care-due]')
        const saveButton = form.querySelector('[type="submit"]')
        saveButton.disabled = true
        try {
          await request(endpoint, {
            method: 'POST',
            body: JSON.stringify({
              action: 'schedule',
              item_id: row.dataset.careItem,
              due_at: input.value || null,
            }),
          })
          await load(container, container.dataset.scanId, { force: true })
          setFeedback(container, 'Reminder saved.')
        } catch (error) {
          saveButton.disabled = false
          setFeedback(container, error.message || 'Unable to save this reminder.', true)
        }
      })
    }
  }

  window.TanimTrackCareChecklist = { load, loadByTask }
})()
