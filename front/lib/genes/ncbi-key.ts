import { create } from "zustand"

/**
 * The user's own NCBI API key, for FASTA downloads that spend it instead of waiting with everyone
 * else. Kept for this tab only (sessionStorage): closing the tab forgets it. It is never written
 * to localStorage, to a URL or into the remembered downloads.
 */
export const NCBI_KEY_STORAGE_KEY = "annotrieve.genes.ncbi-key.v1"
export const NCBI_SETTINGS_URL = "https://account.ncbi.nlm.nih.gov/settings/"

const FORMAT = /^[A-Za-z0-9]{20,64}$/

/** The shape the server accepts; whether NCBI takes the key is only known when it is used. */
export function looksLikeNcbiKey(raw: string): boolean {
  return FORMAT.test(raw.trim())
}

type KeyStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">

export interface NcbiKeyState {
  /** The key in use, or null. */
  key: string | null
  /** Keep a key that has the right shape; returns false (and keeps nothing) otherwise. */
  use: (raw: string) => boolean
  forget: () => void
  /** Read the key this tab already holds (after a reload). */
  restore: () => void
}

export function createNcbiKeyStore(storage: () => KeyStorage | null) {
  const attempt = <T,>(fn: (s: KeyStorage) => T): T | null => {
    try {
      const s = storage()
      return s ? fn(s) : null
    } catch {
      return null // blocked storage: the key then lasts until the next reload
    }
  }
  return create<NcbiKeyState>((set, get) => ({
    key: null,
    use: (raw) => {
      if (!looksLikeNcbiKey(raw)) return false
      const key = raw.trim()
      attempt((s) => s.setItem(NCBI_KEY_STORAGE_KEY, key))
      set({ key })
      return true
    },
    forget: () => {
      attempt((s) => s.removeItem(NCBI_KEY_STORAGE_KEY))
      set({ key: null })
    },
    restore: () => {
      if (get().key) return
      const stored = attempt((s) => s.getItem(NCBI_KEY_STORAGE_KEY))
      if (stored && looksLikeNcbiKey(stored)) set({ key: stored })
    },
  }))
}

export const useNcbiKey = createNcbiKeyStore(() => (typeof window === "undefined" ? null : window.sessionStorage))

/** The key to send with a download request now (restoring it first, if need be). */
export function currentNcbiKey(): string | null {
  useNcbiKey.getState().restore()
  return useNcbiKey.getState().key
}
