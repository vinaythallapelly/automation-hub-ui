import React from 'react';
import { createBrowserRouter, RouterProvider, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppProvider } from './components/AppContext';
import { AppLayout } from './components/AppLayout';

// General Page
import { Dashboard } from './pages/Dashboard';

// Automation Pages
import { TestSuites } from './pages/automation/TestSuites';
import { PromoLabelTester } from './pages/automation/PromoLabelTester';
import { RunsHistory } from './pages/automation/RunsHistory';
import { Scheduler } from './pages/automation/Scheduler';
import { QueueMonitor } from './pages/automation/QueueMonitor';

import PlaceOrder from './pages/placeOrder/PlaceOrder';
import { CiamLoginCapture } from './pages/CiamLoginCapture';

// Commerce Operations Pages
import { CommerceLogin } from './pages/commerce/CommerceLogin';
import { CommerceSearch } from './pages/commerce/CommerceSearch';
import { CommerceDeals } from './pages/commerce/CommerceDeals';
import { CommercePdp } from './pages/commerce/CommercePdp';
import { CommerceCart } from './pages/commerce/CommerceCart';
import { CommerceShopTogether } from './pages/commerce/CommerceShopTogether';
import { CommerceCheckout1 } from './pages/commerce/CommerceCheckout1';
import { CommerceCheckout2 } from './pages/commerce/CommerceCheckout2';
import { CommerceCheckout3 } from './pages/commerce/CommerceCheckout3';
import { CommerceActiveOrders, CommerceOrderHistory, PaymentCallbackRedirect } from './pages/commerce/CommerceOrders';
import { CommerceOrderConfirmation } from './pages/commerce/CommerceOrderConfirmation';
import { CommerceOrderDetails } from './pages/commerce/CommerceOrderDetails';
import { CommerceOrderProcess } from './pages/commerce/CommerceOrderProcess';
import { ReturnProcess } from './pages/commerce/ReturnProcess';
import { CommerceRewards } from './pages/commerce/CommerceRewards';
import { BcrsTallyLab } from './pages/commerce/BcrsTallyLab';
import { MwCancellation } from './pages/commerce/MwCancellation';

// SAP Utilities Pages
import { TriggerEmails } from './pages/sap/TriggerEmails';
import { PromoNotify } from './pages/sap/PromoNotify';
import { CreatePromotion } from './pages/sap/CreatePromotion';
import { PromotionMakerChecker } from './pages/sap/PromotionMakerChecker';
import { OrderDocuments } from './pages/sap/OrderDocuments';
import { OrderFiles } from './pages/sap/OrderFiles';
import { OrderInspector } from './pages/sap/OrderInspector';
import { OrderBreakdown } from './pages/sap/OrderBreakdown';
import { OrderExport } from './pages/sap/OrderExport';
import { Simulator } from './pages/simulator/Simulator';
import { TrexUtilities } from './pages/trex/TrexUtilities';

// API Testing Pages
import { ApiCollections } from './pages/api/ApiCollections';
import { PerformanceTests } from './pages/api/PerformanceTests';
import { ErrorExplorer } from './pages/api/ErrorExplorer';

// Artifacts Page
import { ArtifactsList } from './pages/artifacts/ArtifactsList';

// System Pages
import { Environments } from './pages/system/Environments';
import { UsersRoles } from './pages/system/UsersRoles';
import { FeatureFlags } from './pages/system/FeatureFlags';
import { Settings } from './pages/system/Settings';
import { AuditLogs } from './pages/system/AuditLogs';

// Initialize React Query Client
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1
    }
  }
});

