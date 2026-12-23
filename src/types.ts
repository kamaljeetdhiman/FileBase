export type CurrencyCode = 'INR' | 'USD';
export type ThemeMode = 'light' | 'dark';
export type SyncStateKind =
  | 'idle'
  | 'syncing'
  | 'synced'
  | 'waiting'
  | 'offline'
  | 'error'
  | 'unconfigured'
  | 'auth_required';

export type DatePreset = 'all' | 'today' | 'week' | 'month' | 'custom';
export type LedgerViewMode = 'grouped' | 'date' | 'customer' | 'flat';
export type ActiveTab = 'ledger' | 'monthly' | 'customers';

export interface LedgerRecord {
  id: string;
  date: string; // YYYY-MM-DD
  customer_name: string;
  item_name: string;
  quantity: number;
  unit_price: number;
  total_price: number;
  notes: string;
  updated_at: string;
}

export interface NewRecordInput {
  date: string;
  customer_name: string;
  item_name: string;
  quantity: number;
  unit_price: number;
  notes?: string;
}

export interface AppSettings {
  sheetId: string | null;
  sheetTitle: string | null;
  sheetTabName: string;
  numericSheetId: number | null;
  sheetUrl: string | null;
  currency: CurrencyCode;
  theme: ThemeMode;
  writeFormula: boolean;
  sheetLayout: 'clinic' | 'standard';
  onboardingDismissed: boolean;
}

export interface AuthPublicState {
  encryptionAvailable: boolean;
  hasBundledOAuth?: boolean;
  hasOAuthConfig?: boolean;
  hasClientId: boolean;
  clientId: string;
  hasClientSecret: boolean;
  hasGeminiApiKey: boolean;
  isAuthenticated: boolean;
  hasRefreshToken: boolean;
  userEmail: string | null;
}

export interface PublicAppState {
  settings: AppSettings;
  auth: AuthPublicState;
}

export interface CustomerProfile {
  name: string;
  address: string;
  referencePerson?: string;
  pendingAmount: number;
  extraAmount: number;
  updated_at: string;
}

export interface LedgerSnapshot {
  sheetId: string | null;
  records: LedgerRecord[];
  customerProfiles: Record<string, CustomerProfile>;
  pendingCount: number;
  pendingIds: string[];
  failedIds: string[];
  lastSyncedAt: string | null;
  lastError: string | null;
}

export interface SyncStatus {
  status: SyncStateKind;
  isOnline: boolean;
  pendingCount: number;
  retryInSeconds?: number | null;
  lastMergeStats?: {
    addedFromRemote: number;
    updatedFromRemote: number;
    deletedFromRemote: number;
    keptLocal: number;
    conflicts: number;
  } | null;
  lastSyncedAt: string | null;
  lastError: string | null;
  sheetId: string | null;
  sheetTitle: string | null;
  sheetTabName: string | null;
}

export interface BootstrapPayload extends PublicAppState {
  ledger: LedgerSnapshot;
  sync: SyncStatus;
  appVersion: string;
}

export interface DiagnosticsInfo {
  userDataDir: string;
  cachePath: string;
  pendingQueueLength: number;
  pendingActionCount: number;
  recordCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
  recentQueueErrors: Array<{ type: string; attempts: number; lastError: string }>;
}

export interface ImportColumnMapping {
  date: string;
  customer_name: string;
  item_name: string;
  quantity: string;
  unit_price: string;
  total_price: string;
  notes: string;
}

export interface ImportTablePreview {
  canceled?: boolean;
  filePath: string;
  fileName: string;
  sheetNames: string[];
  activeSheet: string;
  headerRowIndex: number;
  headerConfidence: 'high' | 'medium' | 'low';
  maxHeaderRowOptions: number;
  headers: string[];
  sampleRows: Array<Record<string, unknown>>;
  rawTopRows: Array<{ rowNumber: number; cells: string[] }>;
  totalRows: number;
  suggestedMapping: ImportColumnMapping;
  mappingConfidence: Partial<Record<keyof ImportColumnMapping, 'high' | 'medium' | 'low'>>;
  mappingReasons: Partial<Record<keyof ImportColumnMapping, string>>;
  detectedDateOrder: 'DMY' | 'MDY';
  usedPreset: boolean;
  headerFingerprint: string;
  defaultForwardFill: boolean;
  defaultSkipTotals: boolean;
  detectedFormat: 'tabular' | 'grouped';
  defaultAllSheets?: boolean;
}

export interface ImportSheetBreakdownItem {
  sheetName: string;
  visitsCount: number;
  recordCount: number;
  totalAmount: number;
}

export interface ImportMappedPreviewResult {
  validCount: number;
  visitsCount?: number;
  sheetBreakdown?: ImportSheetBreakdownItem[];
  previewRows: Array<Omit<LedgerRecord, 'id' | 'updated_at'>>;
  skipped: number;
  skippedBreakdown: {
    total?: number;
    headerRepeat?: number;
    blank?: number;
    invalidDate?: number;
  };
  warnings: string[];
}

export interface ImportAiSuggestResult {
  table: ImportTablePreview;
  explanation: string;
  model: string;
}

export interface ImportCommitResult {
  importedCount: number;
  skipped: number;
  warnings: string[];
  ledger: LedgerSnapshot;
}

export interface CustomerSummaryRow {
  customerName: string;
  address: string;
  referencePerson: string;
  pendingAmount: number;
  extraAmount: number;
  pendingDate: string | null;
  extraDate: string | null;
  hasPendingNote: boolean;
  totalTransactions: number;
  totalQuantity: number;
  totalAmount: number;
  lastTransactionDate: string;
}

