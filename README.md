# Community — All-in-One Trucker Navigation & Logistics App

A map-centric, Waze-style navigation and crowdsourced logistics app for commercial truck drivers.

## Antigravity Build Instructions

### Step 1: Master Project Prompt
Open the **Agent Manager** in Antigravity, switch to **Planning** mode (`/plan`), and paste:

> We are building **Community**, an all-in-one, map-centric navigation and crowdsourced logistics app for commercial truck drivers.
> **Core Rules:**
> - `MapScreen.tsx` is the permanent home screen; all tools (Fuel, Food, Parking, Weigh Stations, Hazards, Delivery Info, Safety) layer onto the route map via floating chips and slide-up bottom sheets.
> - No direct messaging or social chat features.
> - UI must be high-contrast, glare-friendly (Day/Night themes), with large thumb-friendly tap targets for in-cab safety.
> - Build incrementally: start with UI and local mock data first, then wire up Firebase and HERE routing APIs.
>
> Review the existing `/src/types/models.ts` and folder structure, then generate the implementation plan.

### Step 2: Incremental Build Prompts (Run One by One)
1. **Map-Centric Hub & HUD:** Build `MapScreen.tsx` as the permanent home screen with a mock map view, `SpeedLimitHUD` (current speed vs. truck speed limit), an active `TruckProfile` pill (tap to open `TruckProfileScreen.tsx`), and floating filter chips (`Fuel`, `Food`, `Parking`, `Weigh Stations`, `Hazards`, `Safety Alerts`) that toggle mock pins along the route.
2. **Unified Bottom Sheet:** Build `MapDetailSheet.tsx` so tapping any Fuel, Delivery, or Restaurant pin slides up a half-screen card over the map with photos, check-in notes, diesel/DEF prices, driver star ratings, and a one-tap **"Add Stop to Route"** button.
3. **One-Tap Hazard Reporting:** Build `HazardReportModal.tsx` triggered by an oversized floating button on `MapScreen`. Include one-tap icons for Traffic, Speed Trap, Debris/Gators, Weather, Weigh Station Open/Closed, and Parking Full with a 2-hour expiration timer.
4. **Self-Improving Road Safety Loop:** Implement `useSafetyStore.ts` and `SafetyFeedbackModal.tsx`. Render color-coded road overlays (Green = 75+, Amber = 40–74, Red = <40) on `MapScreen.tsx`. Let drivers tap **Safe** or **Unsafe** with optional issue tags (`NARROW_LANES`, `STEEP_GRADE`, `BAD_SHOULDER`, etc.) to update segment scores.
5. **API & Firebase Integration:** Connect Firebase (Firestore + Storage) to persist `RoadHazard` pins, `FuelStation` price updates, `DeliveryLocation` photos, and `RoadSafetySegment` votes. Wire `src/services/routingService.ts` to the HERE Fleet Telematics API (using `.env`), passing `TruckProfile` dimensions and filtering out segments with `safetyScore < 40` via `avoid[segments]`.
