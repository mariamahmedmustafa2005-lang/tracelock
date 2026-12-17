import React, { useState } from 'react';
import { Modal } from '../../components/kit';
import { apiClient } from '../../lib/apiClient';
import { ImportResult } from './types';

interface Props {
  caseRef: string;
  onClose: () => void;
  onImported: () => void;
}

const TARGET_FIELDS = ['timestamp', 'user', 'address', 'event', 'status', 'description'] as const;

export const ImportPanelModal: React.FC<Props> = ({ caseRef, onClose, onImported }) => {
  const [file, setFile] = useState<File | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [previewRows, setPreviewRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);

  const guessColumn = (field: string, cols: string[]) => {
    const aliases: Record<string, string[]> = {
      timestamp: ['timestamp', 'time', 'date', 'created_at', 'ts'],
      user: ['user', 'username', 'actor', 'account'],
      address: ['address', 'ip', 'ip_address', 'source_ip'],
      event: ['event', 'event_type', 'action', 'type'],
      status: ['status', 'result', 'outcome'],
      description: ['description', 'message', 'msg', 'details'],
    };
    const match = cols.find((c) => aliases[field]?.some((a) => c.toLowerCase().includes(a)));
    return match || '';
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    setResult(null);
    const selected = e.target.files?.[0];
    if (!selected) return;

    if (selected.size > 20 * 1024 * 1024) {
      setError('File size must be 20 MB or less.');
      return;
    }

    const text = await selected.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) {
      setError('File must contain a header row and at least one data row.');
      return;
    }

    const cols = lines[0].split(',').map((h) => h.trim());
    setHeaders(cols);
    setPreviewRows(lines.slice(1, 6).map((l) => l.split(',').map((c) => c.trim())));

    const guessed: Record<string, string> = {};
    for (const field of TARGET_FIELDS) {
      guessed[field] = guessColumn(field, cols);
    }
    setMapping(guessed);
    setFile(selected);
  };

  const handleSubmit = async () => {
    if (!file) return;
    setSubmitting(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('caseRef', caseRef);
      form.append('columnMapping', JSON.stringify(mapping));

      const res = await apiClient.post('/api/logs/imports', form);
      setResult(res.data);
      onImported();
    } catch (err: any) {
      setError(err?.message || 'Import failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal title={`Import Logs — ${caseRef}`} onClose={onClose}>
      <p style={{ fontSize: 13, color: 'var(--tl-muted)', marginBottom: 12 }}>
        Upload a single CSV or plain text file (up to 20 MB). Expected columns: timestamp, user, address, event, status, description.
      </p>

      <input type="file" accept=".csv,.txt,text/csv,text/plain" onChange={handleFileChange} />

      {error && (
        <div style={{ color: 'var(--tl-red)', fontSize: 13, marginTop: 10 }}>{error}</div>
      )}

      {headers.length > 0 && !result && (
        <>
          <h4 style={{ marginTop: 16, marginBottom: 8 }}>Column Mapping</h4>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
            {TARGET_FIELDS.map((field) => (
              <label key={field} style={{ fontSize: 12 }}>
                <span style={{ display: 'block', color: 'var(--tl-muted)', textTransform: 'uppercase' }}>{field}</span>
                <select
                  value={mapping[field] || ''}
                  onChange={(e) => setMapping((prev) => ({ ...prev, [field]: e.target.value }))}
                  style={{ width: '100%', padding: 6, borderRadius: 6 }}
                >
                  <option value="">-- Unmapped --</option>
                  {headers.map((h) => (
                    <option key={h} value={h}>{h}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>

          <h4 style={{ marginTop: 16, marginBottom: 8 }}>Preview (first 5 rows)</h4>
          <div style={{ overflowX: 'auto', border: '1px solid var(--tl-border)', borderRadius: 8 }}>
            <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'var(--tl-surface-2)' }}>
                  {headers.map((h) => (
                    <th key={h} style={{ padding: 6, textAlign: 'left', borderBottom: '1px solid var(--tl-border)' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {previewRows.map((row, idx) => (
                  <tr key={idx}>
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} style={{ padding: 6, borderBottom: '1px solid var(--tl-border)' }}>{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {result && (
        <div style={{ marginTop: 16, padding: 12, borderRadius: 8, background: 'var(--tl-surface-2)', border: '1px solid var(--tl-border)' }}>
          <p style={{ margin: 0 }}>
            <strong>{result.storedCount} stored</strong> and <strong>{result.rejectedCount} rejected</strong>.
          </p>
          {result.rejectedRows.length > 0 && (
            <ul style={{ marginTop: 8, fontSize: 12, color: 'var(--tl-amber)' }}>
              {result.rejectedRows.map((r) => (
                <li key={r.line}>Line {r.line}: {r.reason}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
        <button onClick={onClose}>Cancel</button>
        {!result && (
          <button
            onClick={handleSubmit}
            disabled={!file || submitting}
            style={{ background: 'var(--tl-blue)', color: '#fff', padding: '8px 14px', borderRadius: 8 }}
          >
            {submitting ? 'Importing...' : 'Import'}
          </button>
        )}
      </div>
    </Modal>
  );
};
