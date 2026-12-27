import { fuelPinLabel } from '../services/stationPriceService';
import React, { useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
import { isNativeMapLibreAvailable } from '../services/nativeMapLibreBridge';
import { computeFollowCameraTarget } from '../services/routingService';
import { ThemeMode } from '../theme/theme';
import NativeMapLibreView from './NativeMapLibreView';
import {
  DeliveryLocation,
  DriverRestaurant,
  FuelStation,
  HouseNumberPoint,
  LatLng,
  RoadHazard,
  RoadSafetySegment,
  RoadSign,
  TruckService,
} from '../types/models';

export interface LeafletMapHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  recenter: () => void;
}

export interface LeafletMapProps {
  initialLat: number;
  initialLng: number;
  currentLocation: LatLng;
  heading: number;
  themeMode: ThemeMode;
  routePolyline: LatLng[];
  safetySegments: RoadSafetySegment[];
  fuelStations: FuelStation[];
  restaurants: DriverRestaurant[];
  deliveries: DeliveryLocation[];
  hazards: RoadHazard[];
  services: TruckService[];
  roadSigns: RoadSign[];
  houseNumbers: HouseNumberPoint[];
  activeTruckHeightInches?: number;
  currentRoadLabel?: string | null;
  onSelectFuel: (id: string) => void;
  onSelectFood: (id: string) => void;
  onSelectDelivery: (id: string) => void;
  onSelectHazard: (id: string) => void;
  onSelectService: (id: string) => void;
  onSelectSegment: (segmentId: string) => void;
  onCenterChange: (lat: number, lng: number) => void;
  onMapPress: () => void;
  followMode?: boolean;
  onUserPan?: () => void;
  speedMph?: number;
  nextTurnDistanceMiles?: number | null;
  hasActiveRoute?: boolean;
  activeTurn?: {
    coordinate?: LatLng;
    arrow: string;
  } | null;
}

