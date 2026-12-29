import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CheckGroup } from './ItemFields'
import { paletteSwatches } from './palette-swatches'

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }))
vi.mock('../categories', () => ({ displayName: () => '' }))

const swatch = (name: string) =>
  screen.getByRole('checkbox', { name }).parentElement!.querySelector<HTMLElement>('[aria-hidden]')!

describe('CheckGroup swatches', () => {
  afterEach(cleanup)

  it('shows a swatch in place of the name, which stays the tooltip and accessible name', () => {
    const onToggle = vi.fn()
    render(
      <CheckGroup
        legend="Common colors"
        options={[
          { value: 'blue', label: 'Blue', swatch: paletteSwatches.blue, swatchOnly: true },
          {
            value: 'multicolor',
            label: 'Multicolor',
            swatch: paletteSwatches.multicolor,
            swatchOnly: true,
            round: true,
          },
        ]}
        value={['multicolor']}
        onToggle={onToggle}
      />,
    )
    expect(screen.getByTitle('Blue').querySelector('.sr-only')?.textContent).toBe('Blue')
    expect(swatch('Blue').className).toContain('rounded-sm')
    expect(swatch('Multicolor').className).toContain('rounded-full')
    expect(paletteSwatches.multicolor).toContain('gradient')
    expect((screen.getByRole('checkbox', { name: 'Multicolor' }) as HTMLInputElement).checked).toBe(true)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Blue' }))
    expect(onToggle).toHaveBeenCalledWith('blue')
  })

  it('keeps the visible name for other options', () => {
    render(
      <CheckGroup
        legend="Your colors"
        options={[{ value: 'x', label: 'Teal', swatch: '#008080' }]}
        value={[]}
        onToggle={() => {}}
      />,
    )
    expect(screen.getByText('Teal').className).not.toContain('sr-only')
    expect(screen.queryByTitle('Teal')).toBeNull()
  })
})
