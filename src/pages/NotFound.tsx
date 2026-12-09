import { Link } from 'react-router-dom'
import { AppShell } from '../app/shell/AppShell'
import { Empty, PageHead } from '../app/components'
import { PAGES } from '../app/routes'

export function NotFoundPage() {
  return (
    <AppShell crumbs={[{ label: PAGES.notFound.name }]}>
      <PageHead title={PAGES.notFound.name} sub="That page does not exist." />
      <Empty title="Nothing at this address" sub="Check the link, or go back to one of these.">
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
          <Link className="tl-btn" to={PAGES.dashboard.path}>
            {PAGES.dashboard.name}
          </Link>
          <Link className="tl-btn" to={PAGES.cases.path}>
            {PAGES.cases.name}
          </Link>
          <Link className="tl-btn" to={PAGES.help.path}>
            {PAGES.help.name}
          </Link>
        </div>
      </Empty>
    </AppShell>
  )
}
