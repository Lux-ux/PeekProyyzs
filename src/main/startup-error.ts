export function formatStartupError(error: unknown): string {
  if (error instanceof Error) return error.stack?.trim() || `${error.name}: ${error.message}`
  return String(error)
}
