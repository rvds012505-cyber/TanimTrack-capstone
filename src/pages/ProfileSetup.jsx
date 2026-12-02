import React from 'react'

export default function ProfileSetup() {
  React.useEffect(() => {
    window.location.replace('/profile-setup.html')
  }, [])

  return <main className="profile-setup-page" role="status">Opening profile setup...</main>
}
