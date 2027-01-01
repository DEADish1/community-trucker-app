import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import {
  collection,
  doc,
  Firestore,
  getFirestore,
  onSnapshot,
  setDoc,
} from 'firebase/firestore';
import {
  FirebaseStorage,
  getDownloadURL,
  getStorage,
  ref,
  uploadBytes,
} from 'firebase/storage';
import { safeStorage } from '../store/storage';
import {
  AppFeedback,
  CommunityReview,
  FuelStation,
  RoadHazard,
  RoadSafetySegment,
} from '../types/models';
import { CommunityBridgeRecord } from '../store/useCommunityBridgeStore';
import { DiagnosticLogEntry } from '../store/useDiagnosticsStore';
import { RouteDeviationRecord } from '../store/useRouteLearningStore';
import { getEffectiveFirebaseConfig } from './configService';

export function isFirebaseConfigured(): boolean {
  const cfg = getEffectiveFirebaseConfig();
  return Boolean(cfg.apiKey && cfg.projectId);
}

let cachedApp: FirebaseApp | null = null;
let cachedDb: Firestore | null = null;
let cachedStorage: FirebaseStorage | null = null;
let cachedSignature = '';

function getClients(): { db: Firestore; storage: FirebaseStorage } | null {
  if (!isFirebaseConfigured()) return null;
  const cfg = getEffectiveFirebaseConfig();
  const nextSig = `${cfg.apiKey}|${cfg.projectId}|${cfg.storageBucket ?? ''}`;
  if (cachedSignature !== nextSig) {
    cachedApp = null;
    cachedDb = null;
    cachedStorage = null;
    cachedSignature = nextSig;
  }
  if (!cachedApp) {
    cachedApp = getApps()[0] ?? initializeApp(cfg);
  }
  if (!cachedDb) cachedDb = getFirestore(cachedApp);
  if (!cachedStorage) cachedStorage = getStorage(cachedApp);
  return { db: cachedDb, storage: cachedStorage };
}

type FuelStationPatch = Partial<
  Pick<
    FuelStation,
    | 'gasPriceCash'
    | 'dieselPriceCash'
    | 'dieselPriceCredit'
    | 'defPrice'
    | 'parkingStatus'
    | 'priceUpdatedAt'
    | 'canopyHeightInches'
    | 'canopyHeightConfirmedCount'
    | 'canopyHeightSource'
    | 'fleetCardReports'
  >
>;

type PendingSyncOp =
  | { kind: 'HAZARD'; payload: RoadHazard }
  | {
      kind: 'FUEL';
      stationId: string;
      payload: FuelStationPatch;
    }
  | { kind: 'SAFETY'; payload: RoadSafetySegment }
  | { kind: 'REVIEW'; payload: CommunityReview }
  | { kind: 'FEEDBACK'; payload: AppFeedback }
  | { kind: 'BRIDGE'; payload: CommunityBridgeRecord }
  | { kind: 'DIAGNOSTIC'; payload: DiagnosticLogEntry }
  | { kind: 'DEVIATION'; payload: RouteDeviationRecord };

const SYNC_STORAGE_KEY = 'community-pending-sync-queue';
const pendingSyncQueue: PendingSyncOp[] = [];

function saveQueueToStorage(): void {
  void safeStorage.setItem(SYNC_STORAGE_KEY, JSON.stringify(pendingSyncQueue));
}

function enqueueOp(op: PendingSyncOp): void {
  pendingSyncQueue.push(op);
  saveQueueToStorage();
}

export async function loadPendingSyncQueue(): Promise<number> {
  try {
    const raw = await safeStorage.getItem(SYNC_STORAGE_KEY);
    if (!raw) return pendingSyncQueue.length;
    const parsed = JSON.parse(raw) as PendingSyncOp[];
    if (Array.isArray(parsed) && parsed.length > 0 && pendingSyncQueue.length === 0) {
      pendingSyncQueue.push(...parsed);
    }
  } catch {
    // Ignore corrupt cache entries
  }
  return pendingSyncQueue.length;
}

export interface PendingSyncBreakdown {
  total: number;
  hazards: number;
  fuel: number;
  safety: number;
  reviews: number;
  feedback: number;
  bridges: number;
  diagnostics: number;
  deviations: number;
}

export function getPendingSyncCount(): number {
  return pendingSyncQueue.length;
}

