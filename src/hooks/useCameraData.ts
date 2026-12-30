import { useCallback, useEffect, useRef } from 'react';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { fetchCamerasInBbox, isBboxCached } from '../api/overpass';
import { useAppStore } from '../store/useAppStore';
import type { BoundingBox } from '../types/surveillance';

export const MIN_FETCH_ZOOM = 14;
export const FETCH_DEBOUNCE_MS = 600;

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

function getMapBbox(map: MapLibreMap): BoundingBox {
  const bounds = map.getBounds();
  return {
    south: bounds.getSouth(),
    west: bounds.getWest(),
    north: bounds.getNorth(),
    east: bounds.getEast(),
  };
}

export function useCameraData(map: MapLibreMap | null): { refreshCurrentViewport: () => void } {
  const mergeCameras = useAppStore((state) => state.mergeCameras);
  const setLoadingCameras = useAppStore((state) => state.setLoadingCameras);
  const setMapZoom = useAppStore((state) => state.setMapZoom);
  const addToast = useAppStore((state) => state.addToast);

  const mapRef = useRef<MapLibreMap | null>(map);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  mapRef.current = map;

  const cancelPending = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    if (abortControllerRef.current !== null) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  }, []);

  const executeFetch = useCallback(
    async (targetMap: MapLibreMap, force: boolean) => {
      const zoom = targetMap.getZoom();
      setMapZoom(zoom);

      if (zoom < MIN_FETCH_ZOOM) {
        cancelPending();
        setLoadingCameras(false);
        return;
      }

      const bbox = getMapBbox(targetMap);
      if (!force && isBboxCached(bbox)) {
        return;
      }

      if (abortControllerRef.current !== null) {
        abortControllerRef.current.abort();
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;
      setLoadingCameras(true);

      try {
        const result = await fetchCamerasInBbox(bbox, {
          signal: controller.signal,
          force,
          onRetry: (_attempt, status, delayMs) => {
            const seconds = Math.max(1, Math.round(delayMs / 1000));
            addToast(
              'warning',
              `Overpass API returned ${status}. Retrying in ${seconds}s...`,
            );
          },
        });

        if (controller.signal.aborted) {
          return;
        }

        if (!result.fromCache) {
          mergeCameras(result.nodes);
        }
      } catch (error) {
        if (controller.signal.aborted || isAbortError(error)) {
          return;
        }

        const message =
          error instanceof Error
            ? error.message
            : 'Failed to load surveillance cameras from Overpass API.';
        addToast('error', message);
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
          setLoadingCameras(false);
        }
      }
    },
    [addToast, cancelPending, mergeCameras, setLoadingCameras, setMapZoom],
  );

  const scheduleFetch = useCallback(
    (targetMap: MapLibreMap) => {
      const zoom = targetMap.getZoom();
      setMapZoom(zoom);
      cancelPending();

      if (zoom < MIN_FETCH_ZOOM) {
        setLoadingCameras(false);
        return;
      }

      setLoadingCameras(false);
      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        void executeFetch(targetMap, false);
      }, FETCH_DEBOUNCE_MS);
    },
    [cancelPending, executeFetch, setLoadingCameras, setMapZoom],
  );

  useEffect(() => {
    if (map === null) {
      cancelPending();
      setLoadingCameras(false);
      return;
    }

    const handleMoveEnd = (): void => {
      scheduleFetch(map);
    };

    map.on('moveend', handleMoveEnd);
    void executeFetch(map, false);

    return () => {
      map.off('moveend', handleMoveEnd);
      cancelPending();
      setLoadingCameras(false);
    };
  }, [cancelPending, executeFetch, map, scheduleFetch, setLoadingCameras]);

  const refreshCurrentViewport = useCallback(() => {
    const targetMap = mapRef.current;
    if (targetMap === null) {
      return;
    }

    cancelPending();
    void executeFetch(targetMap, true);
  }, [cancelPending, executeFetch]);

  return { refreshCurrentViewport };
}
