import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { AdminDashboard } from '@/components/AdminDashboard'
import { NotificationsList, SavedSearches } from '@/components/SavedSearches'
import { EmptyState, PageLoading } from '@/components/States'
import { buttonVariants } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAuth } from '@/hooks/useAuth'

export default function DashboardPage() {
  const { userId, role, loading } = useAuth()

  useEffect(() => {
    document.title = `${role === 'admin' ? 'Admin' : 'Saved searches'} | Parcel`
  }, [role])

  if (loading) return <PageLoading />
  if (!userId) {
    return (
      <div className="page py-10">
        <EmptyState
          title="Sign in to see your saved searches"
          action={
            <Link to="/login?next=/dashboard" className={buttonVariants()}>
              Sign in with email
            </Link>
          }
        >
          Saved searches and alerts belong to your account.
        </EmptyState>
      </div>
    )
  }

  const userTabs = (
    <>
      <TabsContent value="saved">
        <SavedSearches />
      </TabsContent>
      <TabsContent value="alerts">
        <NotificationsList />
      </TabsContent>
    </>
  )

  return (
    <div className="page py-6">
      <h1>{role === 'admin' ? 'Admin' : 'Saved searches'}</h1>
      <Tabs defaultValue={role === 'admin' ? 'sync' : 'saved'} className="mt-4">
        <TabsList aria-label="Dashboard sections">
          {role === 'admin' && <TabsTrigger value="sync">Sync and usage</TabsTrigger>}
          <TabsTrigger value="saved">{role === 'admin' ? 'My saved searches' : 'Searches'}</TabsTrigger>
          <TabsTrigger value="alerts">Notifications</TabsTrigger>
        </TabsList>
        {role === 'admin' && (
          <TabsContent value="sync">
            <AdminDashboard />
          </TabsContent>
        )}
        {userTabs}
      </Tabs>
    </div>
  )
}
