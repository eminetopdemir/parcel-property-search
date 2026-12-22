import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { useAuth } from '@/hooks/useAuth'
import { ApiError, createSavedSearch, NewSavedSearch } from '@/lib/api'
import { describeFilters, type SearchFilters } from '@/lib/filters'

export function SaveSearchButton({ filters }: { filters: SearchFilters }) {
  const { userId } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [open, setOpen] = useState(false)

  if (!userId) {
    return (
      <Button
        type="button"
        variant="outline"
        onClick={() => navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`)}
      >
        Save search
      </Button>
    )
  }

  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        Save search
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        {open && <SaveForm filters={filters} onDone={() => setOpen(false)} />}
      </Dialog>
    </>
  )
}

function SaveForm({ filters, onDone }: { filters: SearchFilters; onDone: () => void }) {
  const qc = useQueryClient()
  const [name, setName] = useState(() => describeFilters(filters))
  const [notify, setNotify] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [limitHit, setLimitHit] = useState(false)

  const save = useMutation({
    mutationFn: () => createSavedSearch({ name, filters: { ...filters }, notify }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['saved-searches'] })
      toast.success('Search saved', { description: notify ? 'You will be notified about new matches.' : undefined })
      onDone()
    },
    onError: (e) => {
      setError(e instanceof ApiError ? e.message : 'The search could not be saved. Try again.')
      setLimitHit(e instanceof ApiError && e.message.startsWith('The free plan'))
    },
  })

  return (
    <DialogContent>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          const v = NewSavedSearch.safeParse({ name, filters, notify })
          if (!v.success) {
            setError(v.error.issues[0]?.message ?? 'Check the name')
            return
          }
          setError(null)
          save.mutate()
        }}
        className="space-y-5"
      >
        <DialogHeader>
          <DialogTitle>Save this search</DialogTitle>
          <DialogDescription>Find it again under Saved searches, and get notified when listings match.</DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="saved-name">Name</Label>
          <Input
            id="saved-name"
            name="name"
            autoComplete="off"
            value={name}
            maxLength={80}
            aria-invalid={Boolean(error) && !limitHit}
            aria-describedby="saved-error"
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <Label className="flex items-center justify-between gap-4 font-normal">
          <span>
            <span className="block font-medium">Notify me</span>
            <span className="block text-sm text-muted-foreground">New listings and price drops, checked every 15 minutes.</span>
          </span>
          <Switch checked={notify} onCheckedChange={setNotify} />
        </Label>
        <p id="saved-error" role="alert" className="min-h-5 text-sm text-destructive">
          {error}{' '}
          {limitHit && (
            <Link to="/account" className="underline" onClick={onDone}>
              See the Pro plan
            </Link>
          )}
        </p>
        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? 'Saving' : 'Save search'}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  )
}
