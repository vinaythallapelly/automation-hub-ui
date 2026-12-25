// base44.ts - High-fidelity in-browser Backend-as-a-Service Simulator
import { mergeSharedApiCollections, sharedApiCollections, SHARED_API_SEED_KEY, SHARED_API_SEED_VERSION } from '../features/api-testing/sharedApiCollections';

export interface Environment {
  id: string;
  name: string;
  slug: string;
  base_url: string;
  sap_commerce_url: string;
  status: 'online' | 'offline' | 'degraded' | 'maintenance';
  description: string;
  is_active: boolean;
  wechatEnabled?: boolean;
  custom?: boolean;
}

export interface TestSuite {
  id: string;
  name: string;
  description: string;
  module: 'automation' | 'commerce' | 'sap' | 'api';
  tags: string[];
  environment_id: string;
  test_count: number;
  is_active: boolean;
}

export interface TestStep {
  name: string;
  status: 'passed' | 'failed' | 'queued' | 'running' | 'blocked';
  duration_ms: number;
  error?: string;
  logs?: string;
  screenshot_url?: string;
  extra_screenshot_urls?: string[];
  evidence_json_url?: string;
  video_url?: string;
}

export interface TestRun {
  id: string;
  suite_id: string;
  suite_name: string;
  environment_id: string;
  environment_name: string;
  status: 'queued' | 'running' | 'passed' | 'failed' | 'cancelled' | 'blocked' | 'error';
  progress: number;
  total_tests: number;
  passed_tests: number;
  failed_tests: number;
  skipped_tests: number;
  duration_ms: number;
  started_at: string;
  finished_at?: string;
  triggered_by: 'manual' | 'scheduler' | 'api' | 'webhook';
  logs: string;
  error_message?: string;
  canRerun?: boolean;
  settings?: { label: string; value: string }[];
  steps: TestStep[];
}

export interface ScheduledJob {
  id: string;
  name: string;
  suite_id: string;
  suite_name: string;
  job_kind?: 'SUITE' | 'RETURN_PROCESS_V4';
  environment_id: string;
  cron_expression: string;
  is_active: boolean;
  built_in?: boolean;
  max_per_run?: number;
  last_result?: string;
  last_run_at?: string;
  next_run_at?: string;
}

export interface SapScript {
  id: string;
  name: string;
  type: 'hac_script' | 'impex' | 'cronjob' | 'flexible_search';
  content: string;
  environment_id: string;
  last_result?: string;
  last_executed_at?: string;
  is_favorite: boolean;
}

export interface ApiRequest {
  id?: string;
  name: string;
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
  path: string;
  url?: string;
  headers?: Record<string, string>;
  body?: string;
  expected_status: number;
  folder?: string;
  description?: string;
}

export interface ApiCollection {
  id: string;
  name: string;
  description: string;
  base_url: string;
  environment_id: string;
  kind?: 'hub' | 'occ' | 'proxy';
  requests: ApiRequest[];
}

export interface Artifact {
  id: string;
  run_id: string;
  type: 'screenshot' | 'video' | 'har' | 'log';
  name: string;
  file_url: string;
  size_bytes: number;
  environment_name: string;
  suite_name: string;
  created_at: string;
}

export interface FeatureFlag {
  id: string;
  key: string;
  name: string;
  description: string;
  is_enabled: boolean;
  environments: string[]; // array of environment slugs
}

export interface AuditLog {
  id: string;
  action: string;
  module: 'automation' | 'commerce' | 'sap' | 'api' | 'system' | 'auth';
  details: string;
  environment_name: string;
  user_email: string;
  severity: 'info' | 'warning' | 'error' | 'critical';
  created_at: string;
}

export interface Notification {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  is_read: boolean;
  link?: string;
  target_user: string; // email or "all"
  created_at: string;
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'user';
  avatar_url?: string;
  status: 'active' | 'invited';
  created_at: string;
}

// ----------------------------------------------------
// INITIAL SEED DATA
// ----------------------------------------------------

const defaultEnvironments: Environment[] = [
  {
    id: 'env-1',
    name: 'Development',
    slug: 'dev',
    base_url: 'https://api.dev.commerce-hub.internal',
    sap_commerce_url: 'https://hac.dev.commerce-hub.internal',
    status: 'online',
    description: 'Sandbox development environment for daily commits and CI builds.',
    is_active: true
  },
  {
    id: 'env-2',
    name: 'UAT (User Acceptance)',
    slug: 'uat',
    base_url: 'https://api.uat.commerce-hub.internal',
    sap_commerce_url: 'https://hac.uat.commerce-hub.internal',
    status: 'degraded',
    description: 'Customer testing and staging of commerce business workflows.',
    is_active: true
  },
  {
    id: 'env-3',
    name: 'Staging',
    slug: 'staging',
    base_url: 'https://api.staging.commerce-hub.internal',
    sap_commerce_url: 'https://hac.staging.commerce-hub.internal',
    status: 'online',
    description: 'Pre-production mirror environment running full performance tests.',
    is_active: true
  },
  {
    id: 'env-4',
    name: 'Production',
    slug: 'prod',
    base_url: 'https://api.commerce-hub.com',
    sap_commerce_url: 'https://hac.commerce-hub.com',
    status: 'online',
    description: 'Live customer-facing transaction backend (Mission Critical).',
    is_active: true
  }
];

