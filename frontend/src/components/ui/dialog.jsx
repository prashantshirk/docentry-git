import * as React from "react"
import { X } from "lucide-react"
import { cn } from "@/lib/utils"

const Dialog = ({ open, onOpenChange, children }) => {
  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-950/80 backdrop-blur-md transition-opacity duration-300 animate-in fade-in"
        onClick={() => onOpenChange?.(false)}
      />
      {/* Container */}
      <div className="relative z-50 w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl glass-card border border-slate-700/60 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
        {children}
      </div>
    </div>
  )
}

const DialogHeader = ({ className, children, onClose }) => (
  <div className={cn("flex items-center justify-between p-6 border-b border-slate-800/80 bg-slate-900/60", className)}>
    <div className="flex flex-col gap-1">{children}</div>
    {onClose && (
      <button
        onClick={onClose}
        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
      >
        <X className="h-5 w-5" />
      </button>
    )}
  </div>
)

const DialogTitle = ({ className, ...props }) => (
  <h2 className={cn("text-lg font-bold text-white flex items-center gap-2", className)} {...props} />
)

const DialogDescription = ({ className, ...props }) => (
  <p className={cn("text-xs text-slate-400 font-medium", className)} {...props} />
)

const DialogContent = ({ className, ...props }) => (
  <div className={cn("p-6 overflow-y-auto flex-1", className)} {...props} />
)

const DialogFooter = ({ className, ...props }) => (
  <div className={cn("flex items-center justify-end gap-3 p-4 px-6 border-t border-slate-800/80 bg-slate-900/40", className)} {...props} />
)

export { Dialog, DialogHeader, DialogTitle, DialogDescription, DialogContent, DialogFooter }
