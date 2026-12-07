import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Dialog, Input, Notice, Skeleton } from '@sellerscope/ui'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from './auth'
import './account-controls.css'

const endpoint = '/account/settings'
type Profile = {
  displayName: string | null
  watchEmailEnabled: boolean
  accounts: { provider: string }[]
}

export function AccountProfile() {
  const auth = useAuth()
  const profile = useQuery({
    queryKey: ['account-profile', auth.user?.id],
    queryFn: () => auth.request<Profile>(endpoint),
  })
  if (profile.isPending) return <Skeleton label="Loading profile" />
  if (profile.isError)
    return <Notice kind="alert">{profile.error.message}</Notice>
  return <ProfileForm key={auth.user?.id} profile={profile.data} />
}

function ProfileForm({ profile }: { profile: Profile }) {
  const auth = useAuth()
  const queries = useQueryClient()
  const navigate = useNavigate()
  const [displayName, setName] = useState(profile.displayName ?? '')
  const [watchEmailEnabled, setEmailWatch] = useState(profile.watchEmailEnabled)
  const [deleting, setDeleting] = useState(false)
  const [email, setEmail] = useState('')
  const [confirm, setConfirm] = useState('')
  const save = useMutation({
    mutationFn: () =>
      auth.request(endpoint, {
        method: 'PATCH',
        body: { displayName, watchEmailEnabled },
      }),
    onSuccess: () =>
      queries.invalidateQueries({
        queryKey: ['account-profile', auth.user?.id],
      }),
  })
  const download = useMutation({
    mutationFn: () =>
      auth.request<string>(endpoint + '/export', {
        method: 'POST',
        responseType: 'text',
      }),
    onSuccess: (text) => {
      const url = URL.createObjectURL(
        new Blob([text], { type: 'application/json' }),
      )
      const link = document.createElement('a')
      link.href = url
      link.download = 'kazlytics-account.json'
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    },
  })
  const remove = useMutation({
    mutationFn: () =>
      auth.request(endpoint + '/delete', {
        method: 'POST',
        body: { email, confirm },
      }),
    onSuccess: () => {
      auth.clear()
      queries.clear()
      navigate('/login', { replace: true })
    },
  })
  return (
    <>
      <form
        className="account-form"
        onSubmit={(event) => {
          event.preventDefault()
          save.mutate()
        }}
      >
        <Input
          id="profile-display-name"
          label="Display name"
          value={displayName}
          onChange={(event) => setName(event.target.value)}
          maxLength={80}
        />
        <label>
          <input
            type="checkbox"
            checked={watchEmailEnabled}
            onChange={(event) => setEmailWatch(event.target.checked)}
          />{' '}
          Send competitor watch emails
        </label>
        <div>
          <Button disabled={save.isPending}>Save profile</Button>
        </div>
      </form>
      {save.isSuccess && <Notice>Profile saved.</Notice>}
      {save.isError && <Notice kind="alert">{save.error.message}</Notice>}
      <p>
        {profile.accounts.length
          ? 'Sign-in providers: ' +
            [
              ...new Set(profile.accounts.map((account) => account.provider)),
            ].join(', ')
          : 'Sign-in provider: Email'}
      </p>
      <div className="account-actions">
        <Button
          type="button"
          tone="outline"
          disabled={download.isPending}
          onClick={() => download.mutate()}
        >
          Export account data
        </Button>
        <Button
          type="button"
          tone="quiet"
          onClick={() => {
            remove.reset()
            setEmail('')
            setConfirm('')
            setDeleting(true)
          }}
        >
          Delete account
        </Button>
      </div>
      {download.isError && (
        <Notice kind="alert">{download.error.message}</Notice>
      )}
      <Dialog
        title="Permanently delete account?"
        description="This removes your Kazlytics profile, shops, and workspace history."
        open={deleting}
        onOpenChange={(open) => {
          if (!remove.isPending) setDeleting(open)
        }}
      >
        <form
          className="account-form"
          onSubmit={(event) => {
            event.preventDefault()
            remove.mutate()
          }}
        >
          <Input
            id="deletion-email"
            label="Your account email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
          <Input
            id="deletion-confirmation"
            label="Type DELETE"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            required
          />
          <div className="account-actions">
            <Button
              type="button"
              tone="outline"
              disabled={remove.isPending}
              onClick={() => setDeleting(false)}
            >
              Cancel
            </Button>
            <Button
              disabled={
                remove.isPending ||
                confirm !== 'DELETE' ||
                email.toLowerCase() !== auth.user?.email
              }
            >
              Permanently delete account
            </Button>
          </div>
          {remove.isError && (
            <Notice kind="alert">{remove.error.message}</Notice>
          )}
        </form>
      </Dialog>
    </>
  )
}
