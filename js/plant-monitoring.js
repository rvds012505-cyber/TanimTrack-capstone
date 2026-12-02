const params = new URLSearchParams(location.search)
const plantId = params.get('plant_id') || ''
const requestedScanId = params.get('care_scan_id') || ''
const requestedTaskId = params.get('care_task_id') || ''
const plantName = document.querySelector('#plant-name')
const feedback = document.querySelector('#monitoring-feedback')
const latestImage = document.querySelector('#latest-image')
const latestImagePlaceholder = document.querySelector('#latest-image-placeholder')
const latestScanDate = document.querySelector('#latest-scan-date')
const latestHealth = document.querySelector('#latest-health')
const measurementContext = document.querySelector('#measurement-context')
const recordMeasurementsButton = document.querySelector('#record-measurements')
const healthFeedback = document.querySelector('#health-feedback')
const historyList = document.querySelector('#scan-history-list')
const historyToggle = document.querySelector('#history-toggle')
const selectedScanDetails = document.querySelector('#selected-scan-details')
const scanDetailsCard = document.querySelector('#scan-details-card')
const careChecklist = document.querySelector('#plant-care-checklist')
const careChecklistContext = document.querySelector('#care-checklist-scan-context')
const olderSelect = document.querySelector('#comparison-older')
const newerSelect = document.querySelector('#comparison-newer')
const comparisonResult = document.querySelector('#comparison-result')
const plantCareSummary = document.querySelector('#plant-care-summary')
const plantCareHistory = document.querySelector('#plant-care-history')
const scanIdPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
const historyPreviewCount = 2
let plant = null
let scans = []
let selectedScanId = null
let historyExpanded = false
let scanDetailsExpanded = false
let plantCare = null

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
})[character])

function showFeedback(message, kind = '') {
  feedback.textContent = message
  feedback.dataset.kind = kind
}

function scanDate(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Date unavailable'
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function scanDateOnly(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Date unavailable'
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date)
}

function displayMeasurement(value, digits = 0) {
  if (value === null || value === undefined || value === '') return 'Not recorded'
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: digits }).format(Number(value))
}

function rawHealthStatus(scan) {
  return scan?.analysis_result?.health_status || scan?.health_status || 'Uncertain'
}

function scanStatus(scan) {
  if (!scan) return { text: 'Not scanned', className: 'is-uncertain' }
  const status = rawHealthStatus(scan)
  if (scan.analysis_status === 'unavailable') return { text: 'Result unavailable', className: 'is-unavailable' }
  if (status === 'Healthy') return { text: 'Healthy', className: '' }
  if (status === 'Uncertain') return { text: 'Needs verification', className: 'is-uncertain' }
  if (status === 'Nutrient Deficiency') return { text: 'Nutrient Stress', className: 'is-attention' }
  return { text: status, className: 'is-attention' }
}

function elapsedPlantAge(plantedOn, at = new Date()) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(plantedOn || ''))
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2]) - 1
  const day = Number(match[3])
  const plantedDate = Date.UTC(year, month, day)
  if (new Date(plantedDate).getUTCFullYear() !== year
    || new Date(plantedDate).getUTCMonth() !== month
    || new Date(plantedDate).getUTCDate() !== day) return null
  const todayDate = Date.UTC(at.getFullYear(), at.getMonth(), at.getDate())
  if (plantedDate > todayDate) return null
  const days = Math.floor((todayDate - plantedDate) / 86_400_000)
  return { days, weeks: Math.floor(days / 7), remainingDays: days % 7 }
}

function scanImageMarkup(scan, className, alt = '') {
  if (!scan?.image_url) return `<span class="${className} is-placeholder" aria-hidden="true">🌱</span>`
  return `<img class="${className}" data-scan-image src="${escapeHtml(scan.image_url)}" alt="${escapeHtml(alt)}" loading="lazy">`
}

