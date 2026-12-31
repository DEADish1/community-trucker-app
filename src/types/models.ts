export type TruckClassification =
  | 'TRACTOR_TRAILER_53'
  | 'REEFER'
  | 'FLATBED'
  | 'TANKER'
  | 'DOUBLES_TRIPLES'
  | 'BOX_TRUCK'
  | 'DUMP_TRUCK'
  | 'CAR_HAULER'
  | 'LOWBOY_OVERSIZE'
  | 'DAY_CAB'
  | 'OTHER';

export type HazmatClass =
  | 'None'
  | 'Class 1'
  | 'Class 2'
  | 'Class 3'
  | 'Class 4'
  | 'Class 5'
  | 'Class 6'
  | 'Class 7'
  | 'Class 8'
  | 'Class 9'
  | 'Harmful to Water'
  | 'Other';

export type TunnelCategory = 'None' | 'B' | 'C' | 'D' | 'E';

export const TRUCK_CLASS_LABELS: Record<TruckClassification, string> = {
  TRACTOR_TRAILER_53: 'Dry Van / Tractor-Trailer',
  REEFER: 'Reefer',
  FLATBED: 'Flatbed / Step Deck',
  TANKER: 'Tanker',
  DOUBLES_TRIPLES: 'Doubles / Triples',
  BOX_TRUCK: 'Box / Straight Truck',
  DUMP_TRUCK: 'Dump Truck',
  CAR_HAULER: 'Car Hauler',
  LOWBOY_OVERSIZE: 'Lowboy / Oversize',
  DAY_CAB: 'Day Cab',
  OTHER: 'Other',
};

export const HAZMAT_CLASS_LABELS: Record<HazmatClass, string> = {
  None: 'None',
  'Class 1': 'Class 1 · Explosives',
  'Class 2': 'Class 2 · Gases',
  'Class 3': 'Class 3 · Flammable Liq.',
  'Class 4': 'Class 4 · Flammable Solid',
  'Class 5': 'Class 5 · Oxidizer',
  'Class 6': 'Class 6 · Poison / Toxic',
  'Class 7': 'Class 7 · Radioactive',
  'Class 8': 'Class 8 · Corrosive',
  'Class 9': 'Class 9 · Misc. Hazmat',
  'Harmful to Water': 'Harmful to Water',
  Other: 'Other Hazmat',
};

export interface TruckProfile {
  id: string;
  name: string; // e.g., "2024 Freightliner + 53ft Dry Van"
  truckClass?: TruckClassification;
  heightInches: number;
  weightLbs: number;
  widthInches: number;
  lengthFeet: number;
  axleCount: number;
  trailerCount?: number;
  hazmatClass: HazmatClass;
  tunnelCategory?: TunnelCategory;
}

export type HazardType =
  | 'TRAFFIC'
  | 'SPEED_TRAP'
  | 'DEBRIS'
  | 'WEATHER'
  | 'WEIGH_STATION_OPEN'
  | 'WEIGH_STATION_CLOSED'
  | 'PARKING_FULL';

export interface RoadHazard {
  id: string;
  type: HazardType;
  latitude: number;
  longitude: number;
  reportedAt: number; // timestamp
  expiresAt: number;  // auto-expire timer
  upvotes: number;
}

export interface DeliveryLocation {
  id: string;
  name: string;
  address: string;
  truckEntranceLat: number;
  truckEntranceLng: number;
  dockLat?: number;
  dockLng?: number;
  dockNumbers?: string;
  lotEntryDirections?: string;
  dockUpdatedAt?: number;
  photos: string[]; // URLs to gate/dock photos
  overnightParking: boolean;
  avgWaitMinutes: number;
  checkInNotes: string; // e.g., "Check in at Guard Shack B"
}

export interface DriverRestaurant {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  truckAccess: 'SEMI_PARKING' | 'BOBTAIL_ONLY' | 'WALKABLE';
  priceTier: '$' | '$$' | '$$$';
  driverRating: number; // 1 to 5
  tags: string[]; // e.g., ["24/7", "Clean Showers", "Good Coffee"]
}

export interface StateAverage {
  state: string;
  date: string;
  gas: number;
  diesel: number;
}

export interface PostedFuelPrice {
  price: number;
  reportedAt: number;
}

export interface StationQuote {
  id: string;
  name: string;
  city: string;
  state: string;
  location?: LatLng;
  gas?: PostedFuelPrice;
  diesel?: PostedFuelPrice;
}

