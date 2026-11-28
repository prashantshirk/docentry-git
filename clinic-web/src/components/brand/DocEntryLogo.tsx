import React from 'react'

interface LogoProps extends React.SVGProps<SVGSVGElement> {
  size?: number
  variant?: 'mark' | 'full'
  className?: string
  accentColor?: string
}

/**
 * DocEntry Signature Brand Identity
 * 
 * Concept: The Clinical Gateway
 * - Interlocking geometric portal arch (Entry / Gateway)
 * - Precision medical cross emerging through the threshold (Doctor / Care)
 * - Single focal pulse point at the heart of the care gateway (Zapier saturated orange signature)
 * - Restrained, modern, and instantly recognizable at 16px, 32px, and 128px
 */
export const DocEntryLogo: React.FC<LogoProps> = ({
  size = 36,
  variant = 'mark',
  className = '',
  accentColor = '#ff4f00',
  ...props
}) => {
  return (
    <div className={`inline-flex items-center gap-3 select-none ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 100 100"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0 transition-transform duration-200 hover:scale-105"
        {...props}
      >
        {/* Soft rounded container squircle backdrop */}
        <rect
          x="6"
          y="6"
          width="88"
          height="88"
          rx="22"
          className="fill-primary/10 stroke-primary/20"
          strokeWidth="1.5"
        />

        {/* The Portal Arch (Entry Gateway) */}
        <path
          d="M28 68V44C28 31.8497 37.8497 22 50 22C62.1503 22 72 31.8497 72 44V68"
          stroke="currentColor"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="text-foreground"
        />

        {/* The Precision Medical Cross (Doctor Anchor) */}
        {/* Vertical Beam */}
        <path
          d="M50 36V62"
          stroke={accentColor}
          strokeWidth="6"
          strokeLinecap="round"
        />
        {/* Horizontal Crossbeam */}
        <path
          d="M37 49H63"
          stroke={accentColor}
          strokeWidth="6"
          strokeLinecap="round"
        />

        {/* Pulse Heartbeat Node at the threshold intersection */}
        <circle
          cx="50"
          cy="49"
          r="4"
          fill="#ffffff"
          className="drop-shadow-xs"
        />

        {/* Gateway Baseline Threshold Step */}
        <path
          d="M24 74H76"
          stroke="currentColor"
          strokeWidth="3.5"
          strokeLinecap="round"
          className="text-foreground/40"
        />
      </svg>

      {variant === 'full' && (
        <div className="flex flex-col text-left">
          <div className="flex items-center gap-1.5 leading-none">
            <span className="font-bold tracking-tight text-base text-foreground font-sans">
              DocEntry
            </span>
            <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-primary px-1.5 py-0.5 rounded-[4px] bg-primary/10 border border-primary/20">
              HEALTH
            </span>
          </div>
          <span className="text-[10px] text-muted-foreground tracking-[1px] mt-1 font-semibold uppercase">
            Clinical Practice OS
          </span>
        </div>
      )}
    </div>
  )
}