function attachImageFallbacks(root) {
  root.querySelectorAll('img[data-scan-image]').forEach((image) => {
    image.addEventListener('error', () => {
      const placeholder = document.createElement('span')
      placeholder.className = `${image.className} is-placeholder`
      placeholder.setAttribute('aria-hidden', 'true')
      placeholder.textContent = '🌱'
      image.replaceWith(placeholder)
    }, { once: true })
  })
}

function renderLatestScan() {
  const selected = scans.find((scan) => scan.id === selectedScanId) || scans[0] || null
  const measurementFields = ['leaf_count', 'plant_size_cm', 'plant_height_cm']
  const setMeasurement = (field, value, unitId, digits = 0) => {
    const recorded = value !== null && value !== undefined && value !== ''
    document.querySelector(`#${field}`).textContent = recorded ? displayMeasurement(value, digits) : 'Not recorded'
    document.querySelector(`#${unitId}`).hidden = !recorded
  }
  recordMeasurementsButton.disabled = !selected
  if (!selected) {
    measurementContext.textContent = 'Scan this plant before recording measurements.'
    measurementContext.hidden = false
  } else if (measurementFields.some((field) => selected[field] === null || selected[field] === undefined || selected[field] === '')) {
    measurementContext.textContent = 'Some values are not recorded for this scan. Leaf count and dimensions must be measured and entered manually; photos do not provide calibrated centimeter measurements.'
    measurementContext.hidden = false
  } else if (scans.length > 1) {
    measurementContext.textContent = 'These values belong to the selected scan. Choose a different record in Scan History to view its measurements.'
    measurementContext.hidden = false
  } else {
    measurementContext.textContent = ''
    measurementContext.hidden = true
  }
  setMeasurement('latest-leaf-count', selected?.leaf_count, 'latest-leaf-count-unit')
  setMeasurement('latest-plant-size', selected?.plant_size_cm, 'latest-plant-size-unit', 2)
  setMeasurement('latest-plant-height', selected?.plant_height_cm, 'latest-plant-height-unit', 2)
  latestScanDate.textContent = selected ? scanDate(selected.scanned_at) : 'No scans recorded yet'
  const status = scanStatus(selected)
  latestHealth.textContent = status.text
  latestHealth.className = `plant-health-badge ${status.className}`
  latestImage.hidden = !selected?.image_url
  latestImagePlaceholder.hidden = Boolean(selected?.image_url)
  latestImage.alt = selected ? `Scan of ${plant.name} from ${scanDateOnly(selected.scanned_at)}` : ''
  if (selected?.image_url) {
    latestImage.src = selected.image_url
    latestImage.onerror = () => {
      latestImage.hidden = true
      latestImagePlaceholder.hidden = false
    }
  }
  else latestImage.removeAttribute('src')
  if (!selected) {
    healthFeedback.textContent = 'Scan your plant to start tracking its growth and health.'
  } else if (rawHealthStatus(selected) === 'Healthy') {
    healthFeedback.textContent = 'Your plant looks healthy and is growing well!'
  } else if (rawHealthStatus(selected) === 'Uncertain') {
    healthFeedback.textContent = 'Result unclear. Review details or scan again.'
  } else {
    healthFeedback.textContent = 'May need attention. Review scan findings.'
  }
}

