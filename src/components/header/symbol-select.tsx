import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

interface SymbolSelectProps {
  symbols: string[]
  value: string
  onChange: (symbol: string) => void
  className?: string
}

/**
 * Component A (selector part) — shadcn Select bound to the active portfolio
 * asset. Drives the tracked symbol used by the live chart / detail view.
 */
export function SymbolSelect({ symbols, value, onChange, className }: SymbolSelectProps) {
  if (!symbols.length) return null
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className={className} aria-label="Active asset">
        <SelectValue placeholder="Select asset" />
      </SelectTrigger>
      <SelectContent>
        {symbols.map((s) => (
          <SelectItem key={s} value={s}>
            {s.toUpperCase()}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
