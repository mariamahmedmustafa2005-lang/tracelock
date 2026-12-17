import React, { useState } from 'react';
import { Modal, StatusBadge } from '../../components/kit';
import { apiClient } from '../../lib/apiClient';
import { formatTime } from '../../lib/formatTime';
import { LogEvent } from './types';

interface Props {
  event: LogEvent;
  caseRef: string;
  onClose: () => void;
  onSaved: () => void;
}

export const EventDetailModal: React.FC<Props> = ({ event, caseRef, onClose, onSaved }) => {
  const [note, setNote] = useState(event.note || '');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const handleSaveNote = async () => {
    if (!note.trim()) return;
    setSaving(true);
    setMessage(null);
    try {
      await apiClient.post(`/api/logs/events/${event.id}/note`, { note: note.trim() });
      setMessage('Note saved (entered by an investigator).');
      onSaved();
    } catch (err: any) {
      setMessage(err?.message || 'Failed to save note.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddToTimeline = async () => {
    try {
      await apiClient.post('/api/timeline/events', {
        caseRef,
        logEventId: event.id,
        eventTime: event.eventTime,
        summary: `${event.event} (${event.status}) — ${event.description}`,
      });
      setMessage('Added to Investigation Timeline.');
    } catch (err: any) {
      setMessage(err?.message || 'Could not add to timeline.');
    }
  };

  return (
    <Modal title="Log Event Detail" onClose={onClose}>
      <div style={{ display: 'grid', gap: 8, fontSize: 13 }}>
        <div>
          <strong>Timestamp:</strong> {formatTime(event.eventTime)}{' '}
          <span style={{ color: 'var(--tl-blue-2)', fontSize: 12 }}>(imported from a log file)</span>
        </div>
        <div><strong>Case:</strong> {caseRef}</div>
        <div><strong>User:</strong> {event.user}</div>
        <div><strong>IP Address:</strong> <span style={{ fontFamily: 'monospace' }}>{event.ipAddress || '—'}</span></div>
        <div><strong>Event:</strong> {event.event}</div>
        <div>
          <strong>Status:</strong>{' '}
          <StatusBadge
            status={event.status === 'success' ? 'Success' : 'Failure'}
            variant={event.status === 'success' ? 'success' : 'danger'}
          />
        </div>
        <div><strong>Source:</strong> {event.sourceFile}</div>
        <div><strong>Description:</strong> {event.description}</div>
      </div>

      <div style={{ marginTop: 16 }}>
        <label style={{ display: 'block', fontSize: 12, color: 'var(--tl-muted)', marginBottom: 4 }}>
          Investigator Note (labelled &quot;entered by an investigator&quot;)
        </label>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={3}
          placeholder="Add a short investigator note..."
          style={{ width: '100%', padding: 8, borderRadius: 8 }}
        />
      </div>

      {message && <p style={{ fontSize: 12, color: 'var(--tl-green)', marginTop: 8 }}>{message}</p>}

      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 16 }}>
        <button onClick={handleAddToTimeline}>Investigation Timeline</button>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={onClose}>Close</button>
          <button
            onClick={handleSaveNote}
            disabled={saving}
            style={{ background: 'var(--tl-blue)', color: '#fff', padding: '8px 14px', borderRadius: 8 }}
          >
            {saving ? 'Saving...' : 'Save note'}
          </button>
        </div>
      </div>
    </Modal>
  );
};