function renderHistory() {
  historyToggle.hidden = scans.length <= historyPreviewCount
  historyToggle.innerHTML = historyExpanded ? 'Show Recent <span aria-hidden="true">‹</span>' : 'View All <span aria-hidden="true">›</span>'
  const visibleScans = historyExpanded ? scans : scans.slice(0, historyPreviewCount)
  if (!visibleScans.length) {
    historyList.innerHTML = '<p class="plant-history-empty">No scans have been saved for this plant yet. Choose Scan Again to begin its history.</p>'
    return
  }
  historyList.innerHTML = visibleScans.map((scan, index) => {
    const status = scanStatus(scan)
    const selected = scan.id === selectedScanId
    const latest = index === 0
    const leafCount = scan.leaf_count == null ? 'Not recorded' : displayMeasurement(scan.leaf_count)
    const plantSize = scan.plant_size_cm == null ? 'Not recorded' : `${displayMeasurement(scan.plant_size_cm, 2)} cm`
    const plantHeight = scan.plant_height_cm == null ? 'Not recorded' : `${displayMeasurement(scan.plant_height_cm, 2)} cm`
    return `<button class="details-history-row${selected ? ' is-selected' : ''}${latest ? ' is-latest' : ''}" type="button" data-scan-id="${escapeHtml(scan.id)}" aria-pressed="${selected}"><span class="details-history-image">${scanImageMarkup(scan, 'details-history-thumb', `${plant.name} scan`)}</span><span class="details-history-copy"><strong>${escapeHtml(scanDate(scan.scanned_at))}</strong><span>Leaves: ${escapeHtml(leafCount)} · Size: ${escapeHtml(plantSize)} · Height: ${escapeHtml(plantHeight)}</span></span><span class="details-history-status"><span class="plant-health-badge ${status.className}">${escapeHtml(status.text)}</span>${latest ? '<small class="details-latest-label">Latest</small>' : ''}</span><span class="details-history-chevron" aria-hidden="true">›</span></button>`
  }).join('')
  attachImageFallbacks(historyList)
}

function renderCareChecklist() {
  const scan = scans.find((item) => item.id === selectedScanId)
  if (!scan) {
    careChecklistContext.textContent = 'Scan this plant to create its first care checklist.'
    careChecklist.replaceChildren()
    delete careChecklist.dataset.loadedScanId
    return
  }

  const status = scanStatus(scan)
  careChecklistContext.textContent = `Recommendations from ${scanDate(scan.scanned_at)} · ${status.text}. Select a scan in Scan History to revisit its checklist.`
  if (!window.TanimTrackCareChecklist) {
    careChecklist.innerHTML = '<p class="care-checklist-error" role="alert">Care checklist is unavailable. Reload the page and try again.</p>'
    return
  }
  void window.TanimTrackCareChecklist.load(careChecklist, scan.id)
}

function renderScanDetails() {
  const scan = scans.find((item) => item.id === selectedScanId)
  scanDetailsCard.hidden = !scan || !scanDetailsExpanded
  if (!scan) {
    selectedScanDetails.innerHTML = '<p class="plant-history-empty">Select a scan to review its full AI analysis.</p>'
    return
  }

  const result = scan.analysis_result || {}
  const symptoms = Array.isArray(result.visible_symptoms) ? result.visible_symptoms : []
  const possibleCauses = Array.isArray(result.possible_causes) ? result.possible_causes : []
  const recommendations = Array.isArray(result.recommendations) ? result.recommendations : []
  const preventionTips = Array.isArray(result.prevention_tips) ? result.prevention_tips : []
  const listMarkup = (items, emptyText) => items.length
    ? `<ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`
    : `<p>${escapeHtml(emptyText)}</p>`
  const status = scanStatus(scan)
  selectedScanDetails.innerHTML = `
    <div class="details-scan-summary">
      <div class="details-scan-image">${scanImageMarkup(scan, 'details-scan-thumb', `${plant.name} scan details`)}</div>
      <div><span class="plant-health-badge ${status.className}">${escapeHtml(status.text)}</span><p>${escapeHtml(scanDate(scan.scanned_at))}</p></div>
    </div>
    <div class="details-analysis-grid">
      <div><h3>Detected issue</h3><p>${escapeHtml(result.detected_issue || scan.detected_issue || 'No specific issue recorded.')}</p></div>
      <div><h3>Plant health</h3><p>${escapeHtml(result.plant_health || 'Not recorded')}</p></div>
      <div><h3>Leaf condition</h3><p>${escapeHtml(result.leaf_condition || 'Not recorded')}</p></div>
      <div><h3>Growth stage</h3><p>${escapeHtml(result.growth_stage || 'Not recorded')}</p></div>
      <div><h3>Disease risk</h3><p>${escapeHtml(result.disease_risk || 'Not recorded')}</p></div>
      <div><h3>Discoloration</h3><p>${escapeHtml(result.discoloration || 'Not recorded')}</p></div>
      <div><h3>AI analysis</h3><p>${escapeHtml(result.analysis || 'No AI analysis was saved for this scan.')}</p></div>
      <div><h3>Visible symptoms</h3>${listMarkup(symptoms, 'No clear symptoms were recorded.')}</div>
      <div><h3>Possible causes</h3>${listMarkup(possibleCauses, 'No possible causes were recorded.')}</div>
      <div><h3>Recommendations</h3>${listMarkup(recommendations, 'No recommendations were recorded.')}</div>
      <div><h3>Prevention tips</h3>${listMarkup(preventionTips, 'No prevention tips were recorded.')}</div>
    </div>
    <h3 class="plant-measurement-heading">Record measurements for this scan</h3>
    <form class="plant-measurement-form" id="measurement-form">
      <label>Leaf count<input name="leaf_count" type="number" min="0" max="1000000" step="1" value="${escapeHtml(scan.leaf_count ?? '')}" inputmode="numeric"></label>
      <label>Plant size · cm<input name="plant_size_cm" type="number" min="0" max="999999.99" step="0.01" value="${escapeHtml(scan.plant_size_cm ?? '')}" inputmode="decimal"></label>
      <label>Plant height · cm<input name="plant_height_cm" type="number" min="0" max="999999.99" step="0.01" value="${escapeHtml(scan.plant_height_cm ?? '')}" inputmode="decimal"></label>
      <p class="plant-measurement-help">Enter a manually counted leaf total. Plant size is the widest canopy span; height runs from the soil line to the highest point. Measure centimeter values with a ruler—photos cannot provide calibrated dimensions. Leave unmeasured values blank.</p>
      <button class="plant-measurement-save" type="submit">Save measurements</button>
      <p class="plant-measurement-feedback" id="measurement-feedback" role="status"></p>
    </form>`
  attachImageFallbacks(selectedScanDetails)
}