export interface MonthlySummaryRow {
  monthKey: string; // YYYY-MM
  year: string; // YYYY
  label: string; // December 2026
  shortLabel: string; // Dec '26
  startDate: string; // YYYY-MM-01
  endDate: string; // YYYY-MM-DD
  totalTransactions: number;
  totalQuantity: number;
  totalAmount: number;
  avgBill: number;
  uniqueCustomers: number;
  momChangePct: number | null;
}

export interface FileBaseBridge {
  bootstrap: () => Promise<BootstrapPayload>;
  updateSettings: (
    patch: Partial<Pick<AppSettings, 'currency' | 'theme' | 'writeFormula' | 'sheetLayout' | 'onboardingDismissed'>>,
  ) => Promise<PublicAppState>;
  openSheetInBrowser: () => Promise<{ opened: boolean; url: string }>;
  openExternalUrl: (url: string) => Promise<{ opened: boolean }>;
  getDiagnostics: () => Promise<DiagnosticsInfo>;

  saveOAuthCredentials: (payload: { clientId: string; clientSecret: string }) => Promise<PublicAppState>;
  signInWithGoogle: (options?: {
    mode?: 'signup' | 'signin';
    allowDriveEdit?: boolean;
    autoCreateSheet?: boolean;
    sheetTitle?: string;
  }) => Promise<PublicAppState & { autoCreatedSheet?: boolean }>;
  cancelSignIn: () => Promise<{ cancelled: boolean }>;
  signOutGoogle: () => Promise<PublicAppState>;
  clearAllCredentials: () => Promise<PublicAppState>;

  createNewSheet: (title?: string) => Promise<PublicAppState & { ledger: LedgerSnapshot }>;
  connectExistingSheet: (urlOrId: string) => Promise<PublicAppState & { ledger: LedgerSnapshot }>;
  disconnectSheet: () => Promise<PublicAppState>;

  addRecord: (record: NewRecordInput) => Promise<{ record: LedgerRecord; ledger: LedgerSnapshot }>;
  addRecordsBatch: (payload: {
    records: NewRecordInput[];
    customerProfile?: {
      name: string;
      address?: string;
      referencePerson?: string;
      pendingAmount?: number;
      extraAmount?: number;
    };
  }) => Promise<{ records: LedgerRecord[]; ledger: LedgerSnapshot }>;
  updateRecord: (id: string, patch: Partial<NewRecordInput>) => Promise<{ record: LedgerRecord; ledger: LedgerSnapshot }>;
  deleteRecord: (id: string) => Promise<{ deleted: boolean; ledger: LedgerSnapshot }>;
  bulkDeleteRecords: (ids: string[]) => Promise<{ deletedCount: number; ledger: LedgerSnapshot }>;
  upsertCustomerProfile: (payload: {
    name: string;
    address?: string;
    referencePerson?: string;
    pendingAmount?: number;
    extraAmount?: number;
    learnTerms?: Array<{ term: string; targetKind: 'address' | 'reference' }>;
  }) => Promise<{ profile: CustomerProfile; reclassifiedCount?: number; ledger: LedgerSnapshot }>;
  exportCsvBackup: () => Promise<{ canceled: boolean; filePath?: string; count?: number }>;

  saveGeminiApiKey: (apiKey: string) => Promise<PublicAppState>;
  pickImportFile: () => Promise<{ canceled: true } | ImportTablePreview>;
  importDroppedFile?: (file: File) => Promise<ImportTablePreview>;
  getDroppedFilePath?: (file: File) => string;
  loadImportSheet: (payload: {
    filePath: string;
    sheetName: string;
    headerRowIndex?: number;
  }) => Promise<ImportTablePreview>;
  previewImportMapped: (payload: {
    filePath: string;
    sheetName: string;
    mapping: ImportColumnMapping;
    dateOrder: 'DMY' | 'MDY';
    headerRowIndex: number;
    forwardFill: boolean;
    skipTotals: boolean;
    importMode?: 'tabular' | 'grouped';
    amountIsLineTotal?: boolean;
    allSheets?: boolean;
  }) => Promise<ImportMappedPreviewResult>;
  suggestImportWithAI: (payload: {
    filePath: string;
    sheetName: string;
    tempApiKey?: string;
  }) => Promise<ImportAiSuggestResult>;
  commitImport: (payload: {
    filePath: string;
    sheetName: string;
    mapping: ImportColumnMapping;
    dateOrder: 'DMY' | 'MDY';
    headerRowIndex: number;
    forwardFill: boolean;
    skipTotals: boolean;
    rememberPreset?: boolean;
    importMode?: 'tabular' | 'grouped';
    amountIsLineTotal?: boolean;
    allSheets?: boolean;
  }) => Promise<ImportCommitResult>;

  syncNow: (options?: { pullAfterFlush?: boolean; forceRetryErrors?: boolean }) => Promise<SyncStatus>;
  notifyNetworkStatus: (isOnline: boolean) => Promise<SyncStatus>;
  clearPendingQueue: () => Promise<SyncStatus>;

  onSyncStatus: (callback: (status: SyncStatus) => void) => () => void;
  onLedgerUpdated: (callback: (snapshot: LedgerSnapshot) => void) => () => void;
  onAuthStateChanged: (callback: (state: PublicAppState) => void) => () => void;
}

declare global {
  interface Window {
    filebase?: FileBaseBridge;
  }
}