export function getPendingSyncBreakdown(): PendingSyncBreakdown {
  let hazards = 0;
  let fuel = 0;
  let safety = 0;
  let reviews = 0;
  let feedback = 0;
  let bridges = 0;
  let diagnostics = 0;
  let deviations = 0;
  for (const op of pendingSyncQueue) {
    if (op.kind === 'HAZARD') hazards++;
    else if (op.kind === 'FUEL') fuel++;
    else if (op.kind === 'SAFETY') safety++;
    else if (op.kind === 'REVIEW') reviews++;
    else if (op.kind === 'FEEDBACK') feedback++;
    else if (op.kind === 'BRIDGE') bridges++;
    else if (op.kind === 'DIAGNOSTIC') diagnostics++;
    else if (op.kind === 'DEVIATION') deviations++;
  }
  return { total: pendingSyncQueue.length, hazards, fuel, safety, reviews, feedback, bridges, diagnostics, deviations };
}

export function resetSyncQueue(): void {
  pendingSyncQueue.length = 0;
  saveQueueToStorage();
}

export async function flushPendingSync(): Promise<number> {
  const clients = getClients();
  if (!clients || pendingSyncQueue.length === 0) return 0;

  let flushed = 0;
  while (pendingSyncQueue.length > 0) {
    const next = pendingSyncQueue[0];
    try {
      if (next.kind === 'HAZARD') {
        await setDoc(doc(clients.db, 'hazards', next.payload.id), next.payload);
      } else if (next.kind === 'FUEL') {
        await setDoc(doc(clients.db, 'fuelStations', next.stationId), next.payload, {
          merge: true,
        });
      } else if (next.kind === 'REVIEW') {
        await setDoc(doc(clients.db, 'reviews', next.payload.id), next.payload);
      } else if (next.kind === 'FEEDBACK') {
        await setDoc(doc(clients.db, 'appFeedback', next.payload.id), next.payload);
      } else if (next.kind === 'BRIDGE') {
        await setDoc(doc(clients.db, 'communityBridges', next.payload.id), next.payload, {
          merge: true,
        });
      } else if (next.kind === 'DIAGNOSTIC') {
        await setDoc(doc(clients.db, 'diagnostics', next.payload.id), next.payload);
      } else if (next.kind === 'DEVIATION') {
        await setDoc(doc(clients.db, 'routeDeviations', next.payload.id), next.payload, {
          merge: true,
        });
      } else {
        await setDoc(
          doc(clients.db, 'safetySegments', next.payload.segmentId),
          next.payload,
          { merge: true },
        );
      }
      pendingSyncQueue.shift();
      flushed += 1;
      saveQueueToStorage();
    } catch {
      break;
    }
  }
  return flushed;
}

export async function persistHazard(hazard: RoadHazard): Promise<void> {
  const clients = getClients();
  if (!clients) {
    enqueueOp({ kind: 'HAZARD', payload: hazard });
    return;
  }
  try {
    await setDoc(doc(clients.db, 'hazards', hazard.id), hazard);
  } catch {
    enqueueOp({ kind: 'HAZARD', payload: hazard });
  }
}

export async function persistFuelPriceUpdate(
  stationId: string,
  update: FuelStationPatch,
): Promise<void> {
  const clients = getClients();
  if (!clients) {
    enqueueOp({ kind: 'FUEL', stationId, payload: update });
    return;
  }
  try {
    await setDoc(doc(clients.db, 'fuelStations', stationId), update, { merge: true });
  } catch {
    enqueueOp({ kind: 'FUEL', stationId, payload: update });
  }
}

export async function persistSafetySegment(segment: RoadSafetySegment): Promise<void> {
  const clients = getClients();
  if (!clients) {
    enqueueOp({ kind: 'SAFETY', payload: segment });
    return;
  }
  try {
    await setDoc(doc(clients.db, 'safetySegments', segment.segmentId), segment, {
      merge: true,
    });
  } catch {
    enqueueOp({ kind: 'SAFETY', payload: segment });
  }
}

export async function uploadDeliveryPhoto(
  deliveryId: string,
  localUri: string,
): Promise<string | null> {
  const clients = getClients();
  if (!clients) return null;

  const response = await fetch(localUri);
  const blob = await response.blob();
  const storageRef = ref(
    clients.storage,
    `deliveries/${deliveryId}/${Date.now()}.jpg`,
  );
  await uploadBytes(storageRef, blob);
  return getDownloadURL(storageRef);
}