function populateComparisonSelects() {
  const previousOlder = olderSelect.value
  const previousNewer = newerSelect.value
  const options = scans.map((scan) => `<option value="${escapeHtml(scan.id)}">${escapeHtml(scanDateOnly(scan.scanned_at))} · ${escapeHtml(scanStatus(scan).text)}</option>`).join('')
  olderSelect.innerHTML = options
  newerSelect.innerHTML = options
  if (scans.length >= 2) {
    const validIds = new Set(scans.map((scan) => scan.id))
    olderSelect.value = validIds.has(previousOlder) && previousOlder !== previousNewer ? previousOlder : scans[1].id
    newerSelect.value = validIds.has(previousNewer) && previousNewer !== olderSelect.value ? previousNewer : scans[0].id
  }
  const canCompare = scans.length >= 2
  olderSelect.disabled = !canCompare
  newerSelect.disabled = !canCompare
  if (canCompare) compareSelectedScans()
  else comparisonResult.innerHTML = '<p class="plant-history-empty">Two scans of this plant are needed for a comparison.</p>'
}

function renderPage() {
  document.title = `${plant.name} Monitoring Details | TanimTrack`
  plantName.setAttribute('data-i18n-ignore', '')
  plantName.textContent = plant.name
  renderLatestScan()
  renderHistory()
  renderScanDetails()
  renderCareChecklist()
  populateComparisonSelects()
  renderCareHistory()
}

function careDate(value) {
  const date = String(value || '').slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? scanDateOnly(`${date}T12:00:00`) : 'Date not recorded'
}

