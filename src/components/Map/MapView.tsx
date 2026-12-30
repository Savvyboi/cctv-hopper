import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Map as MapLibreMap,
  type MapLayerMouseEvent,
  type MapMouseEvent,
  Marker,
  NavigationControl,
  ScaleControl,
} from 'maplibre-gl';
import { Loader2, LocateFixed, ZoomIn } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import type { SurveillanceNode } from '../../types/surveillance';
import { MIN_FETCH_ZOOM } from '../../hooks/useCameraData';
import {
  CAMERA_LAYER_ID,
  ensureCameraLayers,
  setFovVisibility,
  updateCameraLayerData,
} from './CameraLayer';

const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
const DEFAULT_CENTER: [number, number] = [-0.1276, 51.5072]; // London
const DEFAULT_ZOOM = 15;
const LOCATE_ZOOM = 16;

export interface MapViewProps {
  cameras: SurveillanceNode[];
  onMapReady?: (map: MapLibreMap | null) => void;
}

function createUserLocationElement(): HTMLDivElement {
  const root = document.createElement('div');
  root.className = 'pointer-events-none';
  root.setAttribute('aria-label', 'Your current location');
  root.setAttribute('role', 'img');

  const inner = document.createElement('div');
  inner.className = 'relative flex h-6 w-6 items-center justify-center';

  const pulse = document.createElement('span');
  pulse.className =
    'absolute inline-flex h-full w-full animate-ping rounded-full bg-sky-400/75';

  const dot = document.createElement('span');
  dot.className =
    'relative inline-flex h-3.5 w-3.5 rounded-full border-2 border-white bg-sky-500 shadow-md';

  inner.appendChild(pulse);
  inner.appendChild(dot);
  root.appendChild(inner);

  return root;
}

function getGeolocationErrorMessage(error: GeolocationPositionError): string {
  switch (error.code) {
    case error.PERMISSION_DENIED:
      return 'Location permission denied. Enable location access in your browser to center the map on you.';
    case error.POSITION_UNAVAILABLE:
      return 'Unable to determine your location. Position information is unavailable.';
    case error.TIMEOUT:
      return 'Location request timed out. Please try again.';
    default:
      return 'Unable to retrieve your current location.';
  }
}

