import type { CategoryGroup, RecurringFunding } from './lib/budgetFunding';
// A thin adapter over Wails-generated functions that also falls back to window.go.main.App
// This stabilizes imports in tests and in environments where the generated module may not be ready.

// Import the generated Wails bindings if available in the build context
// The path is relative to src/: ../wailsjs/go/main/App
import * as WailsApp from '../wailsjs/go/main/App';

// Helper to call either window.go.main.App or the imported Wails module
const call =
  (fnName: string) =>
  async (...args: any[]) => {
    const winApp = (globalThis as any)?.go?.main?.App;
    if (winApp && typeof winApp[fnName] === 'function') {
      return await winApp[fnName](...args);
    }
    const modFn = (WailsApp as any)[fnName];
    if (typeof modFn === 'function') {
      return await modFn(...args);
    }
    throw new Error(`Wails adapter: function not available: ${fnName}`);
  };

// Export the specific functions currently used by the app
export const GetHouseholdStatus = call('GetHouseholdStatus');
export const GetOnboardingDraft = call('GetOnboardingDraft') as () => Promise<string>;
export const SaveOnboardingDraft = call('SaveOnboardingDraft') as (data: string) => Promise<void>;
export const UnlockHousehold = call('UnlockHousehold');
export const GetAccounts = call('GetAccounts');
export const UpdateManualAccount = call('UpdateManualAccount');
export const GetTransactions = call('GetTransactions');
export const UpdateTransaction = call('UpdateTransaction');
export const DeleteTransaction = call('DeleteTransaction');
export const SaveStatementReview = call('SaveStatementReview') as (
  payload: string
) => Promise<{ id: number; created: boolean }>;
export const ListStatementReviews = call('ListStatementReviews') as () => Promise<
  { id: number; label: string; from: string; to: string }[] | null
>;
export const GetStatementReview = call('GetStatementReview') as (id: number) => Promise<string>;
export const GetCategories = call('GetCategories');
export const GetCategoryGroups = call('GetCategoryGroups') as () => Promise<CategoryGroup[]>;
export const SaveCategoryInGroup = call('SaveCategoryInGroup') as (
  id: number,
  name: string,
  groupId: number | null
) => Promise<import('../wailsjs/go/models').models.Category>;
export const SaveCategoryGroup = call('SaveCategoryGroup') as (
  group: CategoryGroup
) => Promise<CategoryGroup>;
export const DeleteCategoryGroup = call('DeleteCategoryGroup') as (id: number) => Promise<void>;
export const GetBudgetFundingRoundUp = call('GetBudgetFundingRoundUp') as () => Promise<boolean>;
export const SetBudgetFundingRoundUp = call('SetBudgetFundingRoundUp') as (
  round: boolean
) => Promise<void>;
export const GetRecurringFundingPlan = call('GetRecurringFundingPlan') as (
  from: string,
  to: string
) => Promise<RecurringFunding[]>;
export const GetBudgetRecurringFunding = call('GetBudgetRecurringFunding') as (
  periodId: number
) => Promise<RecurringFunding[]>;
export const ApplyRecurringFunding = call('ApplyRecurringFunding') as (
  periodId: number
) => Promise<void>;
export const SaveBudgetTemplate = call('SaveBudgetTemplate') as (
  amounts: Record<number, number>,
  periodId: number,
  roundUp: boolean
) => Promise<void>;
export const AddCategory = call('AddCategory');
export const AddCategoryWithDefault = call('AddCategoryWithDefault');
export const DeleteCategory = call('DeleteCategory');
export const UpdateCategoryDefaultAmount = call('UpdateCategoryDefaultAmount');
export const UpdateCategory = call('UpdateCategory');
export const AddAccount = call('AddAccount');
export const DeleteAccount = call('DeleteAccount');
export const UpdateAccountCashFlowInclusion = call('UpdateAccountCashFlowInclusion');
export const AddTransaction = call('AddTransaction');
export const GetBills = call('GetBills');
export const AddBill = call('AddBill');
export const UpdateBill = call('UpdateBill');
export const DeleteBill = call('DeleteBill');
export const GetCashFlowSettings = call('GetCashFlowSettings');
export const UpdateCashFlowSettings = call('UpdateCashFlowSettings');
export const GetCashFlowSummary = call('GetCashFlowSummary');

export const GetBudgetPeriods = call('GetBudgetPeriods');
export const AddBudgetPeriod = call('AddBudgetPeriod');
export const UpdateBudgetPeriod = call('UpdateBudgetPeriod');
export const PopulateBudgetPeriodFromDefaults = call('PopulateBudgetPeriodFromDefaults');
export const GetBudgetDefaultAmountsFromPeriod = call('GetBudgetDefaultAmountsFromPeriod') as (
  id: number
) => Promise<Record<number, number>>;
export const GetScheduledIncomeForBudget = call('GetScheduledIncomeForBudget') as (
  id: number
) => Promise<Record<number, number>>;
export const SaveBudgetDefaults = call('SaveBudgetDefaults') as (
  amounts: Record<number, number>
) => Promise<void>;
export const SaveBudgetDefaultsAndPeriod = call('SaveBudgetDefaultsAndPeriod') as (
  amounts: Record<number, number>,
  id: number
) => Promise<void>;
export const CloseAndCreateBudgetPeriod = call('CloseAndCreateBudgetPeriod');
export const StartNextBudget = call('StartNextBudget');
export const GetCarryStatus = call('GetCarryStatus');
export const ReconcileBudgetCarry = call('ReconcileBudgetCarry');

export const GetBudgetAllocationsByBudgetPeriodID = call('GetBudgetAllocationsByBudgetPeriodID');
export const AddBudgetAllocation = call('AddBudgetAllocation');
export const AddBudgetEnvelope = call('AddBudgetEnvelope');
export const UpdateBudgetAllocation = call('UpdateBudgetAllocation');
export const DeleteBudgetAllocation = call('DeleteBudgetAllocation');

// Envelope-related (future-proof)
export const CreateEnvelope = call('CreateEnvelope');

// Data management
export const ClearAllData = call('ClearAllData');

// Optional bank feeds: all provider calls and credentials stay in Go.
export const GetBankFeedView = call('GetBankFeedView');
export const GetBankAccountLabels = call('GetBankAccountLabels');
export const SetBankAccountLabel = call('SetBankAccountLabel');
export const SetBankTransactionCategory = call('SetBankTransactionCategory');
export const SetBankTransactionExcluded = call('SetBankTransactionExcluded');
export const StartBankLink = call('StartBankLink');
export const FinishBankLink = call('FinishBankLink');
export const ImportBankFeeds = call('ImportBankFeeds');
export const ImportBankFeed = call('ImportBankFeed');

export const DisconnectBankFeed = call('DisconnectBankFeed');
export const CancelBankLink = call('CancelBankLink');

export const SetOccurrenceSettled = call('SetOccurrenceSettled') as (
  kind: string,
  id: number,
  date: string,
  settled: boolean
) => Promise<void>;
export const GetIncomeSchedules = call('GetIncomeSchedules');
export const SaveIncomeSchedule = call('SaveIncomeSchedule');
export const DeleteIncomeSchedule = call('DeleteIncomeSchedule');
export const SeedOnboarding = call('SeedOnboarding');
export const SaveBillSchedule = call('SaveBillSchedule');
export const GetPlanningCalendar = call('GetPlanningCalendar');
export const PreviewBudgetWindow = call('PreviewBudgetWindow');
export const UpdateBudgetPeriodStatus = call('UpdateBudgetPeriodStatus');
export const GetBudgetReview = call('GetBudgetReview');