function renderCareHistory() {
  if (!plantCare) {
    plantCareSummary.innerHTML = '<p class="plant-history-empty">Care schedule and history are not available yet.</p>'
    plantCareHistory.replaceChildren()
    return
  }
  const record = plantCare.plants?.[0]
  if (!record) {
    plantCareSummary.innerHTML = '<p class="plant-history-empty">No care records are linked to this plant yet.</p>'
    plantCareHistory.replaceChildren()
    return
  }
  const watering = (plantCare.watering_history || []).map((task) => ({ ...task, care_type: 'Watering' }))
  const fertilizer = (plantCare.care_history || []).map((task) => ({ ...task, care_type: 'Fertilizer' }))
  const pending = [
    ...watering.filter((task) => task.status === 'pending'),
    ...fertilizer.filter((task) => task.status === 'pending'),
  ].sort((a, b) => `${a.scheduled_on} ${a.scheduled_time || ''}`.localeCompare(`${b.scheduled_on} ${b.scheduled_time || ''}`))
  const completed = [
    ...watering.filter((task) => task.status === 'completed'),
    ...fertilizer.filter((task) => task.status === 'completed'),
  ].sort((a, b) => String(b.completed_at || b.scheduled_on).localeCompare(String(a.completed_at || a.scheduled_on)))
  const nextWatering = pending.find((task) => task.care_type === 'Watering')
  const nextFertilizer = pending.find((task) => task.care_type === 'Fertilizer')
  const health = scans[0]?.analysis_result?.health_status || scans[0]?.health_status || 'Not scanned'
  const actualAge = elapsedPlantAge(record.planted_on)
  const ageText = actualAge ? `${actualAge.weeks} weeks, ${actualAge.remainingDays} days` : 'Not recorded'
  const recommendation = record.recommendation
  const recommendationText = recommendation
    ? `${recommendation.decision === 'apply' ? `${recommendation.fertilizer_category.replaceAll('_', ' ')} may be appropriate` : 'No application currently indicated'}: ${recommendation.reason}`
    : record.needs_assessment
      ? 'A new scan or care record is ready for reassessment in the Care Schedule.'
      : 'No AI fertilizer recommendation is available; complete a scan to assess care.'
  plantCareSummary.innerHTML = `<div class="plant-care-summary-grid">
      <p><strong>Latest AI health status</strong><span>${escapeHtml(health)}</span></p>
      <p><strong>Growth stage</strong><span>${escapeHtml(record.growth_stage || 'Not recorded')}</span></p>
      <p><strong>Actual age</strong><span>${escapeHtml(ageText)}</span></p>
      <p><strong>Next watering</strong><span>${escapeHtml(nextWatering ? `${careDate(nextWatering.scheduled_on)}${nextWatering.scheduled_time ? ` · ${nextWatering.scheduled_time}` : ''}` : 'Not scheduled')}</span></p>
      <p><strong>Next fertilizer</strong><span>${escapeHtml(nextFertilizer ? `${careDate(nextFertilizer.scheduled_on)} · ${nextFertilizer.fertilizer_category.replaceAll('_', ' ')}` : 'Not scheduled')}</span></p>
      <p><strong>Pending care tasks</strong><span>${pending.length}</span></p>
    </div><p class="plant-care-recommendation"><strong>AI care recommendation:</strong> ${escapeHtml(recommendationText)}</p>
    <p class="plant-care-caution">Photos do not measure soil moisture. Check soil before watering; possible symptoms are not a confirmed diagnosis. Follow fertilizer product labels.</p>`
  plantCareHistory.innerHTML = completed.length
    ? completed.map((task) => {
      const date = careDate(task.completed_at || task.scheduled_on)
      const detail = task.care_type === 'Watering'
        ? `${task.amount_ml ? `${Number(task.amount_ml).toLocaleString()} mL` : 'Amount not recorded'} · ${task.status}`
        : `${escapeHtml(task.product_name || task.fertilizer_category.replaceAll('_', ' '))}${task.applied_amount ? ` · ${escapeHtml(task.applied_amount)}` : ''}`
      return `<article class="plant-history-row"><span class="plant-history-icon" aria-hidden="true">${task.care_type === 'Watering' ? '💧' : '🪴'}</span><span><strong>${escapeHtml(task.care_type)} · ${escapeHtml(date)}</strong><small>${detail}</small></span></article>`
    }).join('')
    : '<p class="plant-history-empty">No completed watering or fertilizer applications recorded for this plant.</p>'
}