const defaultTestSuites: TestSuite[] = [
  {
    id: 'suite-1',
    name: 'Core Checkout Pipeline',
    description: 'Verifies browsing items, adding to cart, user authentication, address setup, payment authorization, and order confirmation.',
    module: 'commerce',
    tags: ['E2E', 'P0', 'Checkout'],
    environment_id: 'env-4',
    test_count: 14,
    is_active: true
  },
  {
    id: 'suite-2',
    name: 'SAP CronJob Sync Tests',
    description: 'Validates automated Solr product indexing, inactive cart cleanup cronjobs, and outbound stock updates to SAP ERP.',
    module: 'sap',
    tags: ['SAP', 'Cron', 'Backend'],
    environment_id: 'env-3',
    test_count: 8,
    is_active: true
  },
  {
    id: 'suite-3',
    name: 'Identity API Validation Suite',
    description: 'Validates API endpoints for OAuth token generation, MFA flows, session renewals, and JWT validation rules.',
    module: 'api',
    tags: ['API', 'Security', 'Smoke'],
    environment_id: 'env-1',
    test_count: 22,
    is_active: true
  },
  {
    id: 'suite-4',
    name: 'SAP HAC Core Scripts',
    description: 'Runs custom Groovy scripts verifying DB driver connection limits, active cache sizes, and HAC session isolation rules.',
    module: 'sap',
    tags: ['HAC', 'Groovy', 'Health'],
    environment_id: 'env-4',
    test_count: 5,
    is_active: true
  },
  {
    id: 'suite-5',
    name: 'Product Catalog Load Tests',
    description: 'Checks API latency under high concurrency simulating search requests, filtering by brand, and variant selector speed.',
    module: 'api',
    tags: ['Performance', 'Load', 'Solr'],
    environment_id: 'env-3',
    test_count: 10,
    is_active: true
  },
  {
    id: 'suite-6',
    name: 'Refund & Cancel Operations',
    description: 'Simulates customer operations for full/partial credit adjustments, inventory restocking triggers, and ERP receipt confirmations.',
    module: 'commerce',
    tags: ['Refund', 'Workflow', 'ERP'],
    environment_id: 'env-4',
    test_count: 6,
    is_active: true
  }
];

