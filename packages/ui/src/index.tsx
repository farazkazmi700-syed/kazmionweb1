import * as RadixDialog from '@radix-ui/react-dialog'
import * as RadixTabs from '@radix-ui/react-tabs'
import { forwardRef, useRef } from 'react'
import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
} from 'react'

export function Button({
  tone = 'primary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: 'primary' | 'outline' | 'quiet'
}) {
  return (
    <button
      {...props}
      className={`ss-button ss-button--${tone} ${className}`}
    />
  )
}

type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  id: string
  label: string
  error?: string
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, error, id, ...props },
  ref,
) {
  return (
    <div className="ss-field">
      <label htmlFor={id}>{label}</label>
      <input
        {...props}
        id={id}
        ref={ref}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : props['aria-describedby']}
      />
      {error && (
        <span id={`${id}-error`} className="ss-error">
          {error}
        </span>
      )}
    </div>
  )
})

export function Select({
  label,
  id,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { id: string; label: string }) {
  return (
    <div className="ss-field">
      <label htmlFor={id}>{label}</label>
      <select {...props} id={id} />
    </div>
  )
}

export function Table({
  columns,
  rows,
  caption,
}: {
  columns: string[]
  rows: { key: string; cells: ReactNode[] }[]
  caption: string
}) {
  return (
    <div className="ss-table-wrap">
      <table className="ss-table">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th scope="col" key={column}>
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              {row.cells.map((cell, index) => (
                <td key={index}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  drawer = false,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  children: ReactNode
  drawer?: boolean
}) {
  const opener = useRef<HTMLElement | null>(null)
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="ss-overlay" />
        <RadixDialog.Content
          className={drawer ? 'ss-dialog ss-drawer' : 'ss-dialog'}
          onOpenAutoFocus={() => {
            opener.current =
              document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null
          }}
          onCloseAutoFocus={(event) => {
            if (opener.current?.isConnected) {
              event.preventDefault()
              opener.current.focus()
            }
          }}
        >
          <RadixDialog.Title>{title}</RadixDialog.Title>
          <RadixDialog.Description>{description}</RadixDialog.Description>
          {children}
          <RadixDialog.Close asChild>
            <Button
              tone="quiet"
              className="ss-dialog-close"
              aria-label="Close dialog"
            >
              ×
            </Button>
          </RadixDialog.Close>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}

export const Tabs = RadixTabs.Root
export const TabList = RadixTabs.List
export const Tab = RadixTabs.Trigger
export const TabPanel = RadixTabs.Content

export function EmptyState({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <div className="ss-empty">
      <strong>{title}</strong>
      <p>{children}</p>
    </div>
  )
}

export function Notice({
  children,
  kind = 'status',
}: {
  children: ReactNode
  kind?: 'status' | 'alert'
}) {
  return (
    <div role={kind} className={`ss-notice ss-notice--${kind}`}>
      {children}
    </div>
  )
}

export function Skeleton({ label }: { label: string }) {
  return (
    <div className="ss-skeleton" role="status">
      <span className="sr-only">{label}</span>
    </div>
  )
}
