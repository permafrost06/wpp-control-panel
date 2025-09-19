import { DropdownMenu, DropdownMenuItem } from './dropdown-menu'
import { Button } from './button'

interface SelectOption {
  value: string
  label: string
}

interface SelectProps {
  options: SelectOption[]
  value?: string
  onValueChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
  className?: string
}

export function Select({ 
  options, 
  value, 
  onValueChange, 
  placeholder = "Select an option...",
  disabled = false,
  className = ""
}: SelectProps) {
  const selectedOption = options.find(option => option.value === value)
  
  return (
    <div className={`relative ${className}`}>
      <DropdownMenu
        trigger={
          <Button 
            variant="outline" 
            disabled={disabled}
            className="justify-between w-full"
          >
            <span className={selectedOption ? "text-gray-900" : "text-gray-500"}>
              {selectedOption ? selectedOption.label : placeholder}
            </span>
            <span className="ml-2">↓</span>
          </Button>
        }
      >
        {options.map((option) => (
          <DropdownMenuItem
            key={option.value}
            onClick={() => onValueChange(option.value)}
            className={value === option.value ? "bg-gray-100" : ""}
          >
            {option.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenu>
    </div>
  )
}