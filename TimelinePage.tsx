import React, { useEffect, useState } from 'react';
import { PageHead, Modal, Empty } from '../../components/kit';
import { apiClient } from '../../lib/apiClient';
import { can } from '../../lib/permissions';
import { formatTime } from '../../lib/formatTime';
import { TimelineEntry } from '../logs/types';

const CATEGORIES = ['all', 'evidence', 'comparison', 'log', 'custody', 'note', 'report'];

export const TimelinePage: React.FC = () => {
  const [caseRef] = useState('TRC-2026-014');
  const [category, setCategory] = useState('all');
  const [q] = useState('');
  const [entries, setEntries] = useState<TimelineEntry[]>([]);
  const [showNoteModal, setShowNoteModal] = useState(false);
  const [noteText, setNoteText] = useState('');

  const loadTimeline = async () => {
    const res = await apiClient.get(`/api/timeline?caseRef=${caseRef}&category=${category}&q=${q}`);
    setEntries(res.data || []);
  };

  useEffect(() => {
    loadTimeline();
  }, [caseRef, category, q]);

  const handleAddNote = async () => {
    if (!noteText.trim()) return;
    await apiClient.post('/api/timeline/notes', { caseRef, text: noteText });
    setNoteText('');
    setShowNoteModal(false);
    loadTimeline();
  };

  const grouped = entries.reduce((acc: Record<string, TimelineEntry[]>, item) => {
    const day = new Date(item.eventTime).toLocaleDateString();
    acc[day] = acc[day] || [];
    acc[day].push(item);
    return acc;
  }, {});

  return (
    <div style={{ color: 'var(--tl-text)', fontFamily: 'Inter, sans-serif' }}>
      <PageHead
        title="Investigation Timeline"
        subtitle="All recorded events in order with timestamp sources"
        actions={
          can('timeline.write') && (
            <button onClick={() => setShowNoteModal(true)} style={{ background: 'var(--tl-blue)', color: '#fff', padding: '8px 14px', borderRadius: 8 }}>
              Add note
            </button>
          )
        }
      />

      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            onClick={() => setCategory(cat)}
            style={{
              background: category === cat ? 'var(--tl-blue)' : 'var(--tl-surface)',
              border: '1px solid var(--tl-border)',
              color: '#fff',
              padding: '6px 12px',
              borderRadius: 999,
            }}
          >
            {cat}
          </button>
        ))}
      </div>

      {Object.keys(grouped).length === 0 ? (
        <Empty message="No events match these filters" />
      ) : (
        Object.entries(grouped).map(([day, items]) => (
          <div key={day} style={{ marginBottom: 24 }}>
            <h4 style={{ color: 'var(--tl-muted)' }}>{day}</h4>
            <div style={{ borderLeft: '2px solid var(--tl-border)', paddingLeft: 16, display: 'grid', gap: 12 }}>
              {items.map((item) => (
                <div key={item.id} style={{ background: 'var(--tl-surface)', border: '1px solid var(--tl-border)', borderRadius: 12, padding: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                    <span style={{ fontFamily: 'monospace', color: 'var(--tl-blue-2)' }}>{item.reference}</span>
                    <span style={{ padding: '2px 8px', borderRadius: 6, background: 'var(--tl-surface-2)' }}>{item.sourceKind}</span>
                  </div>
                  <p style={{ margin: '6px 0' }}>{item.summary}</p>
                  <div style={{ fontSize: 11.5, color: 'var(--tl-muted)' }}>{formatTime(item.eventTime)}</div>
                </div>
              ))}
            </div>
          </div>
        ))
      )}

      {showNoteModal && (
        <Modal title="Add investigator note" onClose={() => setShowNoteModal(false)}>
          <textarea
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            rows={4}
            placeholder="Write your note..."
            style={{ width: '100%' }}
          />
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <button onClick={() => setShowNoteModal(false)}>Cancel</button>
            <button onClick={handleAddNote} style={{ background: 'var(--tl-blue)', color: '#fff' }}>Add note</button>
          </div>
        </Modal>
      )}
    </div>
  );
};