export function MapView({ cameras, onMapReady }: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const mapLoadedRef = useRef(false);
  const userMarkerRef = useRef<Marker | null>(null);
  const draftMarkerRef = useRef<Marker | null>(null);
  const onMapReadyRef = useRef(onMapReady);
  const camerasRef = useRef(cameras);
  const mountedRef = useRef(true);

  const [isLocating, setIsLocating] = useState(false);

  const flyToTarget = useAppStore((s) => s.flyToTarget);
  const selectedCameraId = useAppStore((s) => s.selectedCameraId);
  const showFov = useAppStore((s) => s.showFov);
  const editMode = useAppStore((s) => s.editMode);
  const draftCoords = useAppStore((s) => s.draftCoords);
  const mapZoom = useAppStore((s) => s.mapZoom);
  const isLoadingCameras = useAppStore((s) => s.isLoadingCameras);
  const setMapZoom = useAppStore((s) => s.setMapZoom);
  const selectCamera = useAppStore((s) => s.selectCamera);
  const setDraftCoords = useAppStore((s) => s.setDraftCoords);
  const addToast = useAppStore((s) => s.addToast);

  onMapReadyRef.current = onMapReady;
  camerasRef.current = cameras;

  useEffect(() => {
    mountedRef.current = true;
    const container = containerRef.current;
    if (!container) return;

    const map = new MapLibreMap({
      container,
      style: MAP_STYLE_URL,
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
      attributionControl: { compact: true },
    });

    map.addControl(
      new NavigationControl({ showCompass: true, showZoom: true }),
      'bottom-right',
    );
    map.addControl(new ScaleControl({ unit: 'metric' }), 'bottom-left');

    const syncZoom = () => {
      setMapZoom(map.getZoom());
    };

    const handleCameraClick = (e: MapLayerMouseEvent) => {
      if (useAppStore.getState().editMode === 'add') return;
      const feature = e.features?.[0];
      const rawId = feature?.properties?.id;
      const numericId = typeof rawId === 'number' ? rawId : Number(rawId);
      if (Number.isFinite(numericId)) {
        selectCamera(numericId);
      }
    };

    const handleMapClick = (e: MapMouseEvent) => {
      const currentState = useAppStore.getState();
      if (currentState.editMode === 'add') {
        setDraftCoords({ lat: e.lngLat.lat, lon: e.lngLat.lng });
        return;
      }
      if (!map.getLayer(CAMERA_LAYER_ID)) return;

      const hits = map.queryRenderedFeatures(e.point, {
        layers: [CAMERA_LAYER_ID],
      });
      if (hits.length === 0) {
        selectCamera(null);
      }
    };

    const handleMouseEnter = () => {
      if (useAppStore.getState().editMode !== 'add') {
        map.getCanvas().style.cursor = 'pointer';
      }
    };

    const handleMouseLeave = () => {
      map.getCanvas().style.cursor =
        useAppStore.getState().editMode === 'add' ? 'crosshair' : '';
    };

    const handleLoad = () => {
      mapLoadedRef.current = true;
      ensureCameraLayers(map);
      updateCameraLayerData(
        map,
        camerasRef.current,
        useAppStore.getState().selectedCameraId,
      );
      setFovVisibility(map, useAppStore.getState().showFov);
      syncZoom();
      onMapReadyRef.current?.(map);
    };

    map.on('load', handleLoad);
    map.on('moveend', syncZoom);
    map.on('click', CAMERA_LAYER_ID, handleCameraClick);
    map.on('click', handleMapClick);
    map.on('mouseenter', CAMERA_LAYER_ID, handleMouseEnter);
    map.on('mouseleave', CAMERA_LAYER_ID, handleMouseLeave);

    mapRef.current = map;

    return () => {
      mountedRef.current = false;
      mapLoadedRef.current = false;
      map.off('load', handleLoad);
      map.off('moveend', syncZoom);
      map.off('click', CAMERA_LAYER_ID, handleCameraClick);
      map.off('click', handleMapClick);
      map.off('mouseenter', CAMERA_LAYER_ID, handleMouseEnter);
      map.off('mouseleave', CAMERA_LAYER_ID, handleMouseLeave);
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      draftMarkerRef.current?.remove();
      draftMarkerRef.current = null;
      onMapReadyRef.current?.(null);
      map.remove();
      mapRef.current = null;
    };
  }, [selectCamera, setDraftCoords, setMapZoom]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    map.getCanvas().style.cursor = editMode === 'add' ? 'crosshair' : '';

    if (editMode !== 'add' || !draftCoords) {
      draftMarkerRef.current?.remove();
      draftMarkerRef.current = null;
      return;
    }

    if (!draftMarkerRef.current) {
      const marker = new Marker({ color: '#f59e0b', draggable: true })
        .setLngLat([draftCoords.lon, draftCoords.lat])
        .addTo(map);
      marker.on('dragend', () => {
        const lngLat = marker.getLngLat();
        setDraftCoords({ lat: lngLat.lat, lon: lngLat.lng });
      });
      draftMarkerRef.current = marker;
    } else {
      draftMarkerRef.current.setLngLat([draftCoords.lon, draftCoords.lat]);
    }
  }, [draftCoords, editMode, setDraftCoords]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current) return;
    updateCameraLayerData(map, cameras, selectedCameraId);
  }, [cameras, selectedCameraId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoadedRef.current) return;
    setFovVisibility(map, showFov);
  }, [showFov]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyToTarget) return;

    map.flyTo({
      center: [flyToTarget.lon, flyToTarget.lat],
      zoom: flyToTarget.zoom ?? Math.max(map.getZoom(), LOCATE_ZOOM),
      essential: true,
    });
  }, [flyToTarget]);

  const handleLocateMe = useCallback(() => {
    if (isLocating) return;

    if (!('geolocation' in navigator) || !navigator.geolocation) {
      addToast('warning', 'Geolocation is not supported by your browser.');
      return;
    }

    setIsLocating(true);

    // Strictly user-initiated on button click; coordinates are ephemeral and never stored or transmitted.
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (!mountedRef.current) return;
        setIsLocating(false);

        const map = mapRef.current;
        if (!map) return;

        const { latitude, longitude } = position.coords;

        if (!userMarkerRef.current) {
          userMarkerRef.current = new Marker({
            element: createUserLocationElement(),
            anchor: 'center',
          })
            .setLngLat([longitude, latitude])
            .addTo(map);
        } else {
          userMarkerRef.current.setLngLat([longitude, latitude]);
        }

        map.flyTo({
          center: [longitude, latitude],
          zoom: LOCATE_ZOOM,
          essential: true,
        });
      },
      (error) => {
        if (!mountedRef.current) return;
        setIsLocating(false);
        addToast('warning', getGeolocationErrorMessage(error));
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0,
      },
    );
  }, [addToast, isLocating]);

  return (
    <div className="relative h-full w-full">
      <div
        ref={containerRef}
        className="h-full w-full"
        aria-label="Interactive street map"
      />

      {mapZoom < MIN_FETCH_ZOOM && (
        <div
          role="status"
          className="pointer-events-none absolute left-1/2 top-32 z-10 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-slate-200/90 bg-white/95 px-3.5 py-1.5 text-xs font-medium text-slate-700 shadow-md backdrop-blur md:top-[116px]"
        >
          <ZoomIn className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
          Zoom in to load cameras (zoom ≥ {MIN_FETCH_ZOOM})
        </div>
      )}

      {isLoadingCameras && mapZoom >= MIN_FETCH_ZOOM && (
        <div
          role="status"
          className="pointer-events-none absolute left-1/2 top-32 z-10 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-slate-200/90 bg-white/95 px-3.5 py-1.5 text-xs font-medium text-slate-700 shadow-md backdrop-blur md:top-[116px]"
        >
          <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-600" aria-hidden="true" />
          Loading cameras from Overpass…
        </div>
      )}

      <button
        type="button"
        onClick={handleLocateMe}
        disabled={isLocating}
        aria-label={isLocating ? 'Locating your position' : 'Locate me'}
        aria-busy={isLocating}
        title="Locate me"
        className="absolute bottom-[148px] right-[10px] z-10 flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200/90 bg-white text-slate-800 shadow-[0_4px_14px_rgba(15,23,42,0.25)] transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-1 disabled:cursor-wait disabled:opacity-80"
      >
        {isLocating ? (
          <Loader2 className="h-4 w-4 animate-spin text-sky-600" aria-hidden="true" />
        ) : (
          <LocateFixed className="h-4 w-4" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
