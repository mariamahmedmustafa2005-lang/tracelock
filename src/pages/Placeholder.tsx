import { useState } from 'react'
import { Empty, Field, Modal, PageHead, StatusBadge, Table, useToast, type Column } from '../app/components'
import type { PageDef } from '../app/routes'
import { MOCK_CASES, type MockCase } from '../mock/data'

const columns: Column<MockCase>[] = [
  { key: 'reference', label: 'Case' },
  { key: 'title', label: 'Title' },
  { key: 'status', label: 'Status', render: (row) => <StatusBadge tone="info">{row.status}</StatusBadge> },
  { key: 'priority', label: 'Priority' },
  { key: 'lead', label: 'Lead' },
  { key: 'updatedAt', label: 'Updated' },
]

/**
 * Every route gets one of these to start with, so the shell, the fixed title and
 * the route already work before anybody writes the real page.
 *
 * Replace the body of this component with the real page for your module.
 */
export function PlaceholderPage({ page, showMockTable = false }: { page: PageDef; showMockTable?: boolean }) {
  const toast = useToast()
  const [modalOpen, setModalOpen] = useState(false)

  return (
    <>
      <PageHead title={page.name} sub={`Placeholder page for ${page.name}. The name and the route are already fixed.`}>
        <button type="button" className="tl-btn" onClick={() => setModalOpen(true)}>
          Open a modal
        </button>
        <button
          type="button"
          className="tl-btn primary"
          onClick={() => toast.show('This is a toast. Use it for saved and errors.', 'success')}
        >
          Show a toast
        </button>
      </PageHead>

      <div className="tl-grid cols-2" style={{ marginBottom: 12 }}>
        <section className="tl-card">
          <h2 className="tl-card-title">This page is not built yet</h2>
          <p className="tl-card-sub">
            Route <span className="tl-mono">{page.path}</span> · permission needed:{' '}
            <span className="tl-mono">{page.permission ?? 'none, signed in only'}</span>
          </p>
          <Empty
            title="Nothing to show here yet"
            sub="Build the real screen in src/pages, then point this route at it in src/App.tsx. Keep the page name from src/app/routes.ts."
          />
        </section>

        <section className="tl-card">
          <h2 className="tl-card-title">The shared parts, working</h2>
          <p className="tl-card-sub">Use these instead of writing your own. They already follow the theme.</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
            <StatusBadge tone="success">Analyzed</StatusBadge>
            <StatusBadge tone="warn">Processing</StatusBadge>
            <StatusBadge tone="danger">Integrity flag</StatusBadge>
            <StatusBadge tone="info">Open</StatusBadge>
            <StatusBadge>Closed</StatusBadge>
          </div>
          <p className="tl-small tl-muted" style={{ margin: 0 }}>
            A badge always carries a word, never colour alone. StatusBadge, Table, Modal, Toast, Empty, Pager, Tabs,
            Field and PageHead all live in src/app/components.
          </p>
        </section>
      </div>

      {showMockTable ? (
        <section className="tl-card">
          <h2 className="tl-card-title">Recent cases</h2>
          <p className="tl-card-sub">Mock data from src/mock/data.ts. Not real records.</p>
          <Table columns={columns} rows={MOCK_CASES} getKey={(row) => row.reference} />
        </section>
      ) : null}

      <Modal
        open={modalOpen}
        title="An example modal"
        onClose={() => setModalOpen(false)}
        footer={
          <>
            <button type="button" className="tl-btn" onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="tl-btn primary"
              onClick={() => {
                setModalOpen(false)
                toast.show('Saved. Nothing was really saved, this is a demo.', 'success')
              }}
            >
              Save
            </button>
          </>
        }
      >
        <Field label="Title" hint="Every form field uses Field, so the labels look the same everywhere.">
          <input className="tl-input" placeholder="Short name for the investigation" />
        </Field>
        <p className="tl-small tl-muted">Press Escape or click outside to close.</p>
      </Modal>
    </>
  )
}
