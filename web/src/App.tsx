import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { StorefrontProvider } from './context/StorefrontContext';
import { CartProvider } from './context/CartContext';
import { AuthProvider } from './context/AuthContext';
import { SmoothScroll } from './components/SmoothScroll';
import { StorefrontLayout } from './components/StorefrontLayout';
import { AdminLayout } from './components/AdminLayout';
import { AdminGuard } from './components/AdminGuard';
import { HomePage } from './pages/storefront/HomePage';
import { CatalogPage } from './pages/storefront/CatalogPage';
import { FlavourGuidePage } from './pages/storefront/FlavourGuidePage';
import { FlavourDetailPage } from './pages/storefront/FlavourDetailPage';
import { CustomizerPage } from './pages/storefront/CustomizerPage';
import { CheckoutPage } from './pages/storefront/CheckoutPage';
import { PaymentPage } from './pages/storefront/PaymentPage';
import { OrderTrackPage } from './pages/storefront/OrderTrackPage';
import { AdminLoginPage } from './pages/admin/AdminLoginPage';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';
import { AdminInventoryPage } from './pages/admin/AdminInventoryPage';
import { AdminIngredientsPage } from './pages/admin/AdminIngredientsPage';
import { AdminExpiryPage } from './pages/admin/AdminExpiryPage';
import { AdminOrdersPage } from './pages/admin/AdminOrdersPage';
import { AdminFinancePage } from './pages/admin/AdminFinancePage';
import { AdminStudioPage } from './pages/admin/AdminStudioPage';

export default function App() {
  return (
    <BrowserRouter>
      <SmoothScroll />
      <AuthProvider>
        <StorefrontProvider>
          <CartProvider>
            <Routes>
              {/* Customer Storefront Routes */}
              <Route element={<StorefrontLayout />}>
                <Route path="/" element={<HomePage />} />
                <Route path="/catalog" element={<CatalogPage />} />
                <Route path="/flavours" element={<FlavourGuidePage />} />
                <Route path="/flavours/:category/:id" element={<FlavourDetailPage />} />
                <Route path="/flavours/:id" element={<FlavourDetailPage />} />
                <Route path="/checkout" element={<CheckoutPage />} />
                <Route path="/pay/:orderCode" element={<PaymentPage />} />
                <Route path="/track" element={<OrderTrackPage />} />
                <Route path="/orders/:orderCode" element={<OrderTrackPage />} />
              </Route>

              {/* Full-Viewport Interactive Customizer (Header without footer for sticky mobile split-view) */}
              <Route element={<StorefrontLayout hideFooter />}>
                <Route path="/customize" element={<CustomizerPage />} />
              </Route>

              {/* Admin ERP Routes */}
              <Route path="/admin/login" element={<AdminLoginPage />} />
              <Route element={<AdminGuard />}>
                <Route path="/admin" element={<AdminLayout />}>
                  <Route index element={<AdminDashboardPage />} />
                  <Route path="inventory" element={<AdminInventoryPage />} />
                  <Route path="ingredients" element={<AdminIngredientsPage />} />
                  <Route path="expiry" element={<AdminExpiryPage />} />
                  <Route path="orders" element={<AdminOrdersPage />} />
                  <Route path="finance" element={<AdminFinancePage />} />
                  <Route path="studio" element={<AdminStudioPage />} />
                </Route>
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </CartProvider>
        </StorefrontProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