async function loadCareDetails() {
  try {
    const response = await fetch(`/api/care.php?plant_id=${encodeURIComponent(plantId)}`, {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    })
    const result = await response.json()
    if (response.status === 401) throw new Error('Your session has expired. Sign in again to view plant care history.')
    if (!response.ok || result?.success !== true) throw new Error(result?.message || 'Unable to load care history.')
    plantCare = result
    renderCareHistory()
  } catch (error) {
    console.error('Unable to load plant care history:', error)
    plantCare = null
    plantCareSummary.innerHTML = `<p class="plant-history-empty">${escapeHtml(error.message || 'Plant care history is unavailable.')}</p>`
  }
}

function comparisonTrend(earlier, later) {
  const previous = earlier.analysis_result || {}
  const current = later.analysis_result || {}
  const statusRank = (status) => status === 'Healthy' ? 0
    : ['Diseased', 'Pest-Affected', 'Nutrient Deficiency'].includes(status) ? 1
      : null
  const severityRank = { None: 0, Low: 1, Moderate: 2, High: 3 }
  const directions = []
  const beforeStatus = statusRank(previous.health_status || earlier.health_status)
  const afterStatus = statusRank(current.health_status || later.health_status)
  if (beforeStatus === null || afterStatus === null) {
    return { label: 'Insufficient evidence to classify', className: 'is-caution' }
  }
  if (beforeStatus !== null && afterStatus !== null && beforeStatus !== afterStatus) {
    directions.push(beforeStatus > afterStatus ? 'up' : 'down')
  }
  const beforeSeverity = severityRank[previous.severity || earlier.severity]
  const afterSeverity = severityRank[current.severity || later.severity]
  if (beforeSeverity === undefined || afterSeverity === undefined) {
    return { label: 'Insufficient evidence to classify', className: 'is-caution' }
  }
  if (beforeSeverity !== undefined && afterSeverity !== undefined && beforeSeverity !== afterSeverity) {
    directions.push(beforeSeverity > afterSeverity ? 'up' : 'down')
  }
  const beforeIssue = String(previous.detected_issue || earlier.detected_issue || '').trim()
  const afterIssue = String(current.detected_issue || later.detected_issue || '').trim()
  if (beforeIssue && !afterIssue) directions.push('up')
  if (!beforeIssue && afterIssue) directions.push('down')
  if (beforeIssue && afterIssue && beforeIssue.toLowerCase() !== afterIssue.toLowerCase()) {
    return { label: 'Mixed signals · monitor closely', className: 'is-caution' }
  }

  const hasUncertainStatus = [previous.health_status || earlier.health_status, current.health_status || later.health_status].includes('Uncertain')
  if (hasUncertainStatus) return { label: 'Insufficient evidence to classify', className: 'is-caution' }
  for (const field of ['leaf_count', 'plant_size_cm', 'plant_height_cm']) {
    if (earlier[field] == null || later[field] == null) continue
    const difference = Number(later[field]) - Number(earlier[field])
    if (difference > 0) directions.push('up')
    if (difference < 0) directions.push('down')
  }
  const upCount = directions.filter((direction) => direction === 'up').length
  const downCount = directions.filter((direction) => direction === 'down').length
  if (upCount && downCount) return { label: 'Mixed signals · monitor closely', className: 'is-caution' }
  if (upCount) return { label: 'Improving', className: '' }
  if (downCount) return { label: 'Declining', className: 'is-caution' }
  return { label: 'Unchanged', className: '' }
}

function renderComparisonScan(scan, label) {
  const status = scanStatus(scan)
  const measurement = (value, digits = 0) => value == null ? 'Not recorded' : displayMeasurement(value, digits)
  const date = scanDateOnly(scan.scanned_at)
  const size = scan.plant_size_cm == null ? 'Not recorded' : `${measurement(scan.plant_size_cm, 2)} cm`
  const height = scan.plant_height_cm == null ? 'Not recorded' : `${measurement(scan.plant_height_cm, 2)} cm`
  return `<article class="monitoring-compare-card">
    <div class="monitoring-compare-card-heading"><strong aria-label="${escapeHtml(label)}">${escapeHtml(date)}</strong><span class="plant-health-badge ${status.className}">${escapeHtml(status.text)}</span></div>
    <div class="monitoring-compare-image">${scanImageMarkup(scan, 'monitoring-compare-thumb', `${plant.name} ${label.toLowerCase()} scan`)}</div>
    <div class="monitoring-compare-measurements">
      <strong>Leaves: ${escapeHtml(measurement(scan.leaf_count))}</strong>
      <strong>Size: ${escapeHtml(size)}</strong>
      <strong>Height: ${escapeHtml(height)}</strong>
    </div>
  </article>`
}

