import { useMemo, useState } from 'react';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { MapView } from './components/Map/MapView';
import { TopBar } from './components/Layout/TopBar';
import { CameraDetails } from './components/Drawer/CameraDetails';
import { ToastContainer } from './components/Layout/ToastContainer';
import { useCameraData } from './hooks/useCameraData';
import { useAppStore } from './store/useAppStore';
import { filterCameras } from './types/surveillance';

export default function App() {
  const [mapInstance, setMapInstance] = useState<MapLibreMap | null>(null);
  const camerasRecord = useAppStore((s) => s.cameras);
  const selectedCameraId = useAppStore((s) => s.selectedCameraId);
  const filter = useAppStore((s) => s.filter);
  const searchQuery = useAppStore((s) => s.searchQuery);
  const selectCamera = useAppStore((s) => s.selectCamera);

  useCameraData(mapInstance);

  const allCameras = useMemo(() => Object.values(camerasRecord), [camerasRecord]);
  const visibleCameras = useMemo(
    () => filterCameras(allCameras, filter, searchQuery),
    [allCameras, filter, searchQuery],
  );

  const selectedCamera =
    selectedCameraId !== null ? camerasRecord[selectedCameraId] ?? null : null;

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-slate-950">
      <MapView cameras={visibleCameras} onMapReady={setMapInstance} />

      <TopBar />

      {selectedCamera && (
        <CameraDetails
          camera={selectedCamera}
          onClose={() => selectCamera(null)}
        />
      )}

      <ToastContainer />
    </main>
  );
}