const defaultTestRuns: TestRun[] = [
  {
    id: 'run-1',
    suite_id: 'suite-1',
    suite_name: 'Core Checkout Pipeline',
    environment_id: 'env-4',
    environment_name: 'Production',
    status: 'passed',
    progress: 100,
    total_tests: 14,
    passed_tests: 14,
    failed_tests: 0,
    skipped_tests: 0,
    duration_ms: 124500,
    started_at: new Date(Date.now() - 3600000 * 2).toISOString(),
    finished_at: new Date(Date.now() - 3600000 * 2 + 124500).toISOString(),
    triggered_by: 'manual',
    logs: '[19:10:01] INFO - Initializing webdriver session on Chrome Headless\n[19:10:03] INFO - Accessing site homepage...\n[19:10:05] SUCCESS - Page loaded in 1.4s\n[19:10:06] INFO - Searching for query "Samsung Galaxy S24"\n[19:10:12] SUCCESS - 15 search results returned. Selecting product ID 9845722\n[19:10:15] INFO - Adding variant "Onyx Black, 256GB" to cart\n[19:10:22] SUCCESS - Cart updated successfully. Quantity: 1. Cart Subtotal: $899.99\n[19:10:25] INFO - Clicking checkout buttons. Directing to login screen\n[19:10:30] INFO - Submitting login credentials for user "test.qa@commerce-hub.com"\n[19:10:35] SUCCESS - Token returned: Bearer eyJhbGciOiJIUzI1NiIsI...\n[19:10:45] INFO - Entering shipping address: 128 Tech Parkway, San Jose, CA\n[19:10:52] SUCCESS - Address tax calculations verified. Tax: $74.25\n[19:11:02] INFO - Submitting tokenized Visa Card details via gateway Integration\n[19:11:15] SUCCESS - Payment approved. Authorization code: AUTH-772911\n[19:12:00] INFO - Confirming checkout order pipeline\n[19:12:05] SUCCESS - Order Placed successfully. Order Code: SO-883719001\n[19:12:05] INFO - Closing session.',
    steps: [
      { name: 'Load Home Page', status: 'passed', duration_ms: 2200 },
      { name: 'Execute Product Search', status: 'passed', duration_ms: 1800 },
      { name: 'Add to Cart', status: 'passed', duration_ms: 1200 },
      { name: 'Authenticate User', status: 'passed', duration_ms: 2500 },
      { name: 'Calculate Shipping & Taxes', status: 'passed', duration_ms: 3100 },
      { name: 'Process Credit Card', status: 'passed', duration_ms: 12000 },
      { name: 'Confirm Order Creation', status: 'passed', duration_ms: 1800 }
    ]
  },
  {
    id: 'run-2',
    suite_id: 'suite-3',
    suite_name: 'Identity API Validation Suite',
    environment_id: 'env-1',
    environment_name: 'Development',
    status: 'failed',
    progress: 100,
    total_tests: 22,
    passed_tests: 18,
    failed_tests: 2,
    skipped_tests: 2,
    duration_ms: 45000,
    started_at: new Date(Date.now() - 3600000 * 5).toISOString(),
    finished_at: new Date(Date.now() - 3600000 * 5 + 45000).toISOString(),
    triggered_by: 'scheduler',
    logs: '[16:00:00] INFO - Commencing REST API tests for Auth Controller\n[16:00:01] INFO - GET /api/v1/auth/session - Active validation...\n[16:00:03] SUCCESS - Received 200 OK with expected fields\n[16:00:05] INFO - POST /api/v1/auth/login - Valid credentials test\n[16:00:10] SUCCESS - Received 200 OK containing access_token\n[16:00:12] INFO - POST /api/v1/auth/login - Invalid password test\n[16:00:15] SUCCESS - Received 401 Unauthorized as expected\n[16:00:18] INFO - POST /api/v1/auth/mfa/verify - Checking invalid code\n[16:00:22] SUCCESS - Received 400 Bad Request with correct payload\n[16:00:25] INFO - POST /api/v1/auth/renew - Token expiration flow\n[16:00:32] ERROR - Expected 200 OK with refreshed JWT, but got 500 Internal Server Error\n[16:00:32] ERROR - Server Response: {"error": "NullPointerException at TokenService.java:142"}\n[16:00:40] WARNING - Skipping secondary MFA session renewal checks due to previous failure\n[16:00:45] INFO - Completed suite. 18 Passed, 2 Failed, 2 Skipped.',
    error_message: 'Auth renew API failed with 500 Internal Server Error',
    steps: [
      { name: 'GET Session Validation', status: 'passed', duration_ms: 1200 },
      { name: 'POST Login Successful', status: 'passed', duration_ms: 1500 },
      { name: 'POST Login Failed Block', status: 'passed', duration_ms: 1100 },
      { name: 'POST Renew Expiry Check', status: 'failed', duration_ms: 5400, error: 'Expected 200 OK, got 500 Internal Server Error' },
      { name: 'MFA Renewal Sync', status: 'queued', duration_ms: 0 }
    ]
  }
];

const defaultScheduledJobs: ScheduledJob[] = [
  {
    id: 'job-1',
    name: 'Hourly Identity API Smoke Test',
    suite_id: 'suite-3',
    suite_name: 'Identity API Validation Suite',
    environment_id: 'env-1',
    cron_expression: '0 * * * *',
    is_active: true,
    last_run_at: new Date(Date.now() - 3600000).toISOString(),
    next_run_at: new Date(Date.now() + 3600000).toISOString()
  },
  {
    id: 'job-2',
    name: 'Nightly Checkout E2E Verification',
    suite_id: 'suite-1',
    suite_name: 'Core Checkout Pipeline',
    environment_id: 'env-4',
    cron_expression: '0 2 * * *',
    is_active: true,
    last_run_at: new Date(Date.now() - 3600000 * 18).toISOString(),
    next_run_at: new Date(Date.now() + 3600000 * 6).toISOString()
  },
  {
    id: 'job-3',
    name: 'SAP CronJob Sync Monitor',
    suite_id: 'suite-2',
    suite_name: 'SAP CronJob Sync Tests',
    environment_id: 'env-3',
    cron_expression: '*/30 * * * *',
    is_active: false,
    next_run_at: new Date(Date.now() + 600000).toISOString()
  }
];