export function subscribeHazards(
  onUpdate: (hazards: RoadHazard[]) => void,
): () => void {
  const clients = getClients();
  if (!clients) return () => {};
  return onSnapshot(collection(clients.db, 'hazards'), (snap) => {
    const now = Date.now();
    const list: RoadHazard[] = [];
    snap.forEach((d) => {
      const data = d.data() as RoadHazard;
      if (data.expiresAt > now) list.push(data);
    });
    onUpdate(list);
  });
}

export async function persistCommunityReview(review: CommunityReview): Promise<void> {
  const clients = getClients();
  if (!clients) {
    enqueueOp({ kind: 'REVIEW', payload: review });
    return;
  }
  try {
    await setDoc(doc(clients.db, 'reviews', review.id), review);
  } catch {
    enqueueOp({ kind: 'REVIEW', payload: review });
  }
}

export async function persistAppFeedback(feedback: AppFeedback): Promise<void> {
  const clients = getClients();
  if (!clients) {
    enqueueOp({ kind: 'FEEDBACK', payload: feedback });
    return;
  }
  try {
    await setDoc(doc(clients.db, 'appFeedback', feedback.id), feedback);
  } catch {
    enqueueOp({ kind: 'FEEDBACK', payload: feedback });
  }
}

export function subscribeReviews(
  onUpdate: (reviews: CommunityReview[]) => void,
): () => void {
  const clients = getClients();
  if (!clients) return () => {};
  return onSnapshot(collection(clients.db, 'reviews'), (snap) => {
    const list: CommunityReview[] = [];
    snap.forEach((d) => {
      list.push(d.data() as CommunityReview);
    });
    onUpdate(list);
  });
}

export function subscribeSafetySegments(
  onUpdate: (segments: Record<string, RoadSafetySegment>) => void,
): () => void {
  const clients = getClients();
  if (!clients) return () => {};
  return onSnapshot(collection(clients.db, 'safetySegments'), (snap) => {
    const map: Record<string, RoadSafetySegment> = {};
    snap.forEach((d) => {
      const seg = d.data() as RoadSafetySegment;
      map[seg.segmentId] = seg;
    });
    onUpdate(map);
  });
}

/**
 * Persists a driver-marked low bridge or weight-limit sign to Firestore so it
 * appears on every device's map and routing engine. Queues offline when unconfigured.
 */
export async function persistCommunityBridge(
  bridge: CommunityBridgeRecord,
): Promise<void> {
  const clients = getClients();
  if (!clients) {
    enqueueOp({ kind: 'BRIDGE', payload: bridge });
    return;
  }
  try {
    await setDoc(doc(clients.db, 'communityBridges', bridge.id), bridge, {
      merge: true,
    });
  } catch {
    enqueueOp({ kind: 'BRIDGE', payload: bridge });
  }
}

/**
 * Real-time subscription to shared community bridges & weight-limit signs across all devices.
 */
export function subscribeCommunityBridges(
  onUpdate: (bridges: CommunityBridgeRecord[]) => void,
): () => void {
  const clients = getClients();
  if (!clients) return () => {};
  return onSnapshot(collection(clients.db, 'communityBridges'), (snap) => {
    const list: CommunityBridgeRecord[] = [];
    snap.forEach((d) => {
      list.push(d.data() as CommunityBridgeRecord);
    });
    onUpdate(list);
  });
}

/**
 * Persists a structured error, routing, or trip learning event to Firestore
 * for fleet-wide continuous improvement and diagnostics.
 */
export async function persistDiagnosticEvent(
  entry: DiagnosticLogEntry,
): Promise<void> {
  const clients = getClients();
  if (!clients) {
    enqueueOp({ kind: 'DIAGNOSTIC', payload: entry });
    return;
  }
  try {
    await setDoc(doc(clients.db, 'diagnostics', entry.id), entry);
  } catch {
    enqueueOp({ kind: 'DIAGNOSTIC', payload: entry });
  }
}

/**
 * Persists a driver route-deviation observation to Firestore (`routeDeviations`)
 * so future routing models can learn real driver-preferred corridors & problem spots.
 */
export async function persistRouteDeviation(
  record: RouteDeviationRecord,
): Promise<void> {
  const clients = getClients();
  if (!clients) {
    enqueueOp({ kind: 'DEVIATION', payload: record });
    return;
  }
  try {
    await setDoc(doc(clients.db, 'routeDeviations', record.id), record, {
      merge: true,
    });
  } catch {
    enqueueOp({ kind: 'DEVIATION', payload: record });
  }
}