const APPLE_WAZE_HTML = `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link href="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css" rel="stylesheet" />
  <script src="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js"></script>
  <style>
    html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: #1E293B; overflow: hidden; }
    .horizon-fade {
      position: fixed; top: 0; left: 0; right: 0; height: 150px;
      pointer-events: none; z-index: 5;
      background: linear-gradient(180deg, rgba(15,23,42,0.88) 0%, rgba(15,23,42,0.42) 52%, rgba(15,23,42,0) 100%);
    }
    .horizon-fade.day {
      background: linear-gradient(180deg, rgba(219,234,254,0.92) 0%, rgba(219,234,254,0.5) 48%, rgba(219,234,254,0) 100%);
    }
    .road-pill {
      padding: 4px 12px; border-radius: 14px;
      background: #2563EB; border: 2px solid #FFFFFF;
      color: #FFFFFF; font-family: -apple-system, BlinkMacSystemFont, sans-serif;
      font-size: 12px; font-weight: 900; white-space: nowrap;
      box-shadow: 0 4px 12px rgba(0,0,0,0.5);
    }
    .sign-clearance {
      padding: 3px 7px; border-radius: 6px;
      background: #FACC15; border: 2px solid #0F172A;
      color: #0F172A; font-family: -apple-system, BlinkMacSystemFont, sans-serif;
      font-size: 11px; font-weight: 900; white-space: nowrap;
      box-shadow: 0 3px 8px rgba(0,0,0,0.45);
    }
    .sign-clearance.danger {
      background: #DC2626; border-color: #FFFFFF; color: #FFFFFF;
    }
    .sign-regulatory {
      padding: 3px 7px; border-radius: 5px;
      background: #FFFFFF; border: 2px solid #0F172A;
      color: #0F172A; font-family: -apple-system, BlinkMacSystemFont, sans-serif;
      font-size: 11px; font-weight: 900; white-space: nowrap;
      box-shadow: 0 3px 8px rgba(0,0,0,0.45);
    }
    .sign-shield {
      padding: 3px 8px; border-radius: 8px;
      background: #1D4ED8; border: 2px solid #FFFFFF;
      border-top: 4px solid #DC2626;
      color: #FFFFFF; font-family: -apple-system, BlinkMacSystemFont, sans-serif;
      font-size: 11px; font-weight: 900; white-space: nowrap;
      box-shadow: 0 3px 8px rgba(0,0,0,0.45);
    }
    .sign-stop {
      padding: 3px 6px; border-radius: 6px;
      background: #DC2626; border: 2px solid #FFFFFF;
      color: #FFFFFF; font-family: -apple-system, BlinkMacSystemFont, sans-serif;
      font-size: 10px; font-weight: 900;
      box-shadow: 0 3px 8px rgba(0,0,0,0.45);
    }
    .sign-signal {
      font-size: 16px;
      filter: drop-shadow(0 2px 4px rgba(0,0,0,0.6));
    }
    .waze-pin {
      display: inline-flex; align-items: center; gap: 5px;
      padding: 6px 11px; border-radius: 20px;
      border: 2.5px solid #ffffff; color: #ffffff;
      font-family: -apple-system, BlinkMacSystemFont, sans-serif;
      font-size: 12px; font-weight: 800; white-space: nowrap;
      box-shadow: 0 6px 18px rgba(0,0,0,0.55);
      cursor: pointer;
    }
    .waze-circle {
      display: flex; align-items: center; justify-content: center;
      width: 40px; height: 40px; border-radius: 20px;
      border: 2.5px solid #ffffff; color: #ffffff;
      font-size: 18px;
      box-shadow: 0 6px 18px rgba(0,0,0,0.55);
      cursor: pointer;
    }
    .nav-puck-wrap {
      width: 84px; height: 84px;
      display: flex; align-items: center; justify-content: center;
      position: relative;
    }
    .nav-cone {
      position: absolute;
      top: -10px;
      width: 68px; height: 54px;
      background: radial-gradient(ellipse at bottom, rgba(50,204,254,0.48) 0%, rgba(50,204,254,0) 72%);
      clip-path: polygon(50% 100%, 5% 0%, 95% 0%);
    }
    .nav-puck-ring {
      position: absolute;
      width: 56px; height: 56px; border-radius: 28px;
      background: rgba(50, 204, 254, 0.22);
      border: 1.5px solid rgba(50, 204, 254, 0.55);
    }
    .nav-puck-core {
      width: 40px; height: 40px; border-radius: 20px;
      background: linear-gradient(135deg, #32CCFE 0%, #2563EB 100%);
      border: 3.5px solid #ffffff;
      display: flex; align-items: center; justify-content: center;
      box-shadow: 0 4px 18px rgba(50, 204, 254, 0.9);
      z-index: 2;
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <div id="horizon" class="horizon-fade"></div>
  <script>
    var currentPos = [-98.5795, 39.8283];
    var currentHeading = 0;
    var followEnabled = false;
    var hasCenteredOnRealGps = false;
    var currentMode = null;
    var mapReady = false;
    var latestPayload = null;
    var markers = [];
    var puckMarker = null;
    var lastMarkerSig = '';
    var lastHnCount = -1;
    var currentZoom = 14.9;
    var zoomTier = 'STREET';
    function computeZoomTier(z) {
      if (z < 9.5) return 'REGION';
      if (z < 12.0) return 'METRO';
      if (z < 13.8) return 'CORRIDOR';
      return 'STREET';
    }

    function post(msg) {
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify(msg));
      }
    }

    var map = new maplibregl.Map({
      container: 'map',
      style: 'https://tiles.openfreemap.org/styles/dark',
      center: currentPos,
      zoom: 14.9,
      pitch: 62,
      bearing: 75,
      antialias: true,
      attributionControl: false
    });

    map.on('error', function(e) {
      var errMsg = (e && e.error && e.error.message) ? e.error.message : JSON.stringify(e || {});
      post({ type: 'MAP_ERROR', message: errMsg });
    });

    map.on('click', function() { post({ type: 'MAP_PRESS' }); });
    map.on('dragstart', function() { post({ type: 'USER_PAN' }); });
    map.on('rotatestart', function() { post({ type: 'USER_PAN' }); });
    map.on('moveend', function() {
      var c = map.getCenter();
      post({ type: 'CENTER', lat: c.lat, lng: c.lng });
    });
    window.addEventListener('resize', function() { map.resize(); });
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(function() { map.resize(); }).observe(document.getElementById('map'));
    }
    map.on('zoomend', function() {
      currentZoom = map.getZoom();
      var nextTier = computeZoomTier(currentZoom);
      if (nextTier !== zoomTier) {
        zoomTier = nextTier;
        if (latestPayload) renderData(latestPayload);
      }
    });

    var webZoomBias = 0;
    window.mapZoomIn = function() {
      if (followEnabled) {
        webZoomBias = Math.min(3.5, webZoomBias + 1);
        window.mapRecenter(true);
        return;
      }
      map.zoomIn({ duration: 250 });
    };
    window.mapZoomOut = function() {
      if (followEnabled) {
        webZoomBias = Math.max(-7.5, webZoomBias - 1);
        window.mapRecenter(true);
        return;
      }
      map.zoomOut({ duration: 250 });
    };
    window.mapRecenter = function(preserveBias) {
      if (!preserveBias) webZoomBias = 0;
      var cam = (latestPayload && latestPayload.followCamera) || {
        center: currentPos,
        zoom: 17.2,
        pitch: 63,
        bearing: currentHeading || 0
      };
      map.easeTo({
        center: cam.center,
        zoom: Math.max(9.0, Math.min(19.5, cam.zoom + webZoomBias)),
        pitch: cam.pitch,
        bearing: cam.bearing,
        duration: 500
      });
    };

    function createCircleGeoJSON(lngLat, radiusMeters) {
      var steps = 64;
      var coords = [];
      var km = radiusMeters / 1000;
      var distX = km / (111.32 * Math.cos((lngLat[1] * Math.PI) / 180));
      var distY = km / 110.574;
      for (var i = 0; i <= steps; i++) {
        var theta = (i / steps) * (2 * Math.PI);
        coords.push([lngLat[0] + distX * Math.cos(theta), lngLat[1] + distY * Math.sin(theta)]);
      }
      return {
        type: 'FeatureCollection',
        features: [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [coords] } }]
      };
    }

    function enhanceStyle() {
      try {
        map.setLight({ anchor: 'viewport', color: '#CBD5E1', intensity: 0.35, position: [1.5, 210, 45] });
      } catch (e) {}
      var style = map.getStyle();
      if (!style || !style.layers) return;

      // Keep base style clean & low-clutter (Waze / Apple Maps dark nav aesthetic)
      style.layers.forEach(function(layer) {
        try {
          if (layer.id === 'background' && layer.type === 'background') {
            map.setPaintProperty(layer.id, 'background-color', currentMode === 'day' ? '#E2E8F0' : '#162032');
          }
          if (layer.id !== '3d-buildings' && layer.id.indexOf('building') !== -1 && layer.type === 'fill') {
            map.setLayoutProperty(layer.id, 'visibility', 'none');
          }
          if (
            layer.id.indexOf('railway') !== -1 ||
            layer.id.indexOf('landuse_residential') !== -1 ||
            layer.id.indexOf('landcover_wood') !== -1
          ) {
            map.setLayoutProperty(layer.id, 'visibility', 'none');
          }
          if (layer.id === 'highway_name_other') {
            map.setLayerZoomRange(layer.id, 16, 24);
          }
          if (layer.type === 'symbol' && layer.id.indexOf('highway_name') !== -1) {
            map.setPaintProperty(layer.id, 'text-opacity', 0.65);
          }
          if (layer.type === 'fill' && (layer.id.indexOf('park') !== -1 || layer.id.indexOf('grass') !== -1)) {
            map.setPaintProperty(layer.id, 'fill-color', currentMode === 'day' ? '#DCFCE7' : '#13313A');
            map.setPaintProperty(layer.id, 'fill-opacity', 0.45);
          }
          if (layer.type === 'fill' && layer.id.indexOf('water') !== -1) {
            map.setPaintProperty(layer.id, 'fill-color', currentMode === 'day' ? '#93C5FD' : '#0E2D44');
          }
          if (layer.type === 'line' && (layer.id.indexOf('highway') !== -1 || layer.id.indexOf('road') !== -1)) {
            if (layer.id.indexOf('casing') !== -1) {
              map.setPaintProperty(layer.id, 'line-color', currentMode === 'day' ? '#CBD5E1' : '#1E293B');
            } else if (layer.id.indexOf('motorway') !== -1 || layer.id.indexOf('trunk') !== -1) {
              map.setPaintProperty(layer.id, 'line-color', currentMode === 'day' ? '#FBBF24' : '#475569');
            } else if (layer.id.indexOf('primary') !== -1 || layer.id.indexOf('secondary') !== -1 || layer.id.indexOf('major') !== -1) {
              map.setPaintProperty(layer.id, 'line-color', currentMode === 'day' ? '#FFFFFF' : '#334155');
            } else {
              map.setPaintProperty(layer.id, 'line-color', currentMode === 'day' ? '#F1F5F9' : '#243247');
            }
          }
        } catch (e) {}
      });

      if (map.getLayer('3d-buildings')) return;
      var vectorSource = null;
      if (style.sources) {
        Object.keys(style.sources).forEach(function(k) {
          if (style.sources[k].type === 'vector') vectorSource = k;
        });
      }
      if (!vectorSource) return;

      var labelLayerId = null;
      for (var i = 0; i < style.layers.length; i++) {
        if (style.layers[i].type === 'symbol' && style.layers[i].layout && style.layers[i].layout['text-field']) {
          labelLayerId = style.layers[i].id;
          break;
        }
      }

      var heightExpr = [
        'coalesce',
        ['get', 'render_height'],
        ['get', 'height'],
        ['*', ['coalesce', ['get', 'levels'], 2], 4.2]
      ];
      var baseExpr = [
        'coalesce',
        ['get', 'render_min_height'],
        ['get', 'min_height'],
        0
      ];

      try {
        map.addLayer({
          id: '3d-buildings',
          source: vectorSource,
          'source-layer': 'building',
          type: 'fill-extrusion',
          minzoom: 14.85,
          paint: {
            'fill-extrusion-vertical-gradient': true,
            'fill-extrusion-color': currentMode === 'day'
              ? ['interpolate', ['linear'], heightExpr, 6, '#D8E0EA', 20, '#E2E8F0', 50, '#EDF2F7']
              : ['interpolate', ['linear'], heightExpr, 6, '#1E293B', 18, '#263449', 45, '#30425C'],
            'fill-extrusion-height': heightExpr,
            'fill-extrusion-base': baseExpr,
            'fill-extrusion-opacity': ['interpolate', ['linear'], ['zoom'], 14.85, 0.28, 15.8, 0.44, 17, 0.56]
          }
        }, labelLayerId || undefined);

        // Vector tile house numbers rendered on top of 3D buildings (only when zoomed closely)
        if (!map.getLayer('vector-housenumbers')) {
          map.addLayer({
            id: 'vector-housenumbers',
            source: vectorSource,
            'source-layer': 'housenumber',
            type: 'symbol',
            minzoom: 15.35,
            layout: {
              'text-font': ['Noto Sans Regular'],
              'text-field': ['get', 'housenumber'],
              'text-size': ['interpolate', ['linear'], ['zoom'], 15.35, 9.5, 16.5, 11.5, 18, 13.5],
              'text-padding': 2,
              'text-allow-overlap': false,
              'text-pitch-alignment': 'viewport',
              'text-rotation-alignment': 'viewport',
              'text-offset': [0, -0.65]
            },
            paint: {
              'text-color': currentMode === 'day' ? '#1E293B' : '#CBD5E1',
              'text-halo-color': currentMode === 'day' ? '#FFFFFF' : '#0F172A',
              'text-halo-width': 1.6,
              'text-opacity': ['interpolate', ['linear'], ['zoom'], 15.35, 0.60, 16.2, 0.82]
            }
          });
        }
      } catch (e) {
        post({ type: 'MAP_ERROR', message: 'enhanceStyle: ' + String(e) });
      }
    }

    function ensureLayers() {
      enhanceStyle();

      if (!map.getSource('housenumbers-src')) {
        map.addSource('housenumbers-src', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] }
        });
        map.addLayer({
          id: 'housenumbers-labels',
          type: 'symbol',
          source: 'housenumbers-src',
          minzoom: 15.35,
          layout: {
            'text-font': ['Noto Sans Regular'],
            'text-field': ['get', 'number'],
            'text-size': ['interpolate', ['linear'], ['zoom'], 15.35, 9.5, 16.5, 11.5, 18, 13.5],
            'text-allow-overlap': false,
            'text-padding': 2,
            'text-pitch-alignment': 'viewport',
            'text-rotation-alignment': 'viewport',
            'text-offset': [0, -0.65]
          },
          paint: {
            'text-color': currentMode === 'day' ? '#1E293B' : '#CBD5E1',
            'text-halo-color': currentMode === 'day' ? '#FFFFFF' : '#0F172A',
            'text-halo-width': 1.6,
            'text-opacity': ['interpolate', ['linear'], ['zoom'], 15.35, 0.60, 16.2, 0.82]
          }
        });
      }

      if (!map.getSource('radius-src')) {
        map.addSource('radius-src', {
          type: 'geojson',
          data: createCircleGeoJSON(currentPos, 1609.34)
        });
        map.addLayer({
          id: 'radius-fill',
          type: 'fill',
          source: 'radius-src',
          paint: { 'fill-color': '#32CCFE', 'fill-opacity': 0.015 }
        });
        map.addLayer({
          id: 'radius-line',
          type: 'line',
          source: 'radius-src',
          paint: { 'line-color': '#32CCFE', 'line-width': 1.2, 'line-dasharray': [4, 6], 'line-opacity': 0.2 }
        });
      }

      if (!map.getSource('safety-src')) {
        map.addSource('safety-src', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] }
        });
        map.addLayer({
          id: 'safety-lines',
          type: 'line',
          source: 'safety-src',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': ['get', 'color'],
            'line-width': 4,
            'line-offset': 11,
            'line-opacity': 0.88
          }
        });
        map.on('click', 'safety-lines', function(e) {
          if (e.features && e.features[0]) {
            post({ type: 'SELECT_SEGMENT', id: e.features[0].properties.segmentId });
          }
        });
      }

      if (!map.getSource('route-src')) {
        map.addSource('route-src', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] }
        });
        map.addLayer({
          id: 'route-glow',
          type: 'line',
          source: 'route-src',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': '#F472B6', 'line-width': 24, 'line-opacity': 0.26, 'line-blur': 6 }
        });
        map.addLayer({
          id: 'route-casing',
          type: 'line',
          source: 'route-src',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': '#86198F', 'line-width': 16, 'line-opacity': 0.98 }
        });
        map.addLayer({
          id: 'route-core',
          type: 'line',
          source: 'route-src',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': '#EC4899', 'line-width': 10, 'line-opacity': 1 }
        });
      }
    }

    function renderData(payload) {
      if (!mapReady || !payload) return;
      var prevFollow = followEnabled;
      followEnabled = Boolean(payload.followMode);
      if (payload.currentLocation) {
        var nextLng = payload.currentLocation.longitude;
        var nextLat = payload.currentLocation.latitude;
        var movedFar = Math.abs(nextLat - currentPos[1]) > 0.01 || Math.abs(nextLng - currentPos[0]) > 0.01;
        currentPos = [nextLng, nextLat];
        if (typeof payload.heading === 'number') {
          currentHeading = payload.heading;
        }
        if (!hasCenteredOnRealGps && movedFar) {
          hasCenteredOnRealGps = true;
          map.easeTo({
            center: currentPos,
            zoom: 14.9,
            pitch: 50,
            bearing: currentHeading || 0,
            duration: 450
          });
        } else if (followEnabled && payload.followCamera) {
          if (!prevFollow) webZoomBias = 0;
          map.easeTo({
            center: payload.followCamera.center,
            zoom: Math.max(9.0, Math.min(19.5, payload.followCamera.zoom + webZoomBias)),
            pitch: payload.followCamera.pitch,
            bearing: payload.followCamera.bearing,
            easing: function(t) { return !prevFollow ? t : t; },
            duration: !prevFollow ? 450 : 720
          });
        }
      }
      ensureLayers();

      if (map.getSource('radius-src')) {
        map.getSource('radius-src').setData(createCircleGeoJSON(currentPos, 1609.34));
      }

      var routePts = (payload.routePolyline || []).map(function(p) { return [p.longitude, p.latitude]; });
      if (map.getSource('route-src')) {
        map.getSource('route-src').setData({
          type: 'FeatureCollection',
          features: routePts.length > 1
            ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: routePts } }]
            : []
        });
      }

      var safetyFeatures = (payload.safetySegments || []).map(function(seg) {
        var color = seg.safetyScore >= 75 ? '#22C55E' : (seg.safetyScore >= 40 ? '#F59E0B' : '#EF4444');
        return {
          type: 'Feature',
          properties: { segmentId: seg.segmentId, color: color },
          geometry: {
            type: 'LineString',
            coordinates: seg.coordinates.map(function(p) { return [p.longitude, p.latitude]; })
          }
        };
      });
      if (map.getSource('safety-src')) {
        map.getSource('safety-src').setData({
          type: 'FeatureCollection',
          features: safetyFeatures
        });
      }

      // House numbers over 3D buildings (only update GeoJSON if list count/first element changed)
      var hnList = payload.houseNumbers || [];
      if (map.getSource('housenumbers-src') && (hnList.length !== lastHnCount || hnList.length > 0)) {
        lastHnCount = hnList.length;
        var hnFeatures = hnList.map(function(h) {
          return {
            type: 'Feature',
            properties: { number: h.number },
            geometry: { type: 'Point', coordinates: [h.longitude, h.latitude] }
          };
        });
        map.getSource('housenumbers-src').setData({
          type: 'FeatureCollection',
          features: hnFeatures
        });
      }

      // Update directional GPS puck + road shield in place (zero DOM teardown)
      if (!puckMarker) {
        var puckWrap = document.createElement('div');
        puckWrap.className = 'nav-puck-wrap';
        puckWrap.innerHTML =
          '<div class="nav-cone"></div>' +
          '<div class="nav-puck-ring"></div>' +
          '<div class="nav-puck-core">' +
          '<svg width="20" height="20" viewBox="0 0 24 24" fill="none">' +
          '<path d="M12 2L20 20L12 16L4 20L12 2Z" fill="#FFFFFF"/>' +
          '</svg></div>';
        puckMarker = new maplibregl.Marker({ element: puckWrap }).setLngLat(currentPos).addTo(map);
      } else {
        puckMarker.setLngLat(currentPos);
      }

      function computeMarkerSig(p) {
        var fuelSig = (p.fuelStations || []).map(function(f) { return f.id + ':' + f.pinLabel + ':' + f.parkingStatus; }).join(',');
        var foodSig = (p.restaurants || []).map(function(r) { return r.id; }).join(',');
        var delSig = (p.deliveries || []).map(function(d) { return d.id + ':' + d.avgWaitMinutes; }).join(',');
        var svcSig = (p.services || []).map(function(s) { return s.id; }).join(',');
        var hazSig = (p.hazards || []).map(function(h) { return h.id + ':' + h.type + ':' + h.upvotes; }).join(',');
        var signSig = (p.roadSigns || []).map(function(s) { return s.id; }).join(',');
        return [zoomTier, p.activeTruckHeightInches || 162, fuelSig, foodSig, delSig, svcSig, hazSig, signSig].join('|');
      }

      var nextSig = computeMarkerSig(payload);
      if (nextSig === lastMarkerSig) {
        return;
      }
      lastMarkerSig = nextSig;

      markers.forEach(function(m) { m.remove(); });
      markers = [];

      if (zoomTier === 'REGION') return;

      var isMetroDots = zoomTier === 'METRO';

      function addElMarker(lng, lat, el, onClick) {
        if (onClick) {
          el.addEventListener('click', function(ev) {
            ev.stopPropagation();
            onClick();
          });
        }
        var m = new maplibregl.Marker({ element: el }).setLngLat([lng, lat]).addTo(map);
        markers.push(m);
      }

      (payload.fuelStations || []).forEach(function(f) {
        var el = document.createElement('div');
        if (isMetroDots) {
          el.style.width = '12px';
          el.style.height = '12px';
          el.style.borderRadius = '6px';
          el.style.border = '2px solid #FFFFFF';
        } else {
          el.className = 'waze-pin';
          el.textContent = f.pinLabel;
        }
        el.style.background = f.parkingStatus === 'OPEN' ? '#15803D' : (f.parkingStatus === 'FILLING_UP' ? '#D97706' : '#DC2626');
        addElMarker(f.longitude, f.latitude, el, function() { post({ type: 'SELECT_FUEL', id: f.id }); });
      });

      if (zoomTier === 'STREET') {
        (payload.restaurants || []).forEach(function(r) {
          var el = document.createElement('div');
          el.className = 'waze-pin';
          el.style.background = '#EA580C';
          el.textContent = Number(r.driverRating) > 0
            ? '🍔 ' + Number(r.driverRating).toFixed(1) + '★'
            : '🍔';
          addElMarker(r.longitude, r.latitude, el, function() { post({ type: 'SELECT_FOOD', id: r.id }); });
        });

        (payload.deliveries || []).forEach(function(d) {
          var el = document.createElement('div');
          el.className = 'waze-pin';
          el.style.background = '#0284C7';
          el.textContent = '📦 ' + d.avgWaitMinutes + 'm';
          addElMarker(d.truckEntranceLng, d.truckEntranceLat, el, function() { post({ type: 'SELECT_DELIVERY', id: d.id }); });
        });

        (payload.services || []).forEach(function(s) {
          var el = document.createElement('div');
          el.className = 'waze-pin';
          el.style.background = s.tier === 'FREE_BASIC' ? '#0D9488' : (s.tier === 'FLEET' ? '#6366F1' : '#9333EA');
          el.textContent = s.tier === 'FREE_BASIC'
            ? '🆓 Free'
            : (s.tier === 'FLEET' ? '🏢 Fleet' : '💲 ' + String(s.priceLabel).split(' ')[0]);
          addElMarker(s.longitude, s.latitude, el, function() { post({ type: 'SELECT_SERVICE', id: s.id }); });
        });
      }

      (payload.hazards || []).forEach(function(h) {
        var isClosed = h.type === 'WEIGH_STATION_CLOSED';
        var isOpen = h.type === 'WEIGH_STATION_OPEN';
        var el = document.createElement('div');
        if (isMetroDots) {
          el.style.width = '12px';
          el.style.height = '12px';
          el.style.borderRadius = '6px';
          el.style.border = '2px solid #FFFFFF';
          el.style.background = isClosed ? '#15803D' : '#DC2626';
        } else if (isOpen || isClosed) {
          el.className = 'waze-pin';
          el.style.background = isClosed ? '#15803D' : '#DC2626';
          el.textContent = isClosed ? '⚖️ CLOSED' : '⚖️ OPEN';
        } else {
          el.className = 'waze-circle';
          el.style.background = '#DC2626';
          el.textContent = '⚠️';
        }
        addElMarker(h.longitude, h.latitude, el, function() { post({ type: 'SELECT_HAZARD', id: h.id }); });
      });

      if (isMetroDots) return;

      // Street & Highway Signs (decluttered: critical clearances at CORRIDOR+, full signs at STREET)
      var truckH = payload.activeTruckHeightInches || 162;
      var seenShields = {};
      var shieldCount = 0;
      var railCount = 0;
      (payload.roadSigns || []).forEach(function(sign) {
        if (zoomTier === 'CORRIDOR' && (sign.kind !== 'LOW_CLEARANCE' || !sign.heightInches || sign.heightInches > truckH)) {
          return;
        }
        if (sign.kind === 'SPEED_LIMIT' || sign.kind === 'TRAFFIC_SIGNAL' || sign.kind === 'STOP_SIGN') {
          return;
        }
        var el = document.createElement('div');
        if (sign.kind === 'LOW_CLEARANCE') {
          var tooLow = sign.heightInches && sign.heightInches <= truckH;
          el.className = tooLow ? 'sign-clearance danger' : 'sign-clearance';
          el.textContent = '↕ ' + sign.label;
        } else if (sign.kind === 'WEIGHT_LIMIT') {
          el.className = 'sign-regulatory';
          el.textContent = 'WT ' + sign.label;
        } else if (sign.kind === 'HIGHWAY_SHIELD') {
          var cleanLabel = String(sign.label || '').split(';')[0].trim();
          if (!cleanLabel || seenShields[cleanLabel] || shieldCount >= 2) return;
          seenShields[cleanLabel] = true;
          shieldCount += 1;
          el.className = 'sign-shield';
          el.textContent = cleanLabel;
        } else if (sign.kind === 'RAIL_CROSSING') {
          if (railCount >= 1) return;
          railCount += 1;
          el.className = 'sign-clearance';
          el.textContent = '✖ RR';
        } else {
          return;
        }
        addElMarker(sign.longitude, sign.latitude, el, null);
      });
    }

    map.on('load', function() {
      mapReady = true;
      currentMode = 'night';
      if (latestPayload) renderData(latestPayload);
    });

    map.on('style.load', function() {
      lastHnCount = -1;
      if (mapReady && latestPayload) renderData(latestPayload);
    });

    window.updateMapData = function(payload) {
      latestPayload = payload;
      var horizonEl = document.getElementById('horizon');
      if (horizonEl) {
        horizonEl.className = payload.themeMode === 'day' ? 'horizon-fade day' : 'horizon-fade';
      }
      if (currentMode && currentMode !== payload.themeMode) {
        currentMode = payload.themeMode;
        var nextStyle = currentMode === 'night'
          ? 'https://tiles.openfreemap.org/styles/dark'
          : 'https://tiles.openfreemap.org/styles/bright';
        map.setStyle(nextStyle);
        return;
      }
      renderData(payload);
    };
  </script>
</body>
</html>`;

