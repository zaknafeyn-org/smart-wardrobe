import * as RadixDialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import type { ReactNode } from 'react'

export interface DialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  closeLabel: string
  /** Called when focus would return; lets the app restore focus to the exact opener. */
  onCloseAutoFocus?: (event: Event) => void
  children: ReactNode
}

/** Modal with trapped focus, Escape to close and a required accessible title. */
export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  closeLabel,
  onCloseAutoFocus,
  children,
}: DialogProps) {
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 bg-black/50" />
        <RadixDialog.Content
          onCloseAutoFocus={onCloseAutoFocus}
          aria-describedby={description ? undefined : undefined}
          className="fixed inset-x-0 bottom-0 top-12 overflow-y-auto rounded-t-card bg-surface p-4 text-fg md:inset-x-auto md:bottom-auto md:left-1/2 md:top-1/2 md:max-h-[85vh] md:w-[40rem] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-card"
        >
          <div className="flex items-start justify-between gap-2">
            <RadixDialog.Title className="font-display text-xl">{title}</RadixDialog.Title>
            <RadixDialog.Close
              aria-label={closeLabel}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-card"
            >
              <X aria-hidden size={20} />
            </RadixDialog.Close>
          </div>
          {description ? (
            <RadixDialog.Description className="text-muted text-sm">{description}</RadixDialog.Description>
          ) : null}
          {children}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}