export interface FuelStation {
  id: string;
  stateCode?: string;
  storeNumber?: string;
  posted?: StationQuote;
  areaAverage?: StateAverage;
  name: string; // e.g., "Love's Travel Stop #412"
  brand: "Love's" | 'Pilot' | 'Flying J' | 'TA' | 'Petro' | 'Independent';
  latitude: number;
  longitude: number;
  dieselPriceCash: number;
  dieselPriceCredit: number;
  gasPriceCash?: number;
  gasPriceCredit?: number;
  defPrice: number;
  priceSource?: 'OSM' | 'DRIVER' | 'UNKNOWN';
  priceUpdatedAt: number;
  truckerRating: number; // 1 to 5
  amenities: ('SHOWERS' | 'CAT_SCALE' | 'OVERNIGHT_PARKING' | 'LAUNDRY' | 'REPAIR_SHOP')[];
  parkingStatus: 'OPEN' | 'FILLING_UP' | 'FULL';
  canopyHeightInches?: number;
  canopyHeightConfirmedCount?: number;
  canopyHeightSource?: 'OSM' | 'DRIVER';
  fleetCardReports?: FuelCardReport[];
}

export type SafetyIssueTag =
  | 'LOW_BRIDGE'
  | 'WEIGHT_LIMIT'
  | 'TIGHT_TURN'
  | 'NO_TRUCKS_POSTED'
  | 'NARROW_LANES'
  | 'STEEP_GRADE'
  | 'BAD_SHOULDER'
  | 'POOR_LIGHTING'
  | 'UNMARKED_CLEARANCE'
  | 'WINTER_ICE_RISK';

export type TruckRestrictionVehicle =
  | 'ALL_TRUCKS'
  | 'SEMI_53FT'
  | 'BOX_TRUCK'
  | 'OVERSIZE';

export interface LatLng {
  latitude: number;
  longitude: number;
}

export interface RoadSafetySegment {
  segmentId: string; // Maps to routing API segmentRef
  roadName: string;
  safetyScore: number; // 0 (Unsafe) to 100 (Very Safe), starts at 80
  safeVotes: number;
  unsafeVotes: number;
  topTags: SafetyIssueTag[];
  affectedVehicles?: TruckRestrictionVehicle[];
  reportedMaxHeightInches?: number;
  lastUpdatedAt: number;
  coordinates: LatLng[]; // Polyline points for map overlay
}

export type ServiceTier = 'FREE_BASIC' | 'FLEET' | 'PAID';

export type ServiceCategory =
  | 'PARKING'
  | 'AIR_WATER'
  | 'REPAIR'
  | 'WASH'
  | 'ROADSIDE'
  | 'SCALE'
  | 'YARD';

export interface TruckService {
  id: string;
  name: string;
  tier: ServiceTier;
  category: ServiceCategory;
  latitude: number;
  longitude: number;
  priceLabel: string; // e.g., "Free", "Fleet Account", "$68"
  fleetNetworks?: string[];
  open24_7: boolean;
  notes: string;
}

export type RoadSignKind =
  | 'LOW_CLEARANCE'
  | 'WEIGHT_LIMIT'
  | 'SPEED_LIMIT'
  | 'HIGHWAY_SHIELD'
  | 'TRAFFIC_SIGNAL'
  | 'STOP_SIGN'
  | 'RAIL_CROSSING';

export interface RoadSign {
  id: string;
  kind: RoadSignKind;
  label: string;
  latitude: number;
  longitude: number;
  heightInches?: number;
  speedMph?: number;
}

export interface HouseNumberPoint {
  id: string;
  number: string;
  latitude: number;
  longitude: number;
}

export type MapLayerFilter =
  | 'FUEL'
  | 'FOOD'
  | 'PARKING'
  | 'WEIGH_STATIONS'
  | 'HAZARDS'
  | 'DELIVERIES'
  | 'SERVICES'
  | 'SIGNS'
  | 'SAFETY';

export type SelectedMapItem =
  | { kind: 'FUEL'; item: FuelStation }
  | { kind: 'FOOD'; item: DriverRestaurant }
  | { kind: 'DELIVERY'; item: DeliveryLocation }
  | { kind: 'HAZARD'; item: RoadHazard }
  | { kind: 'SERVICE'; item: TruckService };

export interface RouteStop {
  id: string;
  label: string;
  latitude: number;
  longitude: number;
  kind: 'FUEL' | 'FOOD' | 'DELIVERY' | 'SERVICE' | 'WAYPOINT';
}

export type DutyStatus = 'DRIVING' | 'ON_DUTY' | 'SLEEPER' | 'OFF_DUTY';

export type DistanceUnitMode = 'US' | 'METRIC';

export interface OfflineZone {
  id: string;
  name: string;
  center: LatLng;
  radiusMiles: number;
  downloadedAt: number;
  signCount: number;
  sizeMbEstimate: number;
  signs: RoadSign[];
  fuelStations?: FuelStation[];
  services?: TruckService[];
  cachedRoadSpeedMph?: number | null;
  offlinePackId?: string;
  offlineTilesReady?: boolean;
}

