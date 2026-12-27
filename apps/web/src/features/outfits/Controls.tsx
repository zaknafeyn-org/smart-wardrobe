import { Button } from '@smart-wardrobe/ui'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  ChevronsDown,
  ChevronsUp,
  FlipHorizontal2,
  Maximize,
  Minus,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { Order } from '@smart-wardrobe/outfit-editor'

export const ROTATE_STEP = 15
export const SCALE_STEP = 1.1
export const MOVE_STEP = 0.02

function Tool({
  label,
  onClick,
  disabled,
  icon,
}: {
  label: string
  onClick: () => void
  disabled?: boolean
  icon: ReactNode
}) {
  return (
    <Button onClick={onClick} disabled={disabled} aria-label={label} title={label} className="px-2">
      {icon}
    </Button>
  )
}
const Group = ({ label, children }: { label: string; children: ReactNode }) => (
  <div role="group" aria-label={label} className="flex flex-wrap gap-1">
    {children}
  </div>
)

export interface ControlActions {
  undo(): void
  redo(): void
  flip(): void
  rotate(deg: number): void
  scale(f: number): void
  nudge(dx: number, dy: number): void
  order(to: Order): void
  remove(): void
  zoom(f: number): void
  fit(): void
}

export function Controls({
  a,
  hasSelection,
  canUndo,
  canRedo,
}: {
  a: ControlActions
  hasSelection: boolean
  canUndo: boolean
  canRedo: boolean
}) {
  const { t } = useTranslation()
  const e = (k: string) => t(`outfits.editor.${k}`)
  const off = !hasSelection
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-2" data-testid="controls">
      <Group label={e('history')}>
        <Tool label={e('undo')} onClick={a.undo} disabled={!canUndo} icon={<Undo2 aria-hidden size={18} />} />
        <Tool label={e('redo')} onClick={a.redo} disabled={!canRedo} icon={<Redo2 aria-hidden size={18} />} />
      </Group>
      <Group label={e('controls')}>
        <Tool
          label={e('rotateLeft')}
          onClick={() => a.rotate(-ROTATE_STEP)}
          disabled={off}
          icon={<RotateCcw aria-hidden size={18} />}
        />
        <Tool
          label={e('rotateRight')}
          onClick={() => a.rotate(ROTATE_STEP)}
          disabled={off}
          icon={<RotateCw aria-hidden size={18} />}
        />
        <Tool
          label={e('bigger')}
          onClick={() => a.scale(SCALE_STEP)}
          disabled={off}
          icon={<Plus aria-hidden size={18} />}
        />
        <Tool
          label={e('smaller')}
          onClick={() => a.scale(1 / SCALE_STEP)}
          disabled={off}
          icon={<Minus aria-hidden size={18} />}
        />
        <Tool
          label={e('flip')}
          onClick={a.flip}
          disabled={off}
          icon={<FlipHorizontal2 aria-hidden size={18} />}
        />
        <Tool label={e('remove')} onClick={a.remove} disabled={off} icon={<Trash2 aria-hidden size={18} />} />
      </Group>
      <Group label={e('arrange')}>
        <Tool
          label={e('moveLeft')}
          onClick={() => a.nudge(-MOVE_STEP, 0)}
          disabled={off}
          icon={<ArrowLeft aria-hidden size={18} />}
        />
        <Tool
          label={e('moveRight')}
          onClick={() => a.nudge(MOVE_STEP, 0)}
          disabled={off}
          icon={<ArrowRight aria-hidden size={18} />}
        />
        <Tool
          label={e('moveUp')}
          onClick={() => a.nudge(0, -MOVE_STEP)}
          disabled={off}
          icon={<ArrowUp aria-hidden size={18} />}
        />
        <Tool
          label={e('moveDown')}
          onClick={() => a.nudge(0, MOVE_STEP)}
          disabled={off}
          icon={<ArrowDown aria-hidden size={18} />}
        />
        <Tool
          label={e('front')}
          onClick={() => a.order('front')}
          disabled={off}
          icon={<ChevronsUp aria-hidden size={18} />}
        />
        <Tool
          label={e('forward')}
          onClick={() => a.order('forward')}
          disabled={off}
          icon={<ChevronUp aria-hidden size={18} />}
        />
        <Tool
          label={e('backward')}
          onClick={() => a.order('backward')}
          disabled={off}
          icon={<ChevronDown aria-hidden size={18} />}
        />
        <Tool
          label={e('back')}
          onClick={() => a.order('back')}
          disabled={off}
          icon={<ChevronsDown aria-hidden size={18} />}
        />
      </Group>
      <Group label={e('viewControls')}>
        <Tool label={e('zoomIn')} onClick={() => a.zoom(1.25)} icon={<ZoomIn aria-hidden size={18} />} />
        <Tool label={e('zoomOut')} onClick={() => a.zoom(0.8)} icon={<ZoomOut aria-hidden size={18} />} />
        <Tool label={e('zoomReset')} onClick={a.fit} icon={<Maximize aria-hidden size={18} />} />
      </Group>
    </div>
  )
}
