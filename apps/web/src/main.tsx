import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { Skeleton } from '@sellerscope/ui'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './auth'
import { AuthPage } from './auth-pages'
import {
  AccountSettings,
  Admin,
  Overview,
  RequireAccount,
  Workspace,
} from './workspace'
import { EtsyResult, ShopConnections } from './shops'
import { KeywordFinder } from './keyword-finder'
import { KeywordLibraryPage } from './keyword-library'
import './styles.css'

const KeywordDetail = lazy(async () => ({
  default: (await import('./keyword-detail')).KeywordDetail,
}))

document.documentElement.dataset.theme =
  localStorage.getItem('sellerscope-theme') ??
  (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')

const client = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000 } },
})

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={client}>
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<Navigate to="/app" replace />} />
          <Route
            path="/login"
            element={<AuthPage key="login" mode="login" />}
          />
          <Route
            path="/signup"
            element={<AuthPage key="signup" mode="signup" />}
          />
          <Route
            path="/forgot-password"
            element={<AuthPage key="forgot" mode="forgot" />}
          />
          <Route
            path="/resend-verification"
            element={<AuthPage key="resend" mode="resend" />}
          />
          <Route
            path="/verify-email"
            element={<AuthPage key="verify" mode="verify" />}
          />
          <Route
            path="/reset-password"
            element={<AuthPage key="reset" mode="reset" />}
          />
          <Route path="/etsy-result" element={<EtsyResult />} />
          <Route element={<RequireAccount />}>
            <Route path="/app" element={<Workspace />}>
              <Route index element={<Overview />} />
              <Route path="shops" element={<ShopConnections />} />
              <Route path="keywords" element={<KeywordFinder />} />
              <Route path="keywords/library" element={<KeywordLibraryPage />} />
              <Route
                path="keywords/:keywordId"
                element={
                  <Suspense
                    fallback={<Skeleton label="Loading keyword detail" />}
                  >
                    <KeywordDetail />
                  </Suspense>
                }
              />
              <Route path="settings" element={<AccountSettings />} />
              <Route element={<RequireAccount admin />}>
                <Route path="admin" element={<Admin />} />
              </Route>
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  </QueryClientProvider>,
)
