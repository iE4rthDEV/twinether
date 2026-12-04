import type { BackendApi } from '../shared/backend'

declare global {
  interface Window {
    backend: BackendApi
  }
}
