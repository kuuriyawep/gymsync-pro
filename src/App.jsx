import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import { BrowserRouter as Router } from 'react-router-dom';
import { AuthProvider } from '@/lib/AuthContext';
import ScrollToTop from './components/ScrollToTop';
import AuthenticatedApp from '@/components/AuthenticatedApp';
import SessionBoundary from '@/components/SessionBoundary';
import CookieConsentBanner from '@/components/CookieConsentBanner';
import useSystemTheme from '@/hooks/useSystemTheme';

function App() {
  // Follows the device's light/dark preference on the document root.
  useSystemTheme();

  return (
    <AuthProvider>
      <QueryClientProvider client={queryClientInstance}>
        <Router>
          <SessionBoundary>
            <ScrollToTop />
            <AuthenticatedApp />
            <CookieConsentBanner />
          </SessionBoundary>
        </Router>
        <Toaster />
      </QueryClientProvider>
    </AuthProvider>
  )
}

export default App