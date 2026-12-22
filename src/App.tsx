import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import { Footer } from '@/components/Footer'
import { PageLoading } from '@/components/States'
import { TopBar } from '@/components/TopBar'
import { missingConfig } from '@/lib/supabase'
import SearchPage from '@/pages/SearchPage'

const ListingPage = lazy(() => import('@/pages/ListingPage'))
const DashboardPage = lazy(() => import('@/pages/DashboardPage'))
const AccountPage = lazy(() => import('@/pages/AccountPage'))
const LoginPage = lazy(() => import('@/pages/LoginPage'))
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage'))

export default function App() {
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="visually-hidden focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-card focus:px-3 focus:py-2">
        Skip to content
      </a>
      <TopBar />
      {missingConfig && (
        <p role="status" className="border-b bg-secondary px-4 py-2 text-sm">
          Supabase is not configured. Copy .env.example to .env.local and add your project URL and anon key.
        </p>
      )}
      <main id="main" className="flex-1">
        <Suspense fallback={<PageLoading />}>
          <Routes>
            <Route path="/" element={<SearchPage />} />
            <Route path="/listing/:id" element={<ListingPage />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/account" element={<AccountPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </main>
      <Footer />
    </div>
  )
}
