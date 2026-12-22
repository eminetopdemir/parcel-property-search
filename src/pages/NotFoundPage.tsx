import { Link } from 'react-router-dom'
import { EmptyState } from '@/components/States'
import { buttonVariants } from '@/components/ui/button'

export default function NotFoundPage() {
  return (
    <div className="page py-10">
      <h1 className="visually-hidden">Page not found</h1>
      <EmptyState
        title="There is no page at this address"
        action={
          <Link to="/" className={buttonVariants({ variant: 'outline' })}>
            Go to search
          </Link>
        }
      >
        Check the link, or start a new search.
      </EmptyState>
    </div>
  )
}
