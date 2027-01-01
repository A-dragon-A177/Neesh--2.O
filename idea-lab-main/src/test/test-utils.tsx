import React, { ReactElement } from 'react'
import { render, RenderOptions } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { TooltipProvider } from '@/components/ui/tooltip'
import { AuthProvider, AuthContext } from '@/contexts/AuthContext'
import { vi } from 'vitest'

// Mock AuthProvider for testing
const MockAuthProvider = ({ children }: { children: React.ReactNode }) => {
  const mockAuthValue = {
    user: null,
    session: null,
    loading: false,
    signOut: vi.fn().mockResolvedValue({ error: null }),
    signUp: vi.fn().mockResolvedValue({ data: null, error: null }),
    signIn: vi.fn().mockResolvedValue({ data: null, error: null }),
    signInWithGoogle: vi.fn().mockResolvedValue({ data: null, error: null }),
    signInWithGithub: vi.fn().mockResolvedValue({ data: null, error: null }),
    syncWithBackend: vi.fn().mockResolvedValue(undefined),
  }

  return (
    <AuthContext.Provider value={mockAuthValue}>
      {children}
    </AuthContext.Provider>
  )
}

const AllTheProviders = ({ children }: { children: React.ReactNode }) => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  })

  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <TooltipProvider>
          <MockAuthProvider>
            {children}
          </MockAuthProvider>
        </TooltipProvider>
      </BrowserRouter>
    </QueryClientProvider>
  )
}

const customRender = (
  ui: ReactElement,
  options?: RenderOptions,
) => render(ui, options && 'wrapper' in options ? options : { wrapper: AllTheProviders, ...options })

export * from '@testing-library/react'
export { customRender as render }