export function useCopiar() {
  return async (texto: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(texto)
      return true
    } catch {
      return false
    }
  }
}
