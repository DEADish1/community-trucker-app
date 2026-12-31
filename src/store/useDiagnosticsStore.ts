import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { safeStorage } from './storage';

export type DiagnosticSeverity = 'INFO' | 'WARN' | 'ERROR' | 'CRITICAL';
export type DiagnosticCategory =
  | 'ROUTING'
  | 'TRIP'
  | 'BRIDGE'
  | 'GPS'
  | 'API'
  | 'SYSTEM';

export interface DiagnosticLogEntry {
  id: string;
  timestamp: number;
  severity: DiagnosticSeverity;
  category: DiagnosticCategory;
  event: string;
  message: string;
  truckName?: string;
  rigHeightInches?: number;
  lat?: number;
  lng?: number;
  meta?: Record<string, string | number | boolean | null>;
}

const MAX_LOG_ENTRIES = 500;

interface DiagnosticsState {
  logs: DiagnosticLogEntry[];
  logEvent: (entry: Omit<DiagnosticLogEntry, 'id' | 'timestamp'>) => void;
  clearLogs: () => void;
  exportReportText: () => string;
}

let remoteDiagnosticSink: ((entry: DiagnosticLogEntry) => void) | null = null;

/**
 * Registers an optional cloud sync callback (Firestore) so CRITICAL/ERROR/BRIDGE/ROUTING
 * events can be uploaded for continuous learning across every device.
 */
export function setDiagnosticRemoteSink(
  sink: ((entry: DiagnosticLogEntry) => void) | null,
): void {
  remoteDiagnosticSink = sink;
}

export const useDiagnosticsStore = create<DiagnosticsState>()(
  persist(
    (set, get) => ({
      logs: [],
      logEvent: (entry) => {
        const record: DiagnosticLogEntry = {
          ...entry,
          id: `diag-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: Date.now(),
        };
        set((state) => ({
          logs: [record, ...state.logs].slice(0, MAX_LOG_ENTRIES),
        }));
        if (
          remoteDiagnosticSink &&
          (record.severity === 'CRITICAL' ||
            record.severity === 'ERROR' ||
            record.category === 'BRIDGE' ||
            record.category === 'ROUTING')
        ) {
          try {
            remoteDiagnosticSink(record);
          } catch {
            // Ignore sink errors
          }
        }
      },
      clearLogs: () => set({ logs: [] }),
      exportReportText: () => {
        const { logs } = get();
        if (logs.length === 0) {
          return 'Community Trucker Diagnostics Report\n(No events recorded yet)';
        }
        const header = [
          'Community Trucker Diagnostics Report',
          `Generated: ${new Date().toISOString()}`,
          `Total Entries: ${logs.length}`,
          '------------------------------------------------------------',
        ];
        const lines = logs.map((entry) => {
          const ts = new Date(entry.timestamp).toISOString();
          const rigPart = entry.truckName
            ? ` | Truck: ${entry.truckName}${entry.rigHeightInches ? ` (${Math.floor(entry.rigHeightInches / 12)}'${entry.rigHeightInches % 12}")` : ''}`
            : '';
          const locPart =
            typeof entry.lat === 'number' && typeof entry.lng === 'number'
              ? ` | Loc: ${entry.lat.toFixed(5)},${entry.lng.toFixed(5)}`
              : '';
          const metaPart = entry.meta ? ` | Meta: ${JSON.stringify(entry.meta)}` : '';
          return `[${ts}] [${entry.severity}] [${entry.category}] ${entry.event}: ${entry.message}${rigPart}${locPart}${metaPart}`;
        });
        return [...header, ...lines].join('\n');
      },
    }),
    {
      name: 'community-diagnostics-v1',
      storage: createJSONStorage(() => safeStorage),
      partialize: (state) => ({ logs: state.logs }),
    },
  ),
);

/**
 * Convenience fire-and-forget logger callable safely from services outside React.
 */
export function logDiagnostic(
  entry: Omit<DiagnosticLogEntry, 'id' | 'timestamp'>,
): void {
  try {
    useDiagnosticsStore.getState().logEvent(entry);
  } catch {
    // Never crash routing/UI if storage logging fails
  }
}
