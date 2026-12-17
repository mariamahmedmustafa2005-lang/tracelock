/**
 * PACK 06 page: Relationship Map (/map).
 *
 * Who and what is connected on one case: the case itself, the people on it, the
 * evidence files, the accounts that appear in the logs, the addresses they came
 * from and the indicators raised. Built from the records the app already has
 * (pack 02's cases, members and evidence; pack 05's log events and alerts), so
 * demo mode shows a real graph with no database.
 *
 * Every node is clickable: the panel under the map lists what it is and who it
 * is connected to.
 */

import { useEffect, useMemo, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { Empty, PageHead, StatusBadge } from '../app/components'
import { PAGES } from '../app/routes'
import { useMe } from '../app/auth/useMe'
import { AppShell } from '../app/shell/AppShell'
import { loadGraph, type CaseGraph, type GraphNode, type NodeKind } from '../app/api/pack06'
import { nodeKindLabel } from '../mock/pack06'
import { CaseSelect, useCaseChoice } from './pack05Shared'

const WIDTH = 1200
const MIN_HEIGHT = 720
const BOX_W = 176
const BOX_H = 44

const TONE: Record<NodeKind, string> = {
  case: 'var(--tl-blue)',
  person: '#7c9cff',
  evidence: '#5fd0a0',
  account: '#e0b155',
  address: '#c084fc',
  alert: '#ff7a7a',
  device: '#94a3b8',
}

const COLUMNS: Record<string, { x: number; y0: number; gap: number }> = {
  alert: { x: 300, y0: 36, gap: 54 },
  person: { x: 150, y0: 130, gap: 66 },
  evidence: { x: 1050, y0: 130, gap: 66 },
  account: { x: 380, y0: 520, gap: 62 },
  address: { x: 830, y0: 520, gap: 62 },
  device: { x: 600, y0: 650, gap: 62 },
}

function layout(graph: CaseGraph): Record<string, { x: number; y: number }> {
  const positions: Record<string, { x: number; y: number }> = {}
  const counters: Record<string, number> = {}

  for (const node of graph.nodes) {
    if (node.kind === 'case') {
      positions[node.id] = { x: WIDTH / 2, y: 300 }
      continue
    }
    const column = COLUMNS[node.kind] ?? COLUMNS.account
    const index = counters[node.kind] ?? 0
    counters[node.kind] = index + 1
    positions[node.id] = { x: column.x, y: column.y0 + index * column.gap }
  }

  return positions
}

function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value
}

