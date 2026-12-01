import type { FlashDropApi } from '../electron/preload'

declare global {
  interface Window {
    flashdrop: FlashDropApi
  }
}

export {}
