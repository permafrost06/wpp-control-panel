import { useState, useRef, useEffect, createContext, useContext } from 'react'

interface DropdownMenuProps {
  trigger: React.ReactNode
  children: React.ReactNode
}

const DropdownContext = createContext<{
  closeDropdown: () => void
} | null>(null)

export function DropdownMenu({ trigger, children }: DropdownMenuProps) {
  const [isOpen, setIsOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLDivElement>(null)

  const closeDropdown = () => setIsOpen(false)

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  return (
    <DropdownContext.Provider value={{ closeDropdown }}>
      <div className="relative" ref={menuRef}>
        <div ref={triggerRef} onClick={() => setIsOpen(!isOpen)}>
          {trigger}
        </div>
        {isOpen && (
          <div className="absolute left-0 mt-2 min-w-full bg-white rounded-md shadow-lg z-10 border border-gray-200">
            <div className="py-1">
              {children}
            </div>
          </div>
        )}
      </div>
    </DropdownContext.Provider>
  )
}

interface DropdownMenuItemProps {
  onClick: () => void
  children: React.ReactNode
  className?: string
}

export function DropdownMenuItem({ onClick, children, className = '' }: DropdownMenuItemProps) {
  const context = useContext(DropdownContext)
  
  return (
    <button
      onClick={() => {
        onClick()
        context?.closeDropdown()
      }}
      className={`w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 hover:text-gray-900 focus:outline-none focus:bg-gray-100 focus:text-gray-900 ${className}`}
    >
      {children}
    </button>
  )
}