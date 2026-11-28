import React, { useEffect, useState } from 'react'
import { clinicConfig } from '@/config/clinic'

interface ClinicBrandLogoProps {
  className?: string
  size?: 'sm' | 'md' | 'lg'
  logoUrlOverride?: string
  clinicNameOverride?: string
}

export const ClinicBrandLogo: React.FC<ClinicBrandLogoProps> = ({
  className = '',
  size = 'md',
  logoUrlOverride,
  clinicNameOverride,
}) => {
  const [, setTick] = useState(0)

  useEffect(() => {
    const onUpdate = () => setTick((t) => t + 1)
    window.addEventListener('clinic-branding-updated', onUpdate)
    return () => window.removeEventListener('clinic-branding-updated', onUpdate)
  }, [])

  const logoUrl = logoUrlOverride !== undefined ? logoUrlOverride : clinicConfig.logoUrl
  const clinicName = clinicNameOverride || clinicConfig.clinicName || 'DocEntry'

  const sizeCls =
    size === 'sm' ? 'h-8 w-8 text-xs' : size === 'lg' ? 'h-12 w-12 text-base' : 'h-9 w-9 text-sm'

  const src = logoUrl && logoUrl.trim() !== '' ? logoUrl : '/docentry-logo.png'

  return (
    <img
      src={src}
      alt={clinicName}
      className={`${sizeCls} object-contain shrink-0 ${className}`}
    />
  )
}