export interface CommunityReview {
  id: string;
  placeId: string;
  placeKind: 'FUEL' | 'FOOD';
  placeName: string;
  authorName: string;
  rating: number; // 1 to 5
  recommended: boolean;
  comment: string;
  tags: string[];
  parkingTruckTypes?: string[];
  entryDifficulty?: 'Easy' | 'Tight' | 'Backing Req.' | 'No Entry';
  lotSurface?: 'Paved' | 'Gravel' | 'Dirt';
  overnightAllowed?: boolean;
  createdAt: number;
}

export interface RecommendedPlace {
  id: string;
  kind: 'FUEL' | 'FOOD';
  name: string;
  latitude: number;
  longitude: number;
  distanceMiles: number;
  avgRating: number;
  reviewCount: number;
  recommendCount: number;
  subtitle: string;
  fuelStation?: FuelStation;
  restaurant?: DriverRestaurant;
}

export interface RouteStep {
  instruction: string;
  distanceMiles: number;
  arrow: string;
  coordinate?: LatLng;
  lanes?: { valid: boolean; arrow: string }[];
}

export interface TruckRouteResult {
  polyline: LatLng[];
  distanceMiles: number;
  durationMinutes: number;
  avoidedSegmentIds: string[];
  isMocked: boolean;
  nextTurnInstruction?: string;
  nextTurnDistanceMiles?: number;
  nextTurnArrow?: string;
  lanes?: { valid: boolean; arrow: string }[];
  steps?: RouteStep[];
  truckSpeedLimitMph?: number;
  clearanceWarning?: string | null;
  blockedByLowBridge?: boolean;
  blockingBridgeLabel?: string | null;
}

export interface FuelLogEntry {
  id: string;
  stationName: string;
  stateCode: string;
  gallons: number;
  pricePerGallon: number;
  totalUsd: number;
  timestamp: number;
}

export interface TripLogEntry {
  id: string;
  destinationLabel: string;
  distanceMiles: number;
  truckName: string;
  completedAt: number;
}

export interface MileageLogEntry {
  id: string;
  label: string;
  stateCode: string;
  miles: number;
  startOdometer?: number;
  endOdometer?: number;
  loaded: boolean;
  truckName: string;
  source: 'GPS_TRACKER' | 'MANUAL' | 'ODOMETER';
  timestamp: number;
}

export interface LiveMileageTrackerState {
  active: boolean;
  label: string;
  stateCode: string;
  loaded: boolean;
  accumulatedMiles: number;
  startedAt: number | null;
  lastCoord: LatLng | null;
}

export type AppFeedbackCategory = 'IDEA' | 'BUG' | 'MAP_ROUTE' | 'PRAISE';

export interface AppFeedback {
  id: string;
  category: AppFeedbackCategory;
  rating: number;
  message: string;
  contactHandle: string;
  deviceSummary: string;
  createdAt: number;
}

export const AVAILABLE_FLEET_CARDS = [
  'Comdata',
  'EFS',
  'T-Chek',
  'FleetOne',
  'WEX',
  'TCS',
  'RTS Pro',
  'Mudflap',
  'NASTC',
  'Fuelman',
  'Voyager',
  'Multi Service',
  "Love's Express",
  'Pilot Flying J Direct',
  'TA / Petro Fleet',
  'AtoB',
  'Coast',
  'Shell Fleet Plus',
  'Esso / Mobil Fleet',
  'Petro-Pass',
  'Irving Fleet',
  'CFN / Pacific Pride',
  'Other Fleet Card',
] as const;

export type FleetCardNetwork = (typeof AVAILABLE_FLEET_CARDS)[number];

export interface FuelCardReport {
  id: string;
  stationId: string;
  cardNetwork: FleetCardNetwork;
  worked: boolean;
  reportedAt: number;
}

export type FleetSpeedCapMph = number | null;

export interface FleetSettings {
  fleetEnabled: boolean;
  companyName: string;
  dotNumber: string;
  unitNumber: string;
  driverId: string;
  preferredFuelBrands: FuelStation['brand'][];
  fleetCardNetworks: FleetCardNetwork[];
  governedSpeedMph: FleetSpeedCapMph;
  speedLimitOffsetMph?: number;
  requireFuelNetworkMatch: boolean;
  minCanopyMarginInches: number;
  autoAvoidFlaggedRoads: boolean;
}

export interface FleetDriver {
  id: string;
  name: string;
  driverId: string;
  unitNumber: string;
  status: DutyStatus;
}

export interface FleetDispatchAssignment {
  id: string;
  title: string;
  destinationLabel: string;
  latitude: number;
  longitude: number;
  assignedUnit: string;
  notes: string;
  completed: boolean;
  createdAt: number;
}