const defaultSapScripts: SapScript[] = [
  {
    id: 'script-1',
    name: 'Flush Inactive Carts',
    type: 'hac_script',
    content: `import de.hybris.platform.core.Registry
import de.hybris.platform.servicelayer.search.FlexibleSearchService
import de.hybris.platform.servicelayer.model.ModelService

modelService = Registry.getApplicationContext().getBean("modelService")
flexibleSearchService = Registry.getApplicationContext().getBean("flexibleSearchService")

// Find carts older than 30 days
def query = "SELECT {pk} FROM {Cart} WHERE {modifiedTime} < ?thirtyDaysAgo AND {user} != ?anonymousUser"
println "Searching old carts..."
// Mock execution output
println "Found 254 carts. Triggering deletion process..."
println "Deleted 254 carts successfully in 2.1s"
return "SUCCESS: 254 inactive carts removed."`,
    environment_id: 'env-4',
    last_result: 'SUCCESS: 254 inactive carts removed.',
    last_executed_at: new Date(Date.now() - 3600000 * 4).toISOString(),
    is_favorite: true
  },
  {
    id: 'script-2',
    name: 'Bulk Price Update',
    type: 'impex',
    content: `# Import Price Rows for specific catalog version
UPDATE PriceRow;[unique=true];catalogVersion(catalog(id),version)[unique=true];price;currency(isocode)[unique=true];unit(code)[unique=true]
;PR-8837220;electronicsProductCatalog:Online;129.99;USD;pieces
;PR-8837221;electronicsProductCatalog:Online;849.99;USD;pieces
;PR-8837222;electronicsProductCatalog:Online;45.50;USD;pieces`,
    environment_id: 'env-4',
    last_result: 'Import complete. 3 rows updated, 0 errors.',
    last_executed_at: new Date(Date.now() - 3600000 * 24).toISOString(),
    is_favorite: false
  },
  {
    id: 'script-3',
    name: 'Check Order Status Summary',
    type: 'flexible_search',
    content: `SELECT {status}, count({pk}) 
FROM {Order} 
WHERE {creationtime} >= '2026-05-01 00:00:00'
GROUP BY {status}`,
    environment_id: 'env-4',
    last_result: `[
  {"status": "COMPLETED", "count": 1422},
  {"status": "PENDING_APPROVAL", "count": 23},
  {"status": "CANCELLED", "count": 12},
  {"status": "SHIPPED", "count": 89}
]`,
    last_executed_at: new Date(Date.now() - 3600000 * 1).toISOString(),
    is_favorite: true
  }
];

const defaultApiCollections: ApiCollection[] = sharedApiCollections;

const defaultArtifacts: Artifact[] = [
  {
    id: 'art-1',
    run_id: 'run-1',
    type: 'screenshot',
    name: 'payment_checkout_success.png',
    file_url: 'https://cdn.commerce-hub.internal/artifacts/screenshots/payment_success_run1.png',
    size_bytes: 342100,
    environment_name: 'Production',
    suite_name: 'Core Checkout Pipeline',
    created_at: new Date(Date.now() - 3600000 * 2).toISOString()
  },
  {
    id: 'art-2',
    run_id: 'run-1',
    type: 'log',
    name: 'run_output_checkout_flow.log',
    file_url: 'https://cdn.commerce-hub.internal/artifacts/logs/run1.log',
    size_bytes: 42100,
    environment_name: 'Production',
    suite_name: 'Core Checkout Pipeline',
    created_at: new Date(Date.now() - 3600000 * 2).toISOString()
  },
  {
    id: 'art-3',
    run_id: 'run-2',
    type: 'screenshot',
    name: 'session_renew_failure_500.png',
    file_url: 'https://cdn.commerce-hub.internal/artifacts/screenshots/session_fail_run2.png',
    size_bytes: 489000,
    environment_name: 'Development',
    suite_name: 'Identity API Validation Suite',
    created_at: new Date(Date.now() - 3600000 * 5).toISOString()
  },
  {
    id: 'art-4',
    run_id: 'run-2',
    type: 'har',
    name: 'identity_renewal_failures.har',
    file_url: 'https://cdn.commerce-hub.internal/artifacts/har/identity2.har',
    size_bytes: 1823000,
    environment_name: 'Development',
    suite_name: 'Identity API Validation Suite',
    created_at: new Date(Date.now() - 3600000 * 5).toISOString()
  }
];

const defaultFeatureFlags: FeatureFlag[] = [
  {
    id: 'flag-1',
    key: 'sap-realtime-inventory',
    name: 'SAP Real-Time ERP Inventory Check',
    description: 'Bypasses caching to check physical warehouse inventory limits directly in ERP during stock selector load.',
    is_enabled: false,
    environments: ['dev', 'uat']
  },
  {
    id: 'flag-2',
    key: 'glass-checkout-experience',
    name: 'Glassmorphic Modern Checkout Interface',
    description: 'Enables the new elegant checkout redesign overlay featuring transparent containers and interactive step transitions.',
    is_enabled: true,
    environments: ['dev', 'uat', 'staging']
  },
  {
    id: 'flag-3',
    key: 'stripe-radar-fraud-filter',
    name: 'Stripe Radar Pre-Checkout Fraud Filter',
    description: 'Invokes AI risk evaluation hooks prior to authorizing charges to prevent credit card testing attacks.',
    is_enabled: true,
    environments: ['staging', 'prod']
  }
];

