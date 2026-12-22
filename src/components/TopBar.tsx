import { MenuIcon } from 'lucide-react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { NotificationsBell } from '@/components/NotificationsBell'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useAuth } from '@/hooks/useAuth'
import { cn } from '@/lib/utils'

const navClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'rounded-lg px-3 py-2 text-sm transition-colors hover:bg-secondary',
    isActive ? 'bg-secondary text-foreground' : 'text-muted-foreground',
  )

export function TopBar() {
  const { userId, email, role, plan, signOut } = useAuth()
  const navigate = useNavigate()

  return (
    <header className="sticky top-0 z-[300] border-b bg-background/95 backdrop-blur-sm">
      <div className="page flex h-14 items-center gap-2">
        <Link to="/" aria-label="Parcel home" className="mr-3 rounded-lg font-heading text-lg font-bold tracking-tight">
          Parcel
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-1 sm:flex">
          <NavLink to="/" end className={navClass}>
            Search
          </NavLink>
          <NavLink to="/dashboard" className={navClass}>
            {role === 'admin' ? 'Admin' : 'Saved searches'}
          </NavLink>
        </nav>

        <div className="ml-auto flex items-center gap-1">
          {userId && <NotificationsBell />}
          {userId ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<Button type="button" variant="ghost" className="px-2.5" aria-label="Account menu" />}
              >
                <MenuIcon className="sm:hidden" aria-hidden />
                <span className="hidden max-w-40 truncate sm:inline">{email}</span>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-56">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>
                    <span className="block truncate">{email}</span>
                    <span className="block text-muted-foreground">
                      {role === 'admin' ? 'Admin' : 'Member'}, {plan === 'pro' ? 'Pro plan' : 'Free plan'}
                    </span>
                  </DropdownMenuLabel>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuItem className="sm:hidden" onClick={() => navigate('/')}>
                    Search
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => navigate('/dashboard')}>
                    {role === 'admin' ? 'Admin dashboard' : 'Saved searches'}
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => navigate('/account')}>Account and plan</DropdownMenuItem>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={async () => {
                    await signOut()
                    navigate('/')
                  }}
                >
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Link to="/login" className={buttonVariants({ variant: 'outline' })}>
              Sign in
            </Link>
          )}
        </div>
      </div>
    </header>
  )
}