function MapPage() {
  const choice = useCaseChoice()
  const [graph, setGraph] = useState<CaseGraph | null>(null)
  const [live, setLive] = useState(true)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    setBusy(true)
    loadGraph(choice.caseRef)
      .then((answer) => {
        if (!alive) return
        setGraph(answer.data)
        setLive(answer.live)
        setSelectedId(answer.data.nodes[0]?.id ?? null)
      })
      .catch(() => {
        if (alive) setGraph(null)
      })
      .finally(() => {
        if (alive) setBusy(false)
      })
    return () => {
      alive = false
    }
  }, [choice.caseRef])

  const positions = useMemo(() => (graph ? layout(graph) : {}), [graph])

  // The columns grow with the number of records, so the canvas does too: a case
  // with nine accounts must not have its last rows clipped off the bottom.
  const height = useMemo(() => {
    const ys = Object.values(positions).map((point) => point.y)
    return Math.max(MIN_HEIGHT, (ys.length > 0 ? Math.max(...ys) : 0) + 90)
  }, [positions])

  const selected: GraphNode | null = graph?.nodes.find((node) => node.id === selectedId) ?? null

  const neighbours = useMemo(() => {
    if (!graph || !selected) return []
    return graph.edges
      .filter((edge) => edge.from === selected.id || edge.to === selected.id)
      .map((edge) => {
        const otherId = edge.from === selected.id ? edge.to : edge.from
        const other = graph.nodes.find((node) => node.id === otherId)
        return other ? { node: other, label: edge.label, direction: edge.from === selected.id ? 'out' : 'in' } : null
      })
      .filter((row): row is { node: GraphNode; label: string; direction: string } => row !== null)
  }, [graph, selected])

  const counts = useMemo(() => {
    const tally: Record<string, number> = {}
    for (const node of graph?.nodes ?? []) tally[node.kind] = (tally[node.kind] ?? 0) + 1
    return tally
  }, [graph])

  return (
    <>
      <PageHead title={PAGES.map.name} sub="People, accounts, addresses and evidence on one case, and what links them">
        <CaseSelect choice={choice} />
      </PageHead>

      {!live && !busy ? (
        <p className="tl-hint">
          <StatusBadge tone="warn">Demo records</StatusBadge> The server is not answering, so this graph is built from
          the demo case records.
        </p>
      ) : null}

      {!graph ? (
        <Empty title="Nothing to map yet" sub={busy ? 'Building the graph…' : 'This case has no records to draw.'} />
      ) : (
        <>
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 10 }}>
            {(Object.keys(counts) as NodeKind[]).map((kind) => (
              <span key={kind} className="tl-small tl-muted">
                <span
                  style={{
                    display: 'inline-block',
                    width: 10,
                    height: 10,
                    borderRadius: 999,
                    background: TONE[kind],
                    marginRight: 6,
                  }}
                />
                {nodeKindLabel(kind)} · {counts[kind]}
              </span>
            ))}
          </div>

          <div className="tl-card" style={{ padding: 0, overflow: 'hidden' }}>
            <svg viewBox={`0 0 ${WIDTH} ${height}`} role="img" aria-label={`Relationship map for ${graph.caseRef}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
              <rect x={0} y={0} width={WIDTH} height={height} fill="transparent" />
              {graph.edges.map((edge) => {
                const from = positions[edge.from]
                const to = positions[edge.to]
                if (!from || !to) return null
                const active = selectedId === edge.from || selectedId === edge.to
                return (
                  <line
                    key={edge.id}
                    x1={from.x}
                    y1={from.y}
                    x2={to.x}
                    y2={to.y}
                    stroke={active ? 'var(--tl-blue)' : 'var(--tl-border)'}
                    strokeWidth={active ? 2 : 1.2}
                    opacity={active ? 1 : 0.65}
                  />
                )
              })}

              {graph.nodes.map((node) => {
                const point = positions[node.id]
                if (!point) return null
                const active = node.id === selectedId
                return (
                  <g
                    key={node.id}
                    transform={`translate(${point.x - BOX_W / 2}, ${point.y - BOX_H / 2})`}
                    onClick={() => setSelectedId(node.id)}
                    style={{ cursor: 'pointer' }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') setSelectedId(node.id)
                    }}
                  >
                    <rect
                      width={BOX_W}
                      height={BOX_H}
                      rx={10}
                      fill={active ? 'var(--tl-surface-2, #1e293b)' : 'var(--tl-surface)'}
                      stroke={active ? TONE[node.kind] : 'var(--tl-border)'}
                      strokeWidth={active ? 2 : 1}
                    />
                    <rect width={4} height={BOX_H} rx={2} fill={TONE[node.kind]} />
                    <text x={12} y={18} fontSize={11} fill="var(--tl-muted)">
                      {nodeKindLabel(node.kind)}
                    </text>
                    <text x={12} y={33} fontSize={12.5} fill="var(--tl-text)">
                      {truncate(node.label, 24)}
                    </text>
                  </g>
                )
              })}
            </svg>
          </div>

          <div className="tl-card" style={{ marginTop: 12 }}>
            {selected ? (
              <>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <strong>{selected.label}</strong>
                  <StatusBadge tone="neutral">{nodeKindLabel(selected.kind)}</StatusBadge>
                </div>
                <p className="tl-card-sub">{selected.detail}</p>
                <p className="tl-small tl-muted" style={{ marginBottom: 6 }}>
                  {neighbours.length === 0 ? 'Nothing is linked to it yet.' : `${neighbours.length} link${neighbours.length === 1 ? '' : 's'}`}
                </p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {neighbours.map((row) => (
                    <button key={`${row.node.id}-${row.label}`} className="tl-btn small" onClick={() => setSelectedId(row.node.id)}>
                      {row.direction === 'out' ? '→' : '←'} {row.node.label} ({row.label})
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <p className="tl-small tl-muted">Pick a node to see what it is and what it connects to.</p>
            )}
          </div>
        </>
      )}
    </>
  )
}

export function MapRoute() {
  const { user, can } = useMe()

  if (!user) return <Navigate to={PAGES.login.path} replace />

  return (
    <AppShell crumbs={[{ label: PAGES.map.name }]}>
      {can(PAGES.map.permission ?? 'case.read') ? (
        <MapPage />
      ) : (
        <Empty title="You need another permission" sub={`This page needs ${PAGES.map.permission}.`} />
      )}
    </AppShell>
  )
}
