(() => {
  'use strict'

  const signOutRow = document.querySelector('#profile-screen .profile-row.signout')
  if (!signOutRow) return

  signOutRow.addEventListener('click', async (event) => {
    event.preventDefault()
    event.stopImmediatePropagation()

    if (!window.confirm('Sign out of TanimTrack?')) return

    try {
      await window.TanimTrackLogout()
      window.location.assign(new URL('/index.html#signin', window.location.origin))
    } catch {
      window.alert('Unable to sign out right now. Check that the PHP server is running and try again.')
    }
  }, true)
})()
