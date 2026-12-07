import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { lazy, Suspense, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { Skeleton } from '@sellerscope/ui'
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom'
import { AuthProvider } from './auth'
import { AuthPage } from './auth-pages'
import {
  AccountSettings,
  Overview,
  RequireAccount,
  Workspace,
} from './workspace'
import { EtsyResult, ShopConnections } from './shops'
import './styles.css'

const KeywordFinder = lazy(async () => ({
  default: (await import('./keyword-finder')).KeywordFinder,
}))
const KeywordLibraryPage = lazy(async () => ({
  default: (await import('./keyword-library')).KeywordLibraryPage,
}))

const KeywordDetail = lazy(async () => ({
  default: (await import('./keyword-detail')).KeywordDetail,
}))

const ProductFinder = lazy(async () => ({
  default: (await import('./product-finder')).ProductFinder,
}))
const ShopFinder = lazy(async () => ({
  default: (await import('./market-shops')).ShopFinder,
}))
const ShopAnalyzer = lazy(async () => ({
  default: (await import('./market-shops')).ShopAnalyzer,
}))
const MarketLibraryPage = lazy(async () => ({
  default: (await import('./market-library')).MarketLibraryPage,
}))
const ProductOpportunities = lazy(async () => ({
  default: (await import('./market-library')).ProductOpportunities,
}))

const ListingOptimizer = lazy(async () => ({
  default: (await import('./listing-optimizer')).ListingOptimizer,
}))
const ProfitReports = lazy(async () => ({
  default: (await import('./profit-reports')).ProfitReports,
}))
const BillingPage = lazy(async () => ({
  default: (await import('./billing')).BillingPage,
}))
const Admin = lazy(async () => ({ default: (await import('./admin')).Admin }))
const SellerAssistant = lazy(async () => ({
  default: (await import('./assistant')).SellerAssistant,
}))
const AssistantConnections = lazy(async () => ({
  default: (await import('./assistant')).AssistantConnections,
}))

const CompetitorWatch = lazy(async () => ({
  default: (await import('./competitor-watch')).CompetitorWatch,
}))

function NavigationTelemetry() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.dispatchEvent(new Event('kazlytics:navigation'))
  }, [pathname])
  return null
}

const client = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000 } },
})

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={client}>
    <BrowserRouter>
      <NavigationTelemetry />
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
              <Route
                path="keywords"
                element={
                  <Suspense
                    fallback={<Skeleton label="Loading Keyword Finder" />}
                  >
                    <KeywordFinder />
                  </Suspense>
                }
              />
              <Route
                path="keywords/library"
                element={
                  <Suspense
                    fallback={<Skeleton label="Loading Keyword Library" />}
                  >
                    <KeywordLibraryPage />
                  </Suspense>
                }
              />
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
              <Route
                path="products"
                element={
                  <Suspense
                    fallback={<Skeleton label="Loading Product Finder" />}
                  >
                    <ProductFinder />
                  </Suspense>
                }
              />
              <Route
                path="products/:productId"
                element={
                  <Suspense fallback={<Skeleton label="Loading listing" />}>
                    <ProductFinder />
                  </Suspense>
                }
              />
              <Route
                path="products/opportunities"
                element={
                  <Suspense
                    fallback={<Skeleton label="Loading opportunities" />}
                  >
                    <ProductOpportunities />
                  </Suspense>
                }
              />
              <Route
                path="market-shops"
                element={
                  <Suspense fallback={<Skeleton label="Loading Shop Finder" />}>
                    <ShopFinder />
                  </Suspense>
                }
              />
              <Route
                path="market-shops/:shopId"
                element={
                  <Suspense
                    fallback={<Skeleton label="Loading shop analysis" />}
                  >
                    <ShopAnalyzer />
                  </Suspense>
                }
              />
              <Route
                path="market-library"
                element={
                  <Suspense
                    fallback={<Skeleton label="Loading research library" />}
                  >
                    <MarketLibraryPage />
                  </Suspense>
                }
              />
              <Route
                path="optimizer"
                element={
                  <Suspense
                    fallback={<Skeleton label="Loading Listing Optimizer" />}
                  >
                    <ListingOptimizer />
                  </Suspense>
                }
              />
              <Route
                path="watch"
                element={
                  <Suspense
                    fallback={<Skeleton label="Loading Competitor Watch" />}
                  >
                    <CompetitorWatch />
                  </Suspense>
                }
              />
              <Route
                path="profit"
                element={
                  <Suspense
                    fallback={<Skeleton label="Loading profit reports" />}
                  >
                    <ProfitReports />
                  </Suspense>
                }
              />
              <Route
                path="assistant"
                element={
                  <Suspense fallback={<Skeleton label="Loading assistant" />}>
                    <SellerAssistant />
                  </Suspense>
                }
              />
              <Route
                path="settings/connections"
                element={
                  <Suspense fallback={<Skeleton label="Loading connections" />}>
                    <AssistantConnections />
                  </Suspense>
                }
              />
              <Route
                path="billing"
                element={
                  <Suspense fallback={<Skeleton label="Loading billing" />}>
                    <BillingPage />
                  </Suspense>
                }
              />
              <Route path="settings" element={<AccountSettings />} />
              <Route element={<RequireAccount admin />}>
                <Route
                  path="admin"
                  element={
                    <Suspense fallback={<Skeleton label="Loading admin" />}>
                      <Admin />
                    </Suspense>
                  }
                />
              </Route>
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  </QueryClientProvider>,
)
