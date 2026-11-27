"use client"

import { useTheme } from "next-themes"
import { Toaster as Sonner, ToasterProps } from "sonner"

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme()

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      toastOptions={{
        classNames: {
          toast: "glass-strong !rounded-[16px] !text-[var(--text-primary)] !border-[var(--glass-border)]",
          description: "!text-[var(--text-secondary)]",
          actionButton: "!bg-[var(--fs-accent)] !text-[var(--fs-on-accent)] !border !border-[var(--fs-accent-line)] !rounded-full !font-bold",
        },
      }}
      style={
        {
          "--normal-bg": "var(--glass-bg-strong)",
          "--normal-text": "var(--text-primary)",
          "--normal-border": "var(--glass-border)",
        } as React.CSSProperties
      }
      {...props}
    />
  )
}

export { Toaster }