const defaultAuditLogs: AuditLog[] = [
  {
    id: 'audit-1',
    action: 'Manual Suite Triggered',
    module: 'automation',
    details: 'User vinay.developer@commerce-hub.com manually launched "Core Checkout Pipeline" suite.',
    environment_name: 'Production',
    user_email: 'vinay.developer@commerce-hub.com',
    severity: 'info',
    created_at: new Date(Date.now() - 3600000 * 2).toISOString()
  },
  {
    id: 'audit-2',
    action: 'HAC Groovy Script Executed',
    module: 'sap',
    details: 'Executed "Flush Inactive Carts" script. Output: SUCCESS. 254 carts deleted.',
    environment_name: 'Production',
    user_email: 'vinay.developer@commerce-hub.com',
    severity: 'warning',
    created_at: new Date(Date.now() - 3600000 * 4).toISOString()
  },
  {
    id: 'audit-3',
    action: 'Environment Status Degraded',
    module: 'system',
    details: 'UAT Env REST API latency exceeded 4500ms threshold. Status changed from Online to Degraded.',
    environment_name: 'UAT (User Acceptance)',
    user_email: 'system.monitor@commerce-hub.com',
    severity: 'error',
    created_at: new Date(Date.now() - 3600000 * 6).toISOString()
  }
];

const defaultNotifications: Notification[] = [];

const DEMO_NOTIFICATION_TITLES = new Set([
  'Test Suite Failure Alert',
  'SAP Import Completed'
]);

const withoutDemoNotifications = <T,>(items: T[]): T[] => {
  return items.filter((item) => {
    const title = (item as { title?: string }).title;
    return !title || !DEMO_NOTIFICATION_TITLES.has(title);
  });
};

const defaultUsers: User[] = [
  {
    id: 'user-1',
    email: 'vinay.developer@commerce-hub.com',
    name: 'Vinay Developer',
    role: 'admin',
    avatar_url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=80&fit=crop&q=80',
    status: 'active',
    created_at: new Date(Date.now() - 3600000 * 48).toISOString()
  },
  {
    id: 'user-2',
    email: 'sarah.qa@commerce-hub.com',
    name: 'Sarah QA Engineer',
    role: 'user',
    avatar_url: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=80&fit=crop&q=80',
    status: 'active',
    created_at: new Date(Date.now() - 3600000 * 240).toISOString()
  }
];

// ----------------------------------------------------
// DATABASE INITIALIZATION & LOCALSTORAGE HELPER
// ----------------------------------------------------

const getDB = <T>(key: string, seed: T[]): T[] => {
  const data = localStorage.getItem(`b44_${key}`);
  if (!data) {
    localStorage.setItem(`b44_${key}`, JSON.stringify(seed));
    if (key === 'apiCollections') {
      localStorage.setItem(SHARED_API_SEED_KEY, SHARED_API_SEED_VERSION);
    }
    return seed;
  }
  try {
    const parsed = JSON.parse(data) as T[];
    if (key === 'apiCollections') {
      return mergeSharedApiCollections(parsed as unknown as ApiCollection[]) as T[];
    }
    if (key === 'notifications') {
      const cleaned = withoutDemoNotifications(parsed);
      if (cleaned.length !== parsed.length) {
        localStorage.setItem(`b44_${key}`, JSON.stringify(cleaned));
      }
      return cleaned;
    }
    return parsed;
  } catch (e) {
    return seed;
  }
};

const setDB = <T>(key: string, data: T[]): void => {
  localStorage.setItem(`b44_${key}`, JSON.stringify(data));
};

// Initialize DBs
let environments = getDB('environments', defaultEnvironments);
let suites = getDB('suites', defaultTestSuites);
let runs = getDB('runs', defaultTestRuns);
let schedules = getDB('schedules', defaultScheduledJobs);
let sapScripts = getDB('sapScripts', defaultSapScripts);
let apiCollections = getDB('apiCollections', defaultApiCollections);
let artifacts = getDB('artifacts', defaultArtifacts);
let flags = getDB('flags', defaultFeatureFlags);
let auditLogs = getDB('auditLogs', defaultAuditLogs);
let notifications = getDB('notifications', defaultNotifications);
let users = getDB('users', defaultUsers);

// ----------------------------------------------------
// DATABASE MUTATORS (GENERIC CRUD EMULATOR & BACKEND CONNECTOR)
// ----------------------------------------------------

