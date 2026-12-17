export type LogStatus = 'success' | 'failure';

export interface LogSummary {
  totalEvents: number;
  parsedRows: number;
  rejectedRows: number;
  successfulLogins: number;
  failedLogins: number;
  uniqueIpAddresses: number;
  indicatorsRaised: number;
}

export interface LogEvent {
  id: string;
  eventTime: string;
  user: string;
  ipAddress: string | null;
  event: string;
  status: LogStatus;
  description: string;
  note?: string | null;
  sourceFile: string;
  sourceLabel: 'imported from a log file';
}

export interface RejectedRow {
  line: number;
  reason: string;
}

export interface ImportResult {
  importId: string;
  fileName: string;
  storedCount: number;
  rejectedCount: number;
  rejectedRows: RejectedRow[];
}

export interface AlertIndicator {
  id: string;
  reference: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  title: string;
  status: 'open' | 'reviewed' | 'dismissed';
  ruleName: string;
  ruleDescription: string;
  createdAt: string;
  supportingEvents: Pick<LogEvent, 'id' | 'eventTime' | 'user' | 'ipAddress' | 'status' | 'description'>[];
}

export type TimelineSourceKind =
  | 'Recorded by TraceLock'
  | 'Imported from a log file'
  | 'Entered by an investigator';

export interface TimelineEntry {
  id: string;
  reference: string;
  category: 'evidence' | 'comparison' | 'log' | 'custody' | 'note' | 'report';
  eventTime: string;
  summary: string;
  sourceKind: TimelineSourceKind;
  caseRef: string;
}
