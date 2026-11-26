'use client'

import { useState } from 'react'
import { Check, Copy } from 'lucide-react'

export function CopyCommand({ command, className }: { command: string; className?: string }) {
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(command)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      // Clipboard unavailable in restricted contexts
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={className ? `landing-cmd ${className}` : 'landing-cmd'}
      aria-label={`Copy command: ${command}`}
    >
      <span className="landing-cmd__prompt" aria-hidden="true">$</span>
      <code>{command}</code>
      <span className="landing-cmd__icon" aria-hidden="true">
        {copied ? <Check size={13} strokeWidth={2.2} /> : <Copy size={13} strokeWidth={1.8} />}
      </span>
    </button>
  )
}