function compareSelectedScans() {
  const first = scans.find((scan) => scan.id === olderSelect.value)
  const second = scans.find((scan) => scan.id === newerSelect.value)
  if (!first || !second || first.id === second.id) {
    comparisonResult.innerHTML = '<p class="plant-history-empty">Select two different scans for this comparison.</p>'
    return
  }
  const [earlier, later] = new Date(first.scanned_at) <= new Date(second.scanned_at) ? [first, second] : [second, first]
  olderSelect.value = earlier.id
  newerSelect.value = later.id
  const trend = comparisonTrend(earlier, later)
  const trendMessage = trend.label.startsWith('Improving')
    ? 'Your plant is improving!'
    : trend.label.startsWith('Declining')
      ? 'Your plant may be declining.'
      : trend.label === 'Unchanged'
        ? 'Your plant is unchanged.'
        : trend.label
  const trendIcon = trend.label.startsWith('Declining') ? '↘' : trend.label === 'Unchanged' ? '→' : '↗'
  comparisonResult.innerHTML = `<div class="monitoring-compare-cards">${renderComparisonScan(earlier, 'Earlier scan')}<span class="monitoring-compare-arrow" aria-hidden="true">›</span>${renderComparisonScan(later, 'Later scan')}</div><p class="plant-trend ${trend.className}"><span aria-hidden="true">${trendIcon}</span>${escapeHtml(trendMessage)}</p>`
  attachImageFallbacks(comparisonResult)
}

