import React, { useEffect, useState } from 'react';
import { PageHead, Table, StatusBadge, Empty, Pager } from '../../components/kit';
import { apiClient } from '../../lib/apiClient';
import { can } from '../../lib/permissions';
import { ImportPanelModal } from './ImportPanelModal';
import { EventDetailModal } from './EventDetailModal';
import { LogEvent, LogSummary, AlertIndicator } from './types';

export const LogAnalysisPage: React.FC = () => {
  const [caseRef] = useState('TRC-2026-014');
  const [summary, setSummary] = useState<LogSummary | null>(null);
  const [events, setEvents] = useState<LogEvent[]>([]);
  const [alerts, setAlerts] = useState<AlertIndicator[]>([]);
  const [selectedEvent, setSelectedEvent] = useState<LogEvent | null>(null);
  const [showImport, setShowImport] = useState(false);

  const [q, setQ] = useState('');
  const [user, setUser] = useState('');
  const [ip, setIp] = useState('');
  const [eventType, setEventType] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState('-eventTime');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);

  const loadData = async () => {
    const [sumRes, evRes, alRes] = await Promise.all([
      apiClient.get(`/api/logs/summary?caseRef=${caseRef}`),
      apiClient.get(
        `/api/logs/events?caseRef=${caseRef}&q=${q}&user=${user}&ip=${ip}&event=${eventType}&status=${status}&sort=${sort}&page=${page}`
      ),
      apiClient.get(`/api/alerts?caseRef=${caseRef}`),
    ]);
    setSummary(sumRes.data);
    setEvents(evRes.data);
    setTotal(evRes.meta?.total || 0);
    setAlerts(alRes.data);
  };

  useEffect(() => {
    const timer = setTimeout(loadData, 300);
    return () => clearTimeout(timer);
  }, [caseRef, q, user, ip, eventType, status, sort, page]);

  const resetFilters = () => {
    setQ(''); setUser(''); setIp(''); setEventType(''); setStatus(''); setSort('-eventTime'); setPage(1);
  };

  return (
    <div style={{ color: 'var(--tl-text)', fontFamily: 'Inter, sans-serif' }}>
      <PageHead
        title="Log Analysis"
        subtitle="Imported log records, counts, and rule-flagged indicators"
        actions={
          can('logs.import') && (
            <button onClick={() => setShowImport(true)} style={{ background: 'var(--tl-blue)', color: '#fff', padding: '8px 14px', borderRadius: 8 }}>
              Import
            </button>
          )
        }
      />

      {summary && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 12, marginBottom: 20 }}>
          {[
            ['Total events', summary.totalEvents],
            ['Parsed rows', `${summary.parsedRows} / ${summary.rejectedRows} rej`],
            ['Successful logins', summary.successfulLogins],
            ['Failed logins', summary.failedLogins],
            ['Unique IP addresses', summary.uniqueIpAddresses],
            ['Indicators raised', summary.indicatorsRaised],
          ].map(([label, val]) => (
            <div key={String(label)} style={{ background: 'var(--tl-surface)', border: '1px solid var(--tl-border)', borderRadius: 12, padding: 14 }}>
              <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--tl-muted)' }}>{label}</div>
              <div style={{ fontSize: 22, fontWeight: 600, marginTop: 4 }}>{val}</div>
            </div>
          ))}
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search description, user, IP..." />
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Any status</option>
          <option value="success">Success</option>
          <option value="failure">Failure</option>
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="-eventTime">Newest first</option>
          <option value="eventTime">Oldest first</option>
        </select>
        <button onClick={resetFilters}>Reset filters</button>
      </div>

      <Table
        columns={['User', 'IP address', 'Event', 'Status', 'Description', 'Open']}
        rows={events.map((ev) => [
          ev.user,
          <span style={{ fontFamily: 'monospace', fontSize: 11.5 }}>{ev.ipAddress}</span>,
          ev.event,
          <StatusBadge status={ev.status === 'success' ? 'Success' : 'Failure'} variant={ev.status === 'success' ? 'success' : 'danger'} />,
          ev.description,
          <button onClick={() => setSelectedEvent(ev)}>Open</button>,
        ])}
        empty={<Empty message="No events match these filters" />}
      />
      <Pager page={page} pageSize={50} total={total} onChange={setPage} />

      <h3 style={{ marginTop: 28 }}>Indicators</h3>
      {alerts.length === 0 ? (
        <Empty message="No indicators" />
      ) : (
        <div style={{ display: 'grid', gap: 12 }}>
          {alerts.map((al) => (
            <div key={al.id} style={{ background: 'var(--tl-surface)', border: '1px solid var(--tl-amber)', borderRadius: 12, padding: 14 }}>
              <strong>{al.reference}: {al.title}</strong>
              <p style={{ color: 'var(--tl-muted)', fontSize: 13 }}>{al.ruleDescription} — Needs review (not proof of wrongdoing).</p>
            </div>
          ))}
        </div>
      )}

      {showImport && (
        <ImportPanelModal
          caseRef={caseRef}
          onClose={() => setShowImport(false)}
          onImported={loadData}
        />
      )}

      {selectedEvent && (
        <EventDetailModal
          event={selectedEvent}
          caseRef={caseRef}
          onClose={() => setSelectedEvent(null)}
          onSaved={loadData}
        />
      )}
    </div>
  );
};
