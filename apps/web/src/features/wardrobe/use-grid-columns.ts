import { useEffect, useState } from 'react'

export interface ColumnPrefs {
  columns_phone: number
  columns_tablet: number
  columns_desktop: number
}
/** Design system breakpoints: under 768 phone, 768-1023 tablet, 1024+ desktop. */
export function columnsFor(width: number, p: ColumnPrefs): number {
  return width < 768 ? p.columns_phone : width < 1024 ? p.columns_tablet : p.columns_desktop
}
export function useGridColumns(p: ColumnPrefs): number {
  const [w, setW] = useState(() => window.innerWidth)
  useEffect(() => {
    const on = () => setW(window.innerWidth)
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return columnsFor(w, p)
}
