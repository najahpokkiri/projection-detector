import { useEffect, useState } from 'react'
import { clsx } from 'clsx'

interface ToastProps {
  message: string | null
  type?: 'success' | 'error'
  duration?: number
  onClose?: () => void
}

export function Toast({ message, type = 'success', duration = 2500, onClose }: ToastProps) {
  const [isVisible, setIsVisible] = useState(false)
  const [isLeaving, setIsLeaving] = useState(false)

  useEffect(() => {
    if (message) {
      setIsVisible(true)
      setIsLeaving(false)

      const hideTimer = setTimeout(() => {
        setIsLeaving(true)
      }, duration - 300)

      const removeTimer = setTimeout(() => {
        setIsVisible(false)
        onClose?.()
      }, duration)

      return () => {
        clearTimeout(hideTimer)
        clearTimeout(removeTimer)
      }
    } else {
      setIsVisible(false)
    }
  }, [message, duration, onClose])

  if (!isVisible || !message) return null

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4">
      <div
        className={clsx(
          'pointer-events-auto flex items-center gap-2 rounded-lg px-4 py-3 text-sm font-medium shadow-lg transition-all duration-300',
          isLeaving ? 'translate-y-2 opacity-0' : 'translate-y-0 opacity-100',
          type === 'success' ? 'bg-teal-600 text-white' : 'bg-red-600 text-white'
        )}
      >
        {type === 'success' ? (
          <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
        ) : (
          <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M6 18L18 6M6 6l12 12"
            />
          </svg>
        )}
        {message}
      </div>
    </div>
  )
}
