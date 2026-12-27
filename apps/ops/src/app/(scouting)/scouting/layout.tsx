import type { ReactNode } from 'react'
import { MatchOpening } from './MatchOpening'

// Keep the selected match mounted across the loading boundary and report route.
export default function MatchesLayout({ children }: { children: ReactNode }) {
  return <MatchOpening>{children}</MatchOpening>
}
