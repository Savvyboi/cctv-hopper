import { create } from 'zustand';
import type {
  CameraFilter,
  OsmUser,
  SurveillanceNode,
  ToastMessage,
} from '../types/surveillance';

export const PRIVACY_STORAGE_KEY = 'cctv_hopper_privacy_accepted';

const MAX_TOASTS = 5;

let flyToNonce = 0;
let toastSequence = 0;

function readInitialPrivacyAccepted(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(PRIVACY_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function persistPrivacyAccepted(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PRIVACY_STORAGE_KEY, '1');
    }
  } catch {
    // Ignore storage access errors (e.g. private browsing restrictions).
  }
}

function createToastId(): string {
  toastSequence += 1;
  return `toast-${Date.now()}-${toastSequence}`;
}

export interface AppState {
  cameras: Record<number, SurveillanceNode>;
  selectedCameraId: number | null;
  filter: CameraFilter;
  searchQuery: string;
  showFov: boolean;
  mapZoom: number;
  isLoadingCameras: boolean;
  editMode: 'none' | 'add' | 'edit';
  draftCoords: { lat: number; lon: number } | null;
  flyToTarget: { lat: number; lon: number; zoom?: number; nonce: number } | null;
  auth: {
    isConfigured: boolean;
    isAuthenticated: boolean;
    user: OsmUser | null;
    isLoading: boolean;
  };
  privacyAccepted: boolean;
  privacyModalOpen: boolean;
  pendingAction: (() => void) | null;
  toasts: ToastMessage[];

  mergeCameras: (nodes: SurveillanceNode[]) => void;
  upsertCamera: (node: SurveillanceNode) => void;
  selectCamera: (id: number | null) => void;
  setFilter: (filter: CameraFilter) => void;
  setSearchQuery: (query: string) => void;
  toggleFov: () => void;
  setMapZoom: (zoom: number) => void;
  setLoadingCameras: (loading: boolean) => void;
  startAddMode: (coords?: { lat: number; lon: number } | null) => void;
  startEditMode: (nodeId: number) => void;
  cancelEditMode: () => void;
  setDraftCoords: (coords: { lat: number; lon: number } | null) => void;
  requestFlyTo: (lat: number, lon: number, zoom?: number) => void;
  setAuthState: (patch: Partial<AppState['auth']>) => void;
  openPrivacyModal: () => void;
  closePrivacyModal: () => void;
  acceptPrivacy: () => void;
  requirePrivacyThen: (action: () => void) => void;
  addToast: (type: ToastMessage['type'], message: string) => void;
  dismissToast: (id: string) => void;
}

export const useAppStore = create<AppState>((set, get) => ({
  cameras: {},
  selectedCameraId: null,
  filter: 'all',
  searchQuery: '',
  showFov: true,
  mapZoom: 15,
  isLoadingCameras: false,
  editMode: 'none',
  draftCoords: null,
  flyToTarget: null,
  auth: {
    isConfigured: false,
    isAuthenticated: false,
    user: null,
    isLoading: false,
  },
  privacyAccepted: readInitialPrivacyAccepted(),
  privacyModalOpen: false,
  pendingAction: null,
  toasts: [],

  mergeCameras: (nodes) => {
    if (nodes.length === 0) {
      return;
    }

    set((state) => {
      const next: Record<number, SurveillanceNode> = { ...state.cameras };
      for (const node of nodes) {
        next[node.id] = node;
      }
      return { cameras: next };
    });
  },

  upsertCamera: (node) => {
    set((state) => ({
      cameras: {
        ...state.cameras,
        [node.id]: node,
      },
    }));
  },

  selectCamera: (id) => set({ selectedCameraId: id }),

  setFilter: (filter) => set({ filter }),

  setSearchQuery: (query) => set({ searchQuery: query }),

  toggleFov: () => set((state) => ({ showFov: !state.showFov })),

  setMapZoom: (zoom) => set({ mapZoom: zoom }),

  setLoadingCameras: (loading) => set({ isLoadingCameras: loading }),

  startAddMode: (coords) =>
    set({
      editMode: 'add',
      selectedCameraId: null,
      draftCoords: coords ?? null,
    }),

  startEditMode: (nodeId) =>
    set({
      editMode: 'edit',
      selectedCameraId: nodeId,
    }),

  cancelEditMode: () =>
    set({
      editMode: 'none',
      draftCoords: null,
    }),

  setDraftCoords: (coords) => set({ draftCoords: coords }),

  requestFlyTo: (lat, lon, zoom) => {
    flyToNonce += 1;
    set({
      flyToTarget:
        zoom !== undefined
          ? { lat, lon, zoom, nonce: flyToNonce }
          : { lat, lon, nonce: flyToNonce },
    });
  },

  setAuthState: (patch) =>
    set((state) => ({
      auth: {
        ...state.auth,
        ...patch,
      },
    })),

  openPrivacyModal: () => set({ privacyModalOpen: true }),

  closePrivacyModal: () => set({ privacyModalOpen: false, pendingAction: null }),

  acceptPrivacy: () => {
    persistPrivacyAccepted();
    const action = get().pendingAction;
    set({
      privacyAccepted: true,
      privacyModalOpen: false,
      pendingAction: null,
    });
    if (action) {
      action();
    }
  },

  requirePrivacyThen: (action) => {
    if (get().privacyAccepted) {
      action();
      return;
    }
    set({
      pendingAction: action,
      privacyModalOpen: true,
    });
  },

  addToast: (type, message) => {
    const nextToast: ToastMessage = {
      id: createToastId(),
      type,
      message,
    };
    set((state) => ({
      toasts: [...state.toasts, nextToast].slice(-MAX_TOASTS),
    }));
  },

  dismissToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((toast) => toast.id !== id),
    })),
}));
