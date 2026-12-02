/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_PUBLIC_MODE?: '1' | 'true';
  readonly VITE_PUBLIC_EVIDENCE_URL?: string;
  readonly VITE_REPO_URL?: string;
  readonly VITE_COMMIT?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