const createEntityStore = <T extends { id: string }>(key: string, initialData: T[]) => {
  return {
    list: async (): Promise<T[]> => getDB(key, initialData),
    filter: async (predicate: (item: T) => boolean): Promise<T[]> => {
      return getDB(key, initialData).filter(predicate);
    },
    create: async (data: Omit<T, 'id'> & { id?: string }): Promise<T> => {
      const list = getDB(key, initialData);
      const newEntity = {
        ...data,
        id: data.id || `${key.substring(0, 3)}-${Math.random().toString(36).substr(2, 9)}`
      } as T;
      list.unshift(newEntity);
      setDB(key, list);
      return newEntity;
    },
    update: async (id: string, data: Partial<T>): Promise<T> => {
      const list = getDB(key, initialData);
      const index = list.findIndex(item => item.id === id);
      if (index === -1) throw new Error(`${key} entity with ID ${id} not found.`);
      const updatedEntity = { ...list[index], ...data } as T;
      list[index] = updatedEntity;
      setDB(key, list);
      return updatedEntity;
    },
    delete: async (id: string): Promise<void> => {
      const list = getDB(key, initialData);
      setDB(key, list.filter(item => item.id !== id));
    }
  };
};

// ----------------------------------------------------
// BASE44 SDK API OBJECT
// ----------------------------------------------------

export const base44 = {
  entities: {
    Environment: createEntityStore<Environment>('environments', defaultEnvironments),
    TestSuite: createEntityStore<TestSuite>('suites', defaultTestSuites),
    TestRun: createEntityStore<TestRun>('runs', defaultTestRuns),
    ScheduledJob: createEntityStore<ScheduledJob>('schedules', defaultScheduledJobs),
    SapScript: createEntityStore<SapScript>('sapScripts', defaultSapScripts),
    ApiCollection: createEntityStore<ApiCollection>('apiCollections', defaultApiCollections),
    Artifact: createEntityStore<Artifact>('artifacts', defaultArtifacts),
    FeatureFlag: createEntityStore<FeatureFlag>('flags', defaultFeatureFlags),
    AuditLog: createEntityStore<AuditLog>('auditLogs', defaultAuditLogs),
    Notification: createEntityStore<Notification>('notifications', defaultNotifications),
  },
  users: {
    list: async (): Promise<User[]> => getDB('users', defaultUsers),
    inviteUser: async (email: string, role: 'admin' | 'user'): Promise<User> => {
      const userList = getDB('users', defaultUsers);
      const newUser: User = {
        id: `usr-${Math.random().toString(36).substr(2, 9)}`,
        email,
        name: email.split('@')[0].split('.').map(n => n.charAt(0).toUpperCase() + n.slice(1)).join(' '),
        role,
        status: 'invited',
        avatar_url: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=80&fit=crop&q=80',
        created_at: new Date().toISOString()
      };
      userList.push(newUser);
      setDB('users', userList);

      // Log action
      const logs = getDB('auditLogs', defaultAuditLogs);
      logs.unshift({
        id: `aud-${Math.random().toString(36).substr(2, 9)}`,
        action: 'User Invited',
        module: 'auth',
        details: `Invited user ${email} with role: ${role}`,
        environment_name: 'Production',
        user_email: 'vinay.developer@commerce-hub.com',
        severity: 'info',
        created_at: new Date().toISOString()
      });
      setDB('auditLogs', logs);

      return newUser;
    }
  }
};

// ----------------------------------------------------
// AUTOMATED BACKGROUND PROCESS SIMULATOR
// ----------------------------------------------------

let workerInterval: number | undefined;

