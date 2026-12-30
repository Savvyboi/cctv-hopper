import { useMemo, useState } from 'react';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { ShieldCheck } from 'lucide-react';
import { MapView } from './components/Map/MapView';
import { ToastContainer } from './components/Layout/ToastContainer';
import { useCameraData } from './hooks/useCameraData';
import { useAppStore } from './store/useAppStore';
import { filterCameras } from './types/surveillance';

export default function App() {
  const [mapInstance, setMapInstance] = useState<MapLibreMap | null>(null);
  const camerasRecord = useAppStore((s) => s.cameras);
  const filter = useAppStore((s) => s.filter);
  const searchQuery = useAppStore((s) => s.searchQuery);

  useCameraData(mapInstance);

  const allCameras = useMemo(() => Object.values(camerasRecord), [camerasRecord]);
  const visibleCameras = useMemo(
    () => filterCameras(allCameras, filter, searchQuery),
    [allCameras, filter, searchQuery],
  );

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-slate-950">
      <MapView cameras={visibleCameras} onMapReady={setMapInstance} />

      <div className="pointer-events-none fixed left-3 top-3 z-20 flex items-center gap-2 rounded-xl border border-slate-200/80 bg-white/95 px-3 py-2 text-slate-900 shadow-lg backdrop-blur">
        <ShieldCheck className="h-5 w-5 text-amber-600" aria-hidden="true" />
        <span className="text-sm font-semibold tracking-tight">CCTV Hopper</span>
      </div>

      <ToastContainer />
    </main>
  );
}