async function loadPlant() {
  if (!scanIdPattern.test(plantId)) {
    showFeedback('A valid plant was not selected. Return to Garden Logs and choose a registered plant.', 'error')
    plantName.textContent = 'Plant not found'
    return
  }
  try {
    const response = await fetch(`/api/plant-monitoring.php?plant_id=${encodeURIComponent(plantId)}`, {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    })
    const result = await response.json()
    if (response.status === 401) throw new Error('Your session has expired. Sign in again to view plant monitoring.')
    if (!response.ok || !result.success || !result.plant || !Array.isArray(result.scans)) {
      throw new Error(result.message || 'Unable to load this plant’s monitoring details.')
    }
    plant = result.plant
    scans = result.scans
    selectedScanId = scans[0]?.id || null
    if (requestedTaskId) {
      if (!scanIdPattern.test(requestedTaskId)) throw new Error('This care reminder is invalid.')
      const taskResponse = await fetch(`/api/plant-care-checklist.php?task_id=${encodeURIComponent(requestedTaskId)}`, {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      })
      const taskResult = await taskResponse.json()
      if (taskResponse.status === 401) throw new Error('Your session has expired. Sign in again to view this care task.')
      if (!taskResponse.ok || taskResult?.success !== true || taskResult.plant_id !== plantId) {
        throw new Error(taskResult?.message || 'This care task is not linked to the selected plant.')
      }
      selectedScanId = taskResult.scan_id
      if (!scans.some((scan) => scan.id === selectedScanId)) {
        throw new Error('The scan for this care task is not available in this plant history.')
      }
      scanDetailsExpanded = true
    } else if (requestedScanId) {
      if (!scanIdPattern.test(requestedScanId) || !scans.some((scan) => scan.id === requestedScanId)) {
        throw new Error('This scan is not available in the selected plant history.')
      }
      selectedScanId = requestedScanId
      scanDetailsExpanded = true
    }
    showFeedback('')
    renderPage()
    if (scanDetailsExpanded) {
      const target = requestedTaskId ? careChecklist : scanDetailsCard
      target.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
    await loadCareDetails()
  } catch (error) {
    console.error('Unable to load plant monitoring:', error)
    plantName.removeAttribute('data-i18n-ignore')
    plantName.textContent = 'Plant monitoring unavailable'
    showFeedback(error.message || 'Unable to load this plant. Please try again.', 'error')
  }
}

function openScanner() {
  if (!plantId) return
  window.location.href = `/dashboard.html?plant_id=${encodeURIComponent(plantId)}`
}

document.querySelector('#scan-again').addEventListener('click', openScanner)
document.querySelector('#scan-again-bottom').addEventListener('click', openScanner)

historyToggle.addEventListener('click', () => {
  historyExpanded = !historyExpanded
  renderHistory()
})

recordMeasurementsButton.addEventListener('click', () => {
  if (!selectedScanId) return
  scanDetailsExpanded = true
  renderScanDetails()
  scanDetailsCard.scrollIntoView({ behavior: 'smooth', block: 'start' })
})

document.querySelector('#close-scan-details').addEventListener('click', () => {
  scanDetailsExpanded = false
  renderScanDetails()
})

historyList.addEventListener('click', (event) => {
  const button = event.target.closest('[data-scan-id]')
  if (!button) return
  selectedScanId = button.dataset.scanId
  scanDetailsExpanded = true
  renderHistory()
  renderLatestScan()
  renderScanDetails()
  renderCareChecklist()
  scanDetailsCard.scrollIntoView({ behavior: 'smooth', block: 'start' })
})

selectedScanDetails.addEventListener('submit', async (event) => {
  const form = event.target.closest('#measurement-form')
  if (!form) return
  event.preventDefault()
  const selected = scans.find((scan) => scan.id === selectedScanId)
  if (!selected) return
  const formData = new FormData(form)
  const parseNumber = (field) => {
    const value = String(formData.get(field) || '').trim()
    return value === '' ? null : Number(value)
  }
  const saveButton = form.querySelector('.plant-measurement-save')
  const formFeedback = form.querySelector('#measurement-feedback')
  saveButton.disabled = true
  saveButton.textContent = 'Saving…'
  formFeedback.textContent = ''
  formFeedback.dataset.kind = ''
  try {
    const response = await fetch('/api/plant-monitoring.php', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        plant_id: plantId,
        scan_id: selected.id,
        leaf_count: parseNumber('leaf_count'),
        plant_size_cm: parseNumber('plant_size_cm'),
        plant_height_cm: parseNumber('plant_height_cm'),
      }),
    })
    const result = await response.json()
    if (response.status === 401) throw new Error('Your session has expired. Sign in again before saving measurements.')
    if (!response.ok || !result.success || !result.scan) throw new Error(result.message || 'Unable to save these measurements.')
    scans = scans.map((scan) => scan.id === result.scan.id ? result.scan : scan)
    renderPage()
    await loadCareDetails()
    const updatedFeedback = document.querySelector('#measurement-feedback')
    if (updatedFeedback) updatedFeedback.textContent = 'Measurements saved for this scan.'
    showFeedback('')
  } catch (error) {
    console.error('Unable to save plant measurements:', error)
    formFeedback.textContent = error.message || 'Unable to save these measurements. Please try again.'
    formFeedback.dataset.kind = 'error'
  } finally {
    if (saveButton.isConnected) {
      saveButton.disabled = false
      saveButton.textContent = 'Save measurements'
    }
  }
})

olderSelect.addEventListener('change', () => {
  if (olderSelect.value === newerSelect.value) {
    newerSelect.value = scans.find((scan) => scan.id !== olderSelect.value)?.id || ''
  }
  compareSelectedScans()
})
newerSelect.addEventListener('change', () => {
  if (newerSelect.value === olderSelect.value) {
    olderSelect.value = scans.find((scan) => scan.id !== newerSelect.value)?.id || ''
  }
  compareSelectedScans()
})

void loadPlant()
