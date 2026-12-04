(() => {
  'use strict'

  const projectBaseUrl = new URL('/', window.location.origin)
  const profileUrl = new URL('api/profile.php', projectBaseUrl)
  const profilePhoneUrl = new URL('api/profile-phone.php', projectBaseUrl)
  const plantsUrl = new URL('api/plants.php', projectBaseUrl)
  const loginUrl = new URL('index.html#signin', projectBaseUrl)
  const greeting = document.querySelector('.welcome .eyebrow')
  const greetingName = document.querySelector('.welcome h1')
  const profileName = document.querySelector('#profile-screen .profile-head h1')
  const profileDetails = document.querySelector('#profile-screen .profile-location')
  const profileMembership = document.querySelector('#profile-screen .profile-membership')
  const pictureFeedback = document.querySelector('#profile-picture-feedback')
  const avatar = document.querySelector('header .avatar')
  const profileAvatar = document.querySelector('#profile-screen .profile-avatar')
  const communityAvatar = document.querySelector('.community-avatar')
  const profilePicturePattern = /^(?:uploads\/profile|profile-pictures\/users\/\d+)\/[a-f0-9]{32}\.(?:jpg|png|webp)$/i
  const barangays = [
    'Bagbaguin', 'Balasing', 'Buenavista', 'Bulac', 'Camangyanan', 'Catmon',
    'Caypombo', 'Caysio', 'Guyong', 'Lalakhan', 'Mag-asawang Sapa',
    'Mahabang Parang', 'Manggahan', 'Parada', 'Poblacion', 'Pulong Buhangin',
    'San Gabriel', 'San Jose Patag', 'San Vicente', 'Silangan', 'Sta. Clara',
    'Sta. Cruz', 'Tabing Bakod', 'Tumana',
  ]
  const pictureInput = document.createElement('input')
  pictureInput.type = 'file'
  pictureInput.accept = 'image/jpeg,image/png,image/webp'
  pictureInput.hidden = true
  pictureInput.setAttribute('aria-label', 'Choose a profile picture')
  document.body.append(pictureInput)
  let uploadingPicture = false
  let profileData = null
  let feedbackTimer = null

  function setGreeting() {
    const hour = new Date().getHours()
    const timeOfDay = hour >= 5 && hour < 12
      ? 'morning'
      : hour >= 12 && hour < 18
        ? 'afternoon'
        : 'evening'
    greeting.textContent = `Good ${timeOfDay},`
  }

  function initialsFor(fullName) {
    return fullName
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map(part => part[0])
      .join('')
      .toUpperCase()
  }

  function setAvatar(element, initials, path) {
    if (!profilePicturePattern.test(path || '')) {
      element.textContent = initials
      return
    }

    const source = path.startsWith('profile-pictures/') ? 'api/profile-picture.php' : path
    const imageUrl = new URL(source, projectBaseUrl)
    imageUrl.searchParams.set('v', Date.now().toString())
    const image = document.createElement('img')
    image.className = 'profile-avatar-image'
    image.alt = 'Profile picture'
    image.src = imageUrl.href
    image.addEventListener('error', () => {
      if (image.isConnected && element.contains(image)) element.textContent = initials
    }, { once: true })
    element.replaceChildren(image)
  }

  function showPictureFeedback(message, isError = false) {
    window.clearTimeout(feedbackTimer)
    pictureFeedback.textContent = message
    pictureFeedback.dataset.kind = isError ? 'error' : 'success'
    pictureFeedback.setAttribute('role', isError ? 'alert' : 'status')
    feedbackTimer = window.setTimeout(() => {
      pictureFeedback.textContent = ''
      delete pictureFeedback.dataset.kind
      pictureFeedback.style.removeProperty('color')
      pictureFeedback.setAttribute('role', 'status')
    }, 4000)
  }

  function setUserAvatars(initials, path) {
    setAvatar(avatar, initials, path)
    setAvatar(profileAvatar, initials, path)
    setAvatar(communityAvatar, initials, path)
    document.querySelectorAll('.screen-avatar').forEach(element => setAvatar(element, initials, path))
  }

  function registrationYear(createdAt) {
    if (typeof createdAt !== 'string') return null
    const match = /^(\d{4})-(\d{2})-(\d{2})(?:[ T].*)?$/.exec(createdAt)
    if (!match) return null
    const date = new Date(`${match[1]}-${match[2]}-${match[3]}T00:00:00Z`)
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== `${match[1]}-${match[2]}-${match[3]}`) {
      return null
    }
    return match[1]
  }

  function showUnavailable(message) {
    greetingName.removeAttribute('data-i18n-ignore')
    profileName.removeAttribute('data-i18n-ignore')
    greetingName.textContent = 'Account unavailable'
    profileName.textContent = 'Account unavailable'
    profileDetails.textContent = message
    profileDetails.removeAttribute('data-i18n-ignore')
    profileMembership.textContent = ''
    profileMembership.hidden = true
    pictureFeedback.textContent = ''
    setUserAvatars('?', null)
    document.querySelectorAll('[id^="profile-info-"]').forEach((element) => {
      element.removeAttribute('data-i18n-ignore')
      element.textContent = 'Not available'
    })
  }

  function setProfileField(id, value, fallback = 'Not provided') {
    const element = document.getElementById(id)
    const userContent = [
      'profile-info-full-name',
      'profile-info-email',
      'profile-info-phone',
      'profile-info-location',
      'profile-info-plants',
    ].includes(id)
    if (userContent && typeof value === 'string' && value.trim()) {
      element?.setAttribute('data-i18n-ignore', '')
    } else {
      element?.removeAttribute('data-i18n-ignore')
    }
    if (element) element.textContent = typeof value === 'string' && value.trim() ? value : fallback
  }

  function renderProfileInformation(profile) {
    const preferences = profile.notification_preferences || {}
    const plants = Array.isArray(profile.plants)
      ? profile.plants.filter(plant => typeof plant === 'string' && plant.trim())
      : []
    setProfileField('profile-info-full-name', profile.full_name)
    setProfileField('profile-info-email', profile.email)
    setProfileField('profile-info-phone', profile.mobile_number)
    setProfileField('profile-info-picture', profile.profile_picture ? 'Uploaded' : 'Not set')
    setProfileField('profile-info-age', profile.age === null || profile.age === undefined ? '' : String(profile.age))
    setProfileField('profile-info-gender', profile.gender)
    setProfileField('profile-info-location', profile.location)
    setProfileField('profile-info-plants', plants.length
      ? plants.join(', ')
      : '', 'No registered plants')
    setProfileField('profile-info-plant-count', String(plants.length))
    setProfileField('profile-info-weather-notifications', preferences.daily_weather_notifications ? 'On' : 'Off')
    setProfileField('profile-info-weather-sms', preferences.daily_weather_sms ? 'On' : 'Off')
    const languageSelect = document.getElementById('profile-language-select')
    if (languageSelect) {
      languageSelect.value = profile.preferred_language === 'English' ? 'English' : 'Filipino'
    }
    const weatherNotifications = document.getElementById('daily-weather-notifications')
    if (weatherNotifications) weatherNotifications.checked = preferences.daily_weather_notifications === true
    const weatherSms = document.getElementById('daily-weather-sms')
    const weatherSmsHelp = document.getElementById('daily-weather-sms-help')
    if (weatherSms) {
      weatherSms.checked = preferences.daily_weather_sms === true
      weatherSms.disabled = profile.sms_notifications_available !== true && !weatherSms.checked
    }
    if (weatherSmsHelp) {
      weatherSmsHelp.textContent = profile.sms_notifications_available === true
        ? 'TextBee sends updates only with your opt-in.'
        : 'SMS requires a configured TextBee gateway and a valid phone number.'
    }
  }

  function renderProfileSummary(profile) {
    const fullName = typeof profile.full_name === 'string' ? profile.full_name.trim() : ''
    if (!fullName) return
    const initials = initialsFor(fullName) || '?'
    const location = typeof profile.location === 'string' ? profile.location.trim() : ''
    greetingName.setAttribute('data-i18n-ignore', '')
    profileName.setAttribute('data-i18n-ignore', '')
    greetingName.replaceChildren(document.createTextNode(`${fullName} `), greetingName.querySelector('.wave'))
    profileName.textContent = fullName
    setUserAvatars(initials, profile.profile_picture)
    const locationText = location || 'Location not set'
    if (location) profileDetails.setAttribute('data-i18n-ignore', '')
    else profileDetails.removeAttribute('data-i18n-ignore')
    profileDetails.textContent = locationText
    const year = registrationYear(profile.created_at)
    profileMembership.textContent = year ? `Member since ${year}` : ''
    profileMembership.hidden = !year
  }

  async function updateProfile(changes) {
    const response = await fetch(profileUrl, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(changes),
    })
    const result = await response.json()
    if (response.status === 401) {
      window.location.replace(loginUrl)
      throw new Error('Your session has expired. Sign in again to update your profile.')
    }
    if (!response.ok || result?.success !== true || !result.profile) {
      throw new Error(result?.message || 'Unable to save your profile information.')
    }
    profileData = result.profile
    renderProfileSummary(profileData)
    renderProfileInformation(profileData)
    window.dispatchEvent(new CustomEvent('tanodbukid:profile-updated', { detail: profileData }))
    return profileData
  }

  async function requestPhoneChange(payload) {
    const response = await fetch(profilePhoneUrl, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    let result
    try {
      result = await response.json()
    } catch {
      throw new Error('The phone verification response was invalid.')
    }
    if (response.status === 401) {
      window.location.replace(loginUrl)
      throw new Error('Your session has expired. Sign in again to update your phone number.')
    }
    if (!response.ok || result?.success !== true) {
      throw new Error(result?.message || 'Unable to update your phone number. Please try again.')
    }
    if (typeof result.mobile_number === 'string' && profileData) {
      profileData.mobile_number = result.mobile_number
      renderProfileInformation(profileData)
      window.dispatchEvent(new CustomEvent('tanodbukid:profile-updated', { detail: profileData }))
    }
    return result
  }

  window.TanimTrackProfile = {
    getProfile: () => profileData,
    reloadProfile,
    updateProfile,
    requestPhoneChange,
    openPicturePicker,
    barangays,
  }

  function openPicturePicker() {
    if (uploadingPicture) return
    pictureInput.click()
  }

  async function uploadProfilePicture() {
    const file = pictureInput.files && pictureInput.files[0]
    pictureInput.value = ''
    if (!file || uploadingPicture) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 4 * 1024 * 1024) {
      showPictureFeedback('Choose a JPG, PNG, or WebP image no larger than 4 MB.', true)
      return
    }

    uploadingPicture = true
    pictureInput.disabled = true
    const formData = new FormData()
    formData.append('profile_picture', file)
    try {
      const response = await fetch(profileUrl, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
        body: formData,
      })
      const result = await response.json()
      if (response.status === 401) {
        window.location.replace(loginUrl)
        return
      }
      if (!response.ok || !result.success || !profilePicturePattern.test(result.profile_picture || '')) {
        throw new Error(result.message || 'Unable to upload the profile picture.')
      }
      const initials = initialsFor(profileData?.full_name || profileName.textContent) || '?'
      setUserAvatars(initials, result.profile_picture)
      if (profileData) {
        profileData.profile_picture = result.profile_picture
        renderProfileInformation(profileData)
      }
      showPictureFeedback('Profile picture updated successfully.')
    } catch (error) {
      console.error('Unable to update the profile picture:', error)
      showPictureFeedback(error.message || 'Unable to upload the profile picture. Please try again.', true)
    } finally {
      uploadingPicture = false
      pictureInput.disabled = false
    }
  }

  profileAvatar.setAttribute('role', 'button')
  profileAvatar.setAttribute('tabindex', '0')
  profileAvatar.setAttribute('aria-label', 'Change profile picture')
  profileAvatar.addEventListener('click', openPicturePicker)
  profileAvatar.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      openPicturePicker()
    }
  })
  document.getElementById('profile-picture-edit-button')?.addEventListener('click', openPicturePicker)
  pictureInput.addEventListener('change', uploadProfilePicture)

  async function loadProfile() {
    setGreeting()

    try {
      await reloadProfile()
    } catch (error) {
      console.error('Unable to load the signed-in user profile:', error)
      showUnavailable('Unable to load account information.')
    }
  }

  async function reloadProfile() {
    const response = await fetch(profileUrl, {
      method: 'GET',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    })
    const result = await response.json()

    if (response.status === 401) {
      window.location.replace(loginUrl)
      throw new Error('Your session has expired. Sign in again to view your profile.')
    }
    if (!response.ok || !result.success || !result.profile) {
      throw new Error(result.message || 'Unable to load your account information.')
    }
    if (typeof result.profile.full_name !== 'string' || !result.profile.full_name.trim()) {
      throw new Error('Your account does not have a valid name.')
    }

    profileData = result.profile
    renderProfileSummary(profileData)
    renderProfileInformation(profileData)
    window.TanimTrackI18n?.applyAccountPreference(profileData.preferred_language)
    return profileData
  }

  async function refreshRegisteredPlants() {
    const response = await fetch(plantsUrl, {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    })
    const result = await response.json()
    if (response.status === 401) {
      window.location.replace(loginUrl)
      return
    }
    if (!response.ok || !result.success || !Array.isArray(result.plants)) {
      throw new Error(result.message || 'Unable to refresh your registered plants.')
    }
    if (!profileData) return

    profileData.plants = result.plants
      .map(plant => typeof plant?.name === 'string' ? plant.name.trim() : '')
      .filter(Boolean)
    renderProfileInformation(profileData)
    const feedback = document.getElementById('profile-data-feedback')
    if (feedback) {
      feedback.textContent = ''
      delete feedback.dataset.kind
    }
  }

  window.addEventListener('tanodbukid:plants-changed', () => {
    void refreshRegisteredPlants().catch(error => {
      console.error('Unable to refresh profile plant information:', error)
      const feedback = document.getElementById('profile-data-feedback')
      if (feedback) {
        feedback.textContent = error.message || 'Unable to refresh your registered plants.'
        feedback.dataset.kind = 'error'
      }
    })
  })

  loadProfile()
})()
