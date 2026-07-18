export function resolveBundledBinaryPath(moduleValue: unknown): string | null {
  if (typeof moduleValue === 'string' && moduleValue.trim()) return moduleValue
  if (
    typeof moduleValue === 'object' &&
    moduleValue !== null &&
    'default' in moduleValue &&
    typeof moduleValue.default === 'string' &&
    moduleValue.default.trim()
  ) {
    return moduleValue.default
  }
  return null
}
