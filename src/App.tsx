import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { MapView } from './components/Map/MapView';
import { TopBar } from './components/Layout/TopBar';
import { PrivacyNotice } from './components/Layout/PrivacyNotice';
import { CameraDetails } from './components/Drawer/CameraDetails';
import {
  CameraForm,
  type CameraFormSubmitPayload,
} from './components/Drawer/CameraForm';
import { ToastContainer } from './components/Layout/ToastContainer';
import { useCameraData } from './hooks/useCameraData';
import {
  completeAuthCallbackIfPresent,
  fetchCurrentUser,
  isAuthConfigured,
  isAuthenticated,
  login,
  logout,
} from './api/auth';
import {
  createSurveillanceNode,
  updateSurveillanceNode,
  verifySurveillanceNode,
} from './api/osmWrite';
import { useAppStore } from './store/useAppStore';
import { filterCameras, type SurveillanceNode } from './types/surveillance';

export default function App() {
  const [mapInstance, setMapInstance] = useState<MapLibreMap | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const camerasRecord = useAppStore((s) => s.cameras);
  const selectedCameraId = useAppStore((s) => s.selectedCameraId);
  const filter = useAppStore((s) => s.filter);
  const searchQuery = useAppStore((s) => s.searchQuery);
  const editMode = useAppStore((s) => s.editMode);
  const draftCoords = useAppStore((s) => s.draftCoords);

  const selectCamera = useAppStore((s) => s.selectCamera);
  const upsertCamera = useAppStore((s) => s.upsertCamera);
  const startAddMode = useAppStore((s) => s.startAddMode);
  const startEditMode = useAppStore((s) => s.startEditMode);
  const cancelEditMode = useAppStore((s) => s.cancelEditMode);
  const setAuthState = useAppStore((s) => s.setAuthState);
  const openPrivacyModal = useAppStore((s) => s.openPrivacyModal);
  const requirePrivacyThen = useAppStore((s) => s.requirePrivacyThen);
  const addToast = useAppStore((s) => s.addToast);

  useCameraData(mapInstance);

  // Restore OSM OAuth 2.0 session or complete single-page PKCE callback.
  useEffect(() => {
    let active = true;
    const configured = isAuthConfigured();

    setAuthState({ isConfigured: configured, isLoading: configured });

    if (!configured) {
      setAuthState({
        isConfigured: false,
        isAuthenticated: false,
        user: null,
        isLoading: false,
      });
      return;
    }

    (async () => {
      const callbackResult = await completeAuthCallbackIfPresent();
      if (!active) return;

      if (callbackResult.error) {
        addToast('error', `OpenStreetMap sign-in failed: ${callbackResult.error}`);
      }

      const authed = isAuthenticated();
      if (!authed) {
        setAuthState({ isAuthenticated: false, user: null, isLoading: false });
        return;
      }

      try {
        const user = await fetchCurrentUser();
        if (!active) return;
        setAuthState({ isAuthenticated: true, user, isLoading: false });
        if (callbackResult.handled && !callbackResult.error) {
          addToast(
            'success',
            user
              ? `Signed in to OpenStreetMap as ${user.displayName}.`
              : 'Signed in to OpenStreetMap.',
          );
        }
      } catch (err) {
        if (!active) return;
        setAuthState({ isAuthenticated: true, user: null, isLoading: false });
        addToast(
          'warning',
          err instanceof Error
            ? `Signed in, but could not load profile: ${err.message}`
            : 'Signed in, but could not load OpenStreetMap profile.',
        );
      }
    })();

    return () => {
      active = false;
    };
  }, [addToast, setAuthState]);

  const handleLogin = useCallback(async () => {
    if (!isAuthConfigured()) {
      addToast(
        'warning',
        'Set VITE_OSM_CLIENT_ID in your .env file to enable OpenStreetMap sign-in.',
      );
      return;
    }

    setAuthState({ isLoading: true });
    try {
      await login();
    } catch (err) {
      setAuthState({ isLoading: false });
      addToast(
        'error',
        err instanceof Error ? err.message : 'Unable to start OpenStreetMap sign-in.',
      );
    }
  }, [addToast, setAuthState]);

  const handleLogout = useCallback(() => {
    logout();
    cancelEditMode();
    setAuthState({ isAuthenticated: false, user: null, isLoading: false });
    addToast('info', 'Signed out of OpenStreetMap.');
  }, [addToast, cancelEditMode, setAuthState]);

  const ensureCanContribute = useCallback((): boolean => {
    if (!isAuthConfigured()) {
      addToast(
        'warning',
        'Editing requires an OpenStreetMap OAuth 2.0 Client ID (VITE_OSM_CLIENT_ID).',
      );
      return false;
    }
    if (!isAuthenticated()) {
      addToast('warning', 'Sign in with OpenStreetMap to add, edit, or verify cameras.');
      return false;
    }
    return true;
  }, [addToast]);

  const handleAddCamera = useCallback(() => {
    requirePrivacyThen(() => {
      if (!ensureCanContribute()) return;
      startAddMode(null);
      addToast('info', 'Click anywhere on the map to place the new camera pin.');
    });
  }, [addToast, ensureCanContribute, requirePrivacyThen, startAddMode]);

  const handleEditCamera = useCallback(
    (node: SurveillanceNode) => {
      requirePrivacyThen(() => {
        if (!ensureCanContribute()) return;
        startEditMode(node.id);
      });
    },
    [ensureCanContribute, requirePrivacyThen, startEditMode],
  );

  const handleVerifyCamera = useCallback(
    (node: SurveillanceNode) => {
      requirePrivacyThen(() => {
        if (!ensureCanContribute()) return;
        void (async () => {
          setIsVerifying(true);
          try {
            const updated = await verifySurveillanceNode(node);
            upsertCamera(updated);
            addToast(
              'success',
              `Verified camera #${updated.id} (check_date: ${updated.tags.check_date}).`,
            );
          } catch (err) {
            addToast(
              'error',
              err instanceof Error
                ? `Verification failed: ${err.message}`
                : 'Verification failed. Please try again.',
            );
          } finally {
            setIsVerifying(false);
          }
        })();
      });
    },
    [addToast, ensureCanContribute, requirePrivacyThen, upsertCamera],
  );

  const allCameras = useMemo(() => Object.values(camerasRecord), [camerasRecord]);
  const visibleCameras = useMemo(
    () => filterCameras(allCameras, filter, searchQuery),
    [allCameras, filter, searchQuery],
  );

  const selectedCamera =
    selectedCameraId !== null ? camerasRecord[selectedCameraId] ?? null : null;

  const handleFormSubmit = useCallback(
    async (payload: CameraFormSubmitPayload) => {
      setIsSubmitting(true);
      try {
        if (editMode === 'add') {
          const created = await createSurveillanceNode(
            payload.lat,
            payload.lon,
            payload.tags,
            payload.comment,
          );
          upsertCamera(created);
          cancelEditMode();
          selectCamera(created.id);
          addToast('success', `Created camera node #${created.id} on OpenStreetMap.`);
        } else if (editMode === 'edit' && selectedCamera) {
          const updated = await updateSurveillanceNode(
            selectedCamera,
            payload.tags,
            payload.comment,
          );
          upsertCamera(updated);
          cancelEditMode();
          selectCamera(updated.id);
          addToast(
            'success',
            `Updated camera node #${updated.id} (v${updated.version}).`,
          );
        }
      } catch (err) {
        addToast(
          'error',
          err instanceof Error ? err.message : 'Failed to save camera to OpenStreetMap.',
        );
        throw err;
      } finally {
        setIsSubmitting(false);
      }
    },
    [addToast, cancelEditMode, editMode, selectCamera, selectedCamera, upsertCamera],
  );

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-slate-950">
      <MapView cameras={visibleCameras} onMapReady={setMapInstance} />

      <TopBar
        onAddCamera={handleAddCamera}
        onOpenPrivacy={openPrivacyModal}
        onLogin={handleLogin}
        onLogout={handleLogout}
      />

      {editMode === 'add' && (
        <CameraForm
          mode="add"
          coords={draftCoords}
          onSubmit={handleFormSubmit}
          onCancel={cancelEditMode}
          isSubmitting={isSubmitting}
        />
      )}

      {editMode === 'edit' && selectedCamera && (
        <CameraForm
          mode="edit"
          initialNode={selectedCamera}
          coords={{ lat: selectedCamera.lat, lon: selectedCamera.lon }}
          onSubmit={handleFormSubmit}
          onCancel={cancelEditMode}
          isSubmitting={isSubmitting}
        />
      )}

      {editMode === 'none' && selectedCamera && (
        <CameraDetails
          camera={selectedCamera}
          onClose={() => selectCamera(null)}
          onVerify={handleVerifyCamera}
          onEdit={handleEditCamera}
          isVerifying={isVerifying}
        />
      )}

      <PrivacyNotice />
      <ToastContainer />
    </main>
  );
}
