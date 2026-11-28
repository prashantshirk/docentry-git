import * as React from "react"
import { cva } from "class-variance-authority"
import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 disabled:pointer-events-none disabled:opacity-50 cursor-pointer select-none active:scale-[0.98]",
  {
    variants: {
      variant: {
        default:
          "bg-teal-600 text-white shadow-lg shadow-teal-900/30 hover:bg-teal-500 hover:shadow-teal-900/50 border border-teal-500/30",
        destructive:
          "bg-rose-600/90 text-white shadow-lg shadow-rose-950/40 hover:bg-rose-500 border border-rose-500/30",
        outline:
          "border border-slate-700 bg-slate-900/60 text-slate-200 hover:bg-slate-800 hover:text-white hover:border-slate-600",
        secondary:
          "bg-slate-800 text-slate-200 hover:bg-slate-700 hover:text-white border border-slate-700/50",
        ghost:
          "text-slate-300 hover:bg-slate-800/80 hover:text-white",
        link: "text-teal-400 underline-offset-4 hover:underline p-0 h-auto",
        glow: "bg-gradient-to-r from-teal-500 to-emerald-500 text-slate-950 font-semibold shadow-[0_0_20px_rgba(20,184,166,0.4)] hover:shadow-[0_0_28px_rgba(20,184,166,0.6)] hover:from-teal-400 hover:to-emerald-400"
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-8 rounded-md px-3 text-xs",
        lg: "h-12 rounded-xl px-6 text-base font-semibold",
        icon: "h-9 w-9 p-0 rounded-lg",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

const Button = React.forwardRef(({ className, variant, size, ...props }, ref) => {
  return (
    <button
      className={cn(buttonVariants({ variant, size, className }))}
      ref={ref}
      {...props}
    />
  )
})
Button.displayName = "Button"

export { Button, buttonVariants }