// Configure client routing tree
const router = createBrowserRouter([
  {
    path: '/login',
    element: <CiamLoginCapture />
  },
  {
    path: '/',
    element: <AppLayout />,
    children: [
      {
        index: true,
        element: <Dashboard />
      },
      // Automation
      {
        path: 'automation/suites',
        element: <TestSuites />
      },
      {
        path: 'automation/promo-label-tester',
        element: <PromoLabelTester />
      },
      {
        path: 'automation/runs',
        element: <RunsHistory />
      },
      {
        path: 'automation/scheduler',
        element: <Scheduler />
      },
      {
        path: 'automation/queue',
        element: <QueueMonitor />
      },
      {
        path: 'placeOrder/place',
        element: <PlaceOrder />
      },
      {
        path: 'cancel',
        element: <MwCancellation />
      },
      {
        path: 'commerce/cancel',
        element: <Navigate to="/cancel" replace />
      },
      // Commerce order process
      {
        path: 'commerce/login',
        element: <CommerceLogin />
      },
      {
        path: 'commerce/shoptogether',
        element: <CommerceShopTogether />
      },
      {
        path: 'commerce/search',
        element: <CommerceSearch />
      },
      {
        path: 'commerce/deals',
        element: <CommerceDeals />
      },
      {
        path: 'commerce/pdp',
        element: <CommercePdp />
      },
      {
        path: 'commerce/cart',
        element: <CommerceCart />
      },
      {
        path: 'commerce/checkout/1',
        element: <CommerceCheckout1 />
      },
      {
        path: 'commerce/checkout/2',
        element: <CommerceCheckout2 />
      },
      {
        path: 'commerce/checkout/3',
        element: <CommerceCheckout3 />
      },
      {
        path: 'orders',
        element: <CommerceActiveOrders />
      },
      {
        path: 'orders/history',
        element: <CommerceOrderHistory />
      },
      {
        path: 'payment-callback',
        element: <PaymentCallbackRedirect />
      },
      {
        path: 'en/payment-callback',
        element: <PaymentCallbackRedirect />
      },
      {
        path: 'orders/confirmation/:orderCode?',
        element: <CommerceOrderConfirmation />
      },
      {
        path: 'orders/:orderCode',
        element: <CommerceOrderDetails />
      },
      {
        path: 'commerce/order-process',
        element: <CommerceOrderProcess />
      },
      {
        path: 'commerce/return-process',
        element: <ReturnProcess />
      },
      {
        path: 'commerce/rewards',
        element: <CommerceRewards />
      },
      {
        path: 'commerce/bcrs-tally',
        element: <BcrsTallyLab />
      },
      {
        path: 'commerce/orders',
        element: <Navigate to="/orders" replace />
      },
      {
        path: 'commerce/journey',
        element: <Navigate to="/commerce/login" replace />
      },
      {
        path: 'commerce/refund',
        element: <Navigate to="/cancel" replace />
      },
      // SAP — only tools HAC does not already cover well
      {
        path: 'sap/emails',
        element: <TriggerEmails />
      },
      {
        path: 'sap/promo-notify',
        element: <PromoNotify />
      },
      {
        path: 'sap/create-promotion',
        element: <CreatePromotion />
      },
      {
        path: 'sap/promotion-approval',
        element: <PromotionMakerChecker />
      },
      {
        path: 'sap/promotion-approval-req2',
        element: <Navigate to="/sap/promotion-approval" replace />
      },
      {
        path: 'sap/promotion-approval-req4',
        element: <Navigate to="/sap/promotion-approval" replace />
      },
      {
        path: 'sap/promotion-approval-req56',
        element: <Navigate to="/sap/promotion-approval" replace />
      },
      {
        path: 'sap/promotion-approval-req7',
        element: <Navigate to="/sap/promotion-approval" replace />
      },
      {
        path: 'sap/promotion-approval-req910',
        element: <Navigate to="/sap/promotion-approval" replace />
      },
      {
        path: 'sap/promotion-approval-req1112',
        element: <Navigate to="/sap/promotion-approval" replace />
      },
      {
        path: 'sap/promotion-approval-req13',
        element: <Navigate to="/sap/promotion-approval" replace />
      },
      {
        path: 'sap/promotion-approval-req14',
        element: <Navigate to="/sap/promotion-approval" replace />
      },
      {
        path: 'sap/promotion-approval-req1516',
        element: <Navigate to="/sap/promotion-approval" replace />
      },
      {
        path: 'sap/promotion-approval-req17',
        element: <Navigate to="/sap/promotion-approval" replace />
      },
      {
        path: 'sap/promotion-approval-req1820',
        element: <Navigate to="/sap/promotion-approval" replace />
      },
      {
        path: 'sap/documents',
        element: <OrderDocuments />
      },
      {
        path: 'sap/files',
        element: <OrderFiles />
      },
      {
        path: 'sap/inspector',
        element: <OrderInspector />
      },
      {
        path: 'sap/breakdown',
        element: <OrderBreakdown />
      },
      {
        path: 'sap/export',
        element: <OrderExport />
      },
      {
        path: 'simulator',
        element: <Simulator />
      },
      {
        path: 'sap/hac',
        element: <Navigate to="/sap/files" replace />
      },
      {
        path: 'sap/impex',
        element: <Navigate to="/sap/files" replace />
      },
      {
        path: 'sap/cronjob',
        element: <Navigate to="/sap/files" replace />
      },
      {
        path: 'sap/bcrs-cron',
        element: <Navigate to="/sap/files" replace />
      },
      {
        path: 'sap/flexsearch',
        element: <Navigate to="/sap/files" replace />
      },
      {
        path: 'trex',
        element: <TrexUtilities />
      },
      {
        path: 'trex/utilities',
        element: <Navigate to="/trex" replace />
      },
      // API
      {
        path: 'api/collections',
        element: <ApiCollections />
      },
      {
        path: 'api/performance',
        element: <PerformanceTests />
      },
      {
        path: 'api/errors',
        element: <ErrorExplorer />
      },
      {
        path: 'insights/*',
        element: <Navigate to="/" replace />
      },
      // Artifacts (polymorphic routes mapped to ArtifactsList)
      {
        path: 'artifacts/all',
        element: <ArtifactsList />
      },
      {
        path: 'artifacts/screenshots',
        element: <ArtifactsList />
      },
      {
        path: 'artifacts/videos',
        element: <ArtifactsList />
      },
      {
        path: 'artifacts/har',
        element: <ArtifactsList />
      },
      {
        path: 'artifacts/logs',
        element: <ArtifactsList />
      },
      // System
      {
        path: 'system/environments',
        element: <Environments />
      },
      {
        path: 'system/users',
        element: <UsersRoles />
      },
      {
        path: 'system/flags',
        element: <FeatureFlags />
      },
      {
        path: 'system/settings',
        element: <Settings />
      },
      {
        path: 'system/audit',
        element: <AuditLogs />
      },
      // Fallback
      {
        path: '*',
        element: <Navigate to="/" replace />
      }
    ]
  }
]);

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AppProvider>
        <RouterProvider router={router} />
      </AppProvider>
    </QueryClientProvider>
  );
}
