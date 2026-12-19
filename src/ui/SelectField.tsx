import type { ComponentProps } from 'react'
import { ChevronDown } from 'lucide-react'

export function SelectField({ className = 'field', ...props }: ComponentProps<'select'>) {
  return <span className="select-field">
    <select className={className} {...props} />
    <ChevronDown size={16} className="select-field-chevron" aria-hidden="true" />
  </span>
}
