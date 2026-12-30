import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  ScaleControl,
} from 'maplibre-gl';
import { Loader2, LocateFixed } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';

const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
const DEFAULT_CENTER: [number, number] = [-0.1276, 51.5072]; // London
const DEFAULT_ZOOM = 15;
const LOCATE_ZOOM = 16;

export interface MapViewProps {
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

export function MapView({ onMapReady }: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const userMarkerRef = useRef<Marker | null>(null);
  const onMapReadyRef = useRef(onMapReady);
  const mountedRef = useRef(true);

  const [isLocating, setIsLocating] = useState(false);

  const flyToTarget = useAppStore((s) => s.flyToTarget);
  const setMapZoom = useAppStore((s) => s.setMapZoom);
  const addToast = useAppStore((s) => s.addToast);

  onMapReadyRef.current = onMapReady;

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

    const handleLoad = () => {
      syncZoom();
      onMapReadyRef.current?.(map);
    };

    map.on('load', handleLoad);
    map.on('moveend', syncZoom);

    mapRef.current = map;

    return () => {
      mountedRef.current = false;
      map.off('load', handleLoad);
      map.off('moveend', syncZoom);
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      onMapReadyRef.current?.(null);
      map.remove();
      mapRef.current = null;
    };
  }, [setMapZoom]);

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
