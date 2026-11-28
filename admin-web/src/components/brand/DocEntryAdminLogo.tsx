import React from 'react'

interface DocEntryAdminLogoProps {
  className?: string
  size?: 'sm' | 'md' | 'lg'
  collapsed?: boolean
}

export const DocEntryAdminLogo: React.FC<DocEntryAdminLogoProps> = ({
  className = '',
  size = 'md',
  collapsed = false,
}) => {
  const iconDimensions = {
    sm: 'w-7 h-7',
    md: 'w-9 h-9',
    lg: 'w-11 h-11',
  }

  const textDimensions = {
    sm: 'text-base',
    md: 'text-lg',
    lg: 'text-xl',
  }

  return (
    <div className={`flex items-center gap-2.5 select-none ${className}`}>
      <img
        src="/docentry-logo.png"
        alt="DocEntry"
        className={`${iconDimensions[size]} object-contain shrink-0 transition-transform duration-200 hover:scale-[1.03]`}
      />

      {!collapsed && (
        <div className="flex flex-col leading-none">
          <div className="flex items-center gap-1.5">
            <span
              className={`font-semibold tracking-[-0.03em] text-foreground ${textDimensions[size]}`}
            >
              DocEntry
            </span>
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-[4px] uppercase tracking-wider bg-[#ff4f00]/15 text-[#ff4f00] border border-[#ff4f00]/30">
              Admin
            </span>
          </div>
          <span className="text-[10px] tracking-[0.06em] uppercase text-muted-foreground font-medium mt-0.5">
            Fleet Orchestrator
          </span>
        </div>
      )}
    </div>
  )
}

