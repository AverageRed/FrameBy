import type { SVGProps } from 'react'

export type PipelineName =
  | 'ComfyUI'
  | 'Fal'
  | 'Ollama'
  | 'vLLM'
  | 'Replicate'
  | 'ElevenLabs'
  | 'OpenTimelineIO'
  | 'FCPXML'
  | 'MCP'

export function PipelineIcon({
  name,
  ...props
}: { name: PipelineName } & SVGProps<SVGSVGElement>) {
  switch (name) {
    case 'ComfyUI':
      return (
        <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" {...props}>
          <rect x="2" y="3" width="6" height="5" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
          <rect x="2" y="12" width="6" height="5" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
          <rect x="12" y="7.5" width="6" height="5" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
          <path d="M8 5.5C10.2 5.5 9.8 10 12 10M8 14.5C10.2 14.5 9.8 10 12 10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      )
    case 'Fal':
      return (
        <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" {...props}>
          <path
            d="M12.9 2.5C12.9 6.6 14.6 7.5 17.5 7.5V12.5C14.6 12.5 12.9 13.4 12.9 17.5H7.1C7.1 13.4 5.4 12.5 2.5 12.5V7.5C5.4 7.5 7.1 6.6 7.1 2.5H12.9Z"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <circle cx="10" cy="10" r="2.2" fill="currentColor" />
        </svg>
      )
    case 'Ollama':
      return (
        <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" {...props}>
          <path
            d="M6.5 8.5V4.2C6.5 3.1 7.6 2.6 8.3 3.4L9.4 4.8H10.6L11.7 3.4C12.4 2.6 13.5 3.1 13.5 4.2V8.5C15 9.3 15.8 10.9 15.5 12.8C15.1 15.2 12.9 17 10 17C7.1 17 4.9 15.2 4.5 12.8C4.2 10.9 5 9.3 6.5 8.5Z"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <circle cx="8" cy="11.2" r="1" fill="currentColor" />
          <circle cx="12" cy="11.2" r="1" fill="currentColor" />
          <path d="M9 13.5C9.6 14 10.4 14 11 13.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      )
    case 'vLLM':
      return (
        <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" {...props}>
          <path
            d="M3.2 4.5L9.1 16.2C9.5 16.9 10.5 16.9 10.9 16.2L16.8 4.5"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M7.8 4.5L10 9.6L12.6 4.5"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )
    case 'Replicate':
      return (
        <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" {...props}>
          <path d="M3.5 4H16.5V6.5H6V16.5H3.5V4Z" fill="currentColor" />
          <path d="M8.5 8.5H16.5V11H11V16.5H8.5V8.5Z" fill="currentColor" />
          <rect x="13.5" y="13.5" width="3" height="3" fill="currentColor" />
        </svg>
      )
    case 'ElevenLabs':
      return (
        <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" {...props}>
          <rect x="5.5" y="3.5" width="3" height="13" rx="0.8" fill="currentColor" />
          <rect x="11.5" y="3.5" width="3" height="13" rx="0.8" fill="currentColor" />
        </svg>
      )
    case 'OpenTimelineIO':
      return (
        <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" {...props}>
          <rect x="2.5" y="4" width="6.5" height="3.2" rx="1" fill="currentColor" />
          <rect x="11" y="4" width="6.5" height="3.2" rx="1" fill="currentColor" opacity="0.55" />
          <rect x="5" y="9" width="9" height="3.2" rx="1" fill="currentColor" />
          <rect x="2.5" y="14" width="5" height="2.6" rx="1" fill="currentColor" opacity="0.55" />
          <rect x="9.5" y="14" width="8" height="2.6" rx="1" fill="currentColor" />
        </svg>
      )
    case 'FCPXML':
      return (
        <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" {...props}>
          <path d="M7 5.5L2.8 10L7 14.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M13 5.5L17.2 10L13 14.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M11.2 4.2L8.8 15.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      )
    case 'MCP':
      return (
        <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" {...props}>
          <path
            d="M3.5 11.2L8.8 5.9C10 4.7 12 4.7 13.2 5.9C14.4 7.1 14.4 9.1 13.2 10.3L8.4 15.1"
            stroke="currentColor"
            strokeWidth="1.65"
            strokeLinecap="round"
          />
          <path
            d="M6.8 13.2L11.8 8.2C13 7 15 7 16.2 8.2C17.4 9.4 17.4 11.4 16.2 12.6L11.7 17.1"
            stroke="currentColor"
            strokeWidth="1.65"
            strokeLinecap="round"
          />
        </svg>
      )
  }
}
