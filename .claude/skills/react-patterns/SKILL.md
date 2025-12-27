---
name: react-patterns
description: Build production-grade React components following modern best practices. Use when creating UI components, hooks, or refactoring React code.
allowed-tools: Read, Glob, Grep, Edit, Write
---

# React Production Patterns

## Component Structure

### Functional Components Only
```typescript
interface Props {
  title: string
  onAction?: () => void
  children?: React.ReactNode
}

export function MyComponent({ title, onAction, children }: Props) {
  return (
    <div className="my-component">
      <h2>{title}</h2>
      {children}
      {onAction && <button onClick={onAction}>Action</button>}
    </div>
  )
}
```

### Component Organization
```
src/components/
├── common/              # Reusable UI primitives
│   ├── Button/
│   │   ├── Button.tsx
│   │   ├── Button.test.tsx
│   │   └── index.ts
│   ├── Card/
│   └── Modal/
├── features/            # Feature-specific components
│   ├── FileDropzone/
│   ├── CRSDisplay/
│   └── MapPreview/
└── layout/              # Layout components
    ├── Header/
    └── Sidebar/
```

## Hooks Best Practices

### Custom Hooks
```typescript
// Extract reusable logic into custom hooks
function useFileParser() {
  const [file, setFile] = useState<File | null>(null)
  const [result, setResult] = useState<ParseResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<Error | null>(null)

  const parseFile = useCallback(async (file: File) => {
    setLoading(true)
    setError(null)
    try {
      const result = await parser.parse(file)
      setResult(result)
    } catch (e) {
      setError(e as Error)
    } finally {
      setLoading(false)
    }
  }, [])

  return { file, result, loading, error, parseFile }
}
```

### Rules of Hooks
- Call at top level only (no conditionals/loops)
- Call from React functions only
- List all dependencies in useEffect/useCallback/useMemo

## State Management

### Local State (useState)
```typescript
// Simple component state
const [isOpen, setIsOpen] = useState(false)
```

### Context for Shared State
```typescript
// Create context with proper typing
interface AppState {
  theme: 'light' | 'dark'
  setTheme: (theme: 'light' | 'dark') => void
}

const AppContext = createContext<AppState | null>(null)

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<'light' | 'dark'>('light')

  return (
    <AppContext.Provider value={{ theme, setTheme }}>
      {children}
    </AppContext.Provider>
  )
}

export function useApp() {
  const context = useContext(AppContext)
  if (!context) throw new Error('useApp must be within AppProvider')
  return context
}
```

## Performance

### Memoization
```typescript
// Memoize expensive components
export const ExpensiveList = memo(function ExpensiveList({ items }: Props) {
  return <ul>{items.map(renderItem)}</ul>
})

// Memoize callbacks
const handleClick = useCallback(() => {
  doSomething(id)
}, [id])

// Memoize computed values
const sortedItems = useMemo(() => {
  return [...items].sort((a, b) => a.name.localeCompare(b.name))
}, [items])
```

## Error Boundaries
```typescript
class ErrorBoundary extends React.Component<
  { children: React.ReactNode; fallback: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Error caught:', error, info)
  }

  render() {
    return this.state.hasError ? this.props.fallback : this.props.children
  }
}
```

## Tailwind CSS Patterns

```typescript
// Use cn() utility for conditional classes
import { cn } from '@/lib/utils'

function Button({ variant, size, className, ...props }: ButtonProps) {
  return (
    <button
      className={cn(
        'rounded-md font-medium transition-colors',
        variant === 'primary' && 'bg-blue-600 text-white hover:bg-blue-700',
        variant === 'secondary' && 'bg-gray-200 text-gray-900 hover:bg-gray-300',
        size === 'sm' && 'px-3 py-1.5 text-sm',
        size === 'lg' && 'px-6 py-3 text-lg',
        className
      )}
      {...props}
    />
  )
}
```

## Accessibility

```typescript
// Always include proper ARIA attributes
<button
  aria-label="Close dialog"
  aria-pressed={isPressed}
  onClick={onClose}
>
  <CloseIcon aria-hidden="true" />
</button>

// Use semantic HTML
<nav aria-label="Main navigation">
  <ul role="list">
    <li><a href="/">Home</a></li>
  </ul>
</nav>
```