const TypedWebView = WebView as unknown as React.ComponentType<any>;

const LeafletMap = React.forwardRef<LeafletMapHandle, LeafletMapProps>(
  (props, ref) => {
    if (isNativeMapLibreAvailable()) {
      return <NativeMapLibreView ref={ref} {...props} />;
    }

    const webViewRef = useRef<any>(null);

    useImperativeHandle(ref, () => ({
      zoomIn: () => {
        webViewRef.current?.injectJavaScript('window.mapZoomIn && window.mapZoomIn(); true;');
      },
      zoomOut: () => {
        webViewRef.current?.injectJavaScript('window.mapZoomOut && window.mapZoomOut(); true;');
      },
      recenter: () => {
        webViewRef.current?.injectJavaScript('window.mapRecenter && window.mapRecenter(); true;');
      },
    }));

    const followCamera = useMemo(
      () =>
        computeFollowCameraTarget({
          currentLocation: props.currentLocation,
          heading: props.heading,
          speedMph: props.speedMph,
          nextTurnDistanceMiles: props.nextTurnDistanceMiles,
          hasActiveRoute: props.hasActiveRoute,
        }),
      [
        props.currentLocation,
        props.heading,
        props.speedMph,
        props.nextTurnDistanceMiles,
        props.hasActiveRoute,
      ],
    );

    const payloadJson = useMemo(
      () =>
        JSON.stringify({
          themeMode: props.themeMode,
          currentLocation: props.currentLocation,
          heading: props.heading,
          routePolyline: props.routePolyline,
          safetySegments: props.safetySegments,
          fuelStations: props.fuelStations.map(f => ({ ...f, pinLabel: fuelPinLabel(f) })),
          restaurants: props.restaurants,
          deliveries: props.deliveries,
          hazards: props.hazards,
          services: props.services,
          roadSigns: props.roadSigns,
          houseNumbers: props.houseNumbers,
          activeTruckHeightInches: props.activeTruckHeightInches,
          currentRoadLabel: props.currentRoadLabel,
          followMode: Boolean(props.followMode),
          followCamera,
        }),
      [
        props.themeMode,
        props.currentLocation,
        props.heading,
        props.routePolyline,
        props.safetySegments,
        props.fuelStations,
        props.restaurants,
        props.deliveries,
        props.hazards,
        props.services,
        props.roadSigns,
        props.houseNumbers,
        props.activeTruckHeightInches,
        props.currentRoadLabel,
        props.followMode,
        followCamera,
      ],
    );

    const syncToWebView = () => {
      webViewRef.current?.injectJavaScript(
        `window.updateMapData && window.updateMapData(${payloadJson}); true;`,
      );
    };

    useEffect(() => {
      syncToWebView();
    }, [payloadJson]);

    const handleMessage = (event: WebViewMessageEvent) => {
      try {
        const msg = JSON.parse(event.nativeEvent.data);
        switch (msg.type) {
          case 'SELECT_FUEL':
            props.onSelectFuel(msg.id);
            break;
          case 'SELECT_FOOD':
            props.onSelectFood(msg.id);
            break;
          case 'SELECT_DELIVERY':
            props.onSelectDelivery(msg.id);
            break;
          case 'SELECT_HAZARD':
            props.onSelectHazard(msg.id);
            break;
          case 'SELECT_SERVICE':
            props.onSelectService(msg.id);
            break;
          case 'SELECT_SEGMENT':
            props.onSelectSegment(msg.id);
            break;
          case 'CENTER':
            props.onCenterChange(msg.lat, msg.lng);
            break;
          case 'MAP_PRESS':
            props.onMapPress();
            break;
          case 'USER_PAN':
            props.onUserPan?.();
            break;
          case 'MAP_ERROR':
            console.warn('[MapLibre]', msg.message);
            break;
        }
      } catch {
        // Ignore malformed messages
      }
    };

    return (
      <View
        style={styles.container}
        onLayout={() => {
          webViewRef.current?.injectJavaScript('window.map && window.map.resize(); true;');
        }}
      >
        <TypedWebView
          ref={webViewRef}
          source={{ html: APPLE_WAZE_HTML }}
          style={styles.webview}
          onLoadEnd={syncToWebView}
          onMessage={handleMessage}
          javaScriptEnabled
          domStorageEnabled
          originWhitelist={['*']}
        />
      </View>
    );
  },
);

export default LeafletMap;

const styles = StyleSheet.create({
  container: { flex: 1 },
  webview: { flex: 1, backgroundColor: '#0B1220' },
});
