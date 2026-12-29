// Treat formula-like text as text. Keep numeric values, including negative impact, numeric.
export const csvCell = (value: unknown) => {
  const text = typeof value === 'string' ? value.replace(/^[=+@\-\t\r\n]/, "'$&") : String(value ?? '')
  return '"' + text.replaceAll('"', '""') + '"'
}
