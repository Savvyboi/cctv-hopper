/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_OSM_API_URL?: string;
  readonly VITE_OVERPASS_URL?: string;
  readonly VITE_OSM_CLIENT_ID?: string;
  readonly VITE_OSM_REDIRECT_URI?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