export const startBackgroundSimulator = () => {
  if (typeof window === 'undefined') return;
  if (workerInterval) clearInterval(workerInterval);

  workerInterval = window.setInterval(async () => {
    // 1. Progress active and queued runs
    const runsList = getDB('runs', defaultTestRuns);
    const hasRunning = runsList.some(r => r.status === 'running');
    const queuedIdx = runsList.findIndex(r => r.status === 'queued');

    let updated = false;

    // A. Transition first queued to running if no other run is currently running
    if (!hasRunning && queuedIdx !== -1) {
      const suiteObj = getDB('suites', defaultTestSuites).find(s => s.id === runsList[queuedIdx].suite_id);
      runsList[queuedIdx].status = 'running';
      runsList[queuedIdx].progress = 10;
      runsList[queuedIdx].started_at = new Date().toISOString();
      runsList[queuedIdx].logs += `\n[${new Date().toLocaleTimeString()}] INFO - Transitioning from queued to RUNNING. Bootstrapping target tests.`;
      
      runsList[queuedIdx].steps = [
        { name: 'Environment Connection Hook', status: 'running', duration_ms: 0 },
        { name: 'Retrieve Suite Config', status: 'queued', duration_ms: 0 }
      ];

      updated = true;

      // Add to AuditLog
      const audit = getDB('auditLogs', defaultAuditLogs);
      audit.unshift({
        id: `aud-${Math.random().toString(36).substr(2, 9)}`,
        action: 'Test Run Started',
        module: 'automation',
        details: `Simulated run initialized for suite: ${runsList[queuedIdx].suite_name}`,
        environment_name: runsList[queuedIdx].environment_name,
        user_email: 'system.worker@commerce-hub.com',
        severity: 'info',
        created_at: new Date().toISOString()
      });
      setDB('auditLogs', audit);
    }

    // B. Progress any currently running job
    const runningIdx = runsList.findIndex(r => r.status === 'running');
    if (runningIdx !== -1) {
      const run = runsList[runningIdx];
      const nextProgress = run.progress + 25;

      if (nextProgress >= 100) {
        // Complete the run!
        run.progress = 100;
        const failedCount = Math.random() > 0.85 ? 1 : 0; // 15% failure rate
        run.passed_tests = run.total_tests - failedCount;
        run.failed_tests = failedCount;
        run.status = failedCount > 0 ? 'failed' : 'passed';
        run.finished_at = new Date().toISOString();
        run.duration_ms = Date.now() - new Date(run.started_at).getTime();
        
        if (failedCount > 0) {
          run.error_message = 'Failed Step Assertion: Target element not visible within timeout limits.';
          run.logs += `\n[${new Date().toLocaleTimeString()}] ERROR - Assert failed at step "Authorize Payment API Gateway Response". Expected 200 OK but was 403 Forbidden.`;
          run.logs += `\n[${new Date().toLocaleTimeString()}] CRITICAL - Suite execution stopped with failures. Elapsed time: ${Math.round(run.duration_ms / 1000)}s`;
          run.steps = run.steps.map(s => s.status === 'running' ? { ...s, status: 'failed', duration_ms: 1200, error: 'Payment authorization failed: 403 Forbidden' } : s);
          
          // Generate Artifacts (Screenshot & Video on Failure)
          const arts = getDB('artifacts', defaultArtifacts);
          const screenshotName = `failure_${run.suite_name.toLowerCase().replace(/ /g, '_')}_${run.id}.png`;
          const logName = `execution_${run.id}.log`;
          
          arts.unshift({
            id: `art-f-${Math.random().toString(36).substr(2, 9)}`,
            run_id: run.id,
            type: 'screenshot',
            name: screenshotName,
            file_url: 'https://cdn.commerce-hub.internal/artifacts/screenshots/failure_error_visual.png',
            size_bytes: 421000,
            environment_name: run.environment_name,
            suite_name: run.suite_name,
            created_at: new Date().toISOString()
          });

          arts.unshift({
            id: `art-l-${Math.random().toString(36).substr(2, 9)}`,
            run_id: run.id,
            type: 'log',
            name: logName,
            file_url: 'https://cdn.commerce-hub.internal/artifacts/logs/' + logName,
            size_bytes: 18200,
            environment_name: run.environment_name,
            suite_name: run.suite_name,
            created_at: new Date().toISOString()
          });

          setDB('artifacts', arts);

          // Add to system notifications
          const notifs = getDB('notifications', defaultNotifications);
          notifs.unshift({
            id: `not-${Math.random().toString(36).substr(2, 9)}`,
            title: `Run Failed: ${run.suite_name}`,
            message: `Manual trigger failed on ${run.environment_name}. Click to view logs.`,
            type: 'error',
            is_read: false,
            link: '/automation/runs',
            target_user: 'all',
            created_at: new Date().toISOString()
          });
          setDB('notifications', notifs);
        } else {
          run.logs += `\n[${new Date().toLocaleTimeString()}] SUCCESS - All ${run.total_tests} test cases validated successfully.`;
          run.logs += `\n[${new Date().toLocaleTimeString()}] INFO - Run completed cleanly. Dumping logs and clean teardown completed.`;
          run.steps = run.steps.map(s => s.status === 'running' || s.status === 'queued' ? { ...s, status: 'passed', duration_ms: 1500 } : s);

          // Seed log artifact
          const arts = getDB('artifacts', defaultArtifacts);
          arts.unshift({
            id: `art-l-${Math.random().toString(36).substr(2, 9)}`,
            run_id: run.id,
            type: 'log',
            name: `success_${run.id}.log`,
            file_url: `https://cdn.commerce-hub.internal/artifacts/logs/success_${run.id}.log`,
            size_bytes: 8400,
            environment_name: run.environment_name,
            suite_name: run.suite_name,
            created_at: new Date().toISOString()
          });
          setDB('artifacts', arts);
        }

        // AuditLog
        const audit = getDB('auditLogs', defaultAuditLogs);
        audit.unshift({
          id: `aud-${Math.random().toString(36).substr(2, 9)}`,
          action: 'Test Run Finished',
          module: 'automation',
          details: `Run ${run.id} finished with status: ${run.status.toUpperCase()}. Pass rate: ${Math.round((run.passed_tests / run.total_tests) * 100)}%`,
          environment_name: run.environment_name,
          user_email: 'system.worker@commerce-hub.com',
          severity: run.status === 'failed' ? 'warning' : 'info',
          created_at: new Date().toISOString()
        });
        setDB('auditLogs', audit);

      } else {
        run.progress = nextProgress;
        run.logs += `\n[${new Date().toLocaleTimeString()}] INFO - Execution progress: ${run.progress}%. Running validation batch ${Math.round(run.progress / 25)}...`;
        
        // Progress steps
        if (run.progress === 35) {
          run.steps = [
            { name: 'Environment Connection Hook', status: 'passed', duration_ms: 350 },
            { name: 'Retrieve Suite Config', status: 'passed', duration_ms: 220 },
            { name: 'Resolve Host API Connectivity', status: 'running', duration_ms: 0 },
            { name: 'Assert Authentication Validation Rules', status: 'queued', duration_ms: 0 }
          ];
        } else if (run.progress === 60) {
          run.steps = [
            { name: 'Environment Connection Hook', status: 'passed', duration_ms: 350 },
            { name: 'Retrieve Suite Config', status: 'passed', duration_ms: 220 },
            { name: 'Resolve Host API Connectivity', status: 'passed', duration_ms: 450 },
            { name: 'Assert Authentication Validation Rules', status: 'running', duration_ms: 0 },
            { name: 'Finalize Pipeline Asserts', status: 'queued', duration_ms: 0 }
          ];
        } else if (run.progress === 85) {
          run.steps = [
            { name: 'Environment Connection Hook', status: 'passed', duration_ms: 350 },
            { name: 'Retrieve Suite Config', status: 'passed', duration_ms: 220 },
            { name: 'Resolve Host API Connectivity', status: 'passed', duration_ms: 450 },
            { name: 'Assert Authentication Validation Rules', status: 'passed', duration_ms: 1200 },
            { name: 'Finalize Pipeline Asserts', status: 'running', duration_ms: 0 }
          ];
        }
      }
      updated = true;
    }

    // 2. Scheduler Trigger Simulation
    // Triggers a random active scheduled job every ~60 seconds (15 intervals of 4s)
    if (Math.random() > 0.93) {
      const activeSchedules = getDB('schedules', defaultScheduledJobs).filter(s => s.is_active);
      if (activeSchedules.length > 0) {
        const randJob = activeSchedules[Math.floor(Math.random() * activeSchedules.length)];
        
        // Let's launch this suite!
        const targetSuite = getDB('suites', defaultTestSuites).find(s => s.id === randJob.suite_id);
        const targetEnv = getDB('environments', defaultEnvironments).find(e => e.id === targetSuite?.environment_id || 'env-1');

        if (targetSuite && targetEnv) {
          // Trigger the job!
          const newRun: TestRun = {
            id: `run-${Math.random().toString(36).substr(2, 9)}`,
            suite_id: targetSuite.id,
            suite_name: targetSuite.name,
            environment_id: targetEnv.id,
            environment_name: targetEnv.name,
            status: 'queued',
            progress: 0,
            total_tests: targetSuite.test_count,
            passed_tests: 0,
            failed_tests: 0,
            skipped_tests: 0,
            duration_ms: 0,
            started_at: new Date().toISOString(),
            triggered_by: 'scheduler',
            logs: `[${new Date().toLocaleTimeString()}] INFO - Scheduled job "${randJob.name}" automatically triggered. Initializing.`,
            steps: [{ name: 'Scheduler Bootstrap', status: 'queued', duration_ms: 0 }]
          };

          // Append to runs
          const activeRuns = getDB('runs', defaultTestRuns);
          activeRuns.unshift(newRun);
          setDB('runs', activeRuns);

          // Update Schedule last/next run times
          const updatedSchedules = getDB('schedules', defaultScheduledJobs).map(s => {
            if (s.id === randJob.id) {
              return {
                ...s,
                last_run_at: new Date().toISOString(),
                next_run_at: new Date(Date.now() + 3600000).toISOString() // 1 hour later
              };
            }
            return s;
          });
          setDB('schedules', updatedSchedules);

          // AuditLog
          const audit = getDB('auditLogs', defaultAuditLogs);
          audit.unshift({
            id: `aud-${Math.random().toString(36).substr(2, 9)}`,
            action: 'Scheduled Job Triggered',
            module: 'automation',
            details: `Job "${randJob.name}" launched suite "${targetSuite.name}".`,
            environment_name: targetEnv.name,
            user_email: 'scheduler.daemon@commerce-hub.com',
            severity: 'info',
            created_at: new Date().toISOString()
          });
          setDB('auditLogs', audit);

          updated = true;
        }
      }
    }

    if (updated) {
      setDB('runs', runsList);
      // Dispatch a storage event to alert react-query components
      window.dispatchEvent(new Event('storage'));
    }
  }, 4000);
};

// Start immediately on script load
startBackgroundSimulator();
