import { type TransactionFilter } from '@/lib/transactionBrowser';
import { onBankFeedsUpdated } from '@/lib/bankUpdates';
import { errorText, nextBudgetDates, todayKey } from '@/lib/planning';
import BudgetDateFields from '@/components/BudgetDateFields';
import ScheduledActivityPreview from '@/components/ScheduledActivityPreview';
import BudgetCloseoutPanel from '@/components/BudgetCloseoutPanel';
import BudgetDefaultsDialog from '@/components/BudgetDefaultsDialog';
import BudgetProgress from '@/components/BudgetProgress';
import BudgetSummary from '@/components/BudgetSummary';
import { fundingTotal, type CategoryGroup, type RecurringFunding } from '@/lib/budgetFunding';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { cn, formatMoney } from '@/lib/utils';
import { Edit2, Plus, Save, Trash2, X } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { models } from '../../wailsjs/go/models';
import AddBudgetAllocationForm from '../components/AddBudgetAllocationForm';
import AddCategoryForm from '../components/AddCategoryForm';
import AddBudgetPeriodForm from '../components/AddBudgetPeriodForm';
import BudgetPeriodItem from '../components/BudgetPeriodItem';
import {
  DeleteBudgetAllocation,
  GetBudgetAllocationsByBudgetPeriodID,
  GetBudgetPeriods,
  GetCategories,
  GetBudgetReview,
  UpdateBudgetAllocation,
  UpdateBudgetPeriod,
  PopulateBudgetPeriodFromDefaults,
  StartNextBudget,
  GetCarryStatus,
  ReconcileBudgetCarry,
  UpdateBudgetPeriodStatus,
  GetCategoryGroups,
  GetBudgetRecurringFunding,
  ApplyRecurringFunding,
} from '../wailsAdapter';

const BudgetPage: React.FC<{
  onBrowseTransactions?: (filter: TransactionFilter) => void;
  onRecurring?: () => void;
}> = ({ onBrowseTransactions, onRecurring }) => {
  const money = (value: number) => `${value < 0 ? '-' : ''}$${formatMoney(Math.abs(value))}`;
  const [budgetPeriods, setBudgetPeriods] = useState<models.BudgetPeriod[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [closeoutRevision, setCloseoutRevision] = useState(0);
  const [selectedPeriod, setSelectedPeriod] = useState<models.BudgetPeriod | null>(null);
  const [allocations, setAllocations] = useState<models.BudgetAllocation[]>([]);
  const [isLoadingAllocations, setIsLoadingAllocations] = useState<boolean>(false);
  const [allocationsError, setAllocationsError] = useState<string | null>(null);
  const [activity, setActivity] = useState<{
    spentByCategory: Record<number, number>;
    incomeByCategory: Record<number, number>;
    expectedScheduledIncome: number;
    activeIncomeSchedules: number;
  } | null>(null);
  const [activityError, setActivityError] = useState<string | null>(null);
  const [activityWarnings, setActivityWarnings] = useState<string[]>([]);
  const [carry, setCarry] = useState<{
    sourceId: number;
    sourceName: string;
    sourceStatus: string;
    amounts: Record<number, number>;
    changes: Record<number, number>;
    reviewError: string;
  } | null>(null);
  const [carryError, setCarryError] = useState('');
  const [reconciling, setReconciling] = useState(false);

  const [categories, setCategories] = useState<models.Category[]>([]);
  const [categoryGroups, setCategoryGroups] = useState<CategoryGroup[]>([]);
  const [funding, setFunding] = useState<RecurringFunding[]>([]);
  const [fundingBusy, setFundingBusy] = useState(false);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const allocationRequest = useRef(0);
  const selectedId = useRef<number | null>(null);
  const [isLoadingCategories, setIsLoadingCategories] = useState<boolean>(true);
  const [categoriesError, setCategoriesError] = useState<string | null>(null);

  const [showAddAllocationForm, setShowAddAllocationForm] = useState<boolean>(false);
  const [isCreatePeriodOpen, setIsCreatePeriodOpen] = useState<boolean>(false);
  const [isHandoffOpen, setIsHandoffOpen] = useState<boolean>(false);
  const [handoffSource, setHandoffSource] = useState<models.BudgetPeriod | null>(null);
  const [nextPeriodName, setNextPeriodName] = useState('');
  const [nextPeriodCadence, setNextPeriodCadence] = useState('custom');
  const [nextPeriodStart, setNextPeriodStart] = useState('');
  const [nextPeriodEnd, setNextPeriodEnd] = useState('');
  const [handoffError, setHandoffError] = useState<string | null>(null);
  const [isHandingOff, setIsHandingOff] = useState(false);
  const [isCreateCategoryOpen, setIsCreateCategoryOpen] = useState<boolean>(false);

  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState<boolean>(false);
  const [allocationToDelete, setAllocationToDelete] = useState<number | null>(null);

  // Inline editing state
  const [editingAllocationId, setEditingAllocationId] = useState<number | null>(null);
  const [editingAmount, setEditingAmount] = useState<string>('');

  // Period editing state
  const [isEditPeriodOpen, setIsEditPeriodOpen] = useState<boolean>(false);
  const [editPeriodName, setEditPeriodName] = useState<string>('');
  const [editPeriodStart, setEditPeriodStart] = useState<string>('');
  const [editPeriodEnd, setEditPeriodEnd] = useState<string>('');

  const fetchBudgetPeriods = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const periods = await GetBudgetPeriods();
      setBudgetPeriods(periods || []);
      // If we have a selected period, update it with the latest data
      if (!selectedPeriod && !selectedId.current) {
        const today = todayKey();
        const current = (periods || [])
          .filter(
            (p: models.BudgetPeriod) =>
              p.status === 'Open' &&
              String(p.startDate).slice(0, 10) <= today &&
              String(p.endDate).slice(0, 10) >= today
          )
          .sort(
            (a: models.BudgetPeriod, b: models.BudgetPeriod) =>
              String(b.startDate).localeCompare(String(a.startDate)) || b.id - a.id
          )[0];
        if (current) handlePeriodSelect(current);
      }
      if (selectedPeriod) {
        const updated = periods.find((p: models.BudgetPeriod) => p.id === selectedPeriod.id);
        if (updated) setSelectedPeriod(updated);
      }
    } catch (err: any) {
      console.error('Error fetching budget periods:', err);
      setError(err.message || 'Failed to fetch budget periods');
    } finally {
      setIsLoading(false);
    }
  };

  const fetchCategories = async () => {
    setIsLoadingCategories(true);
    setCategoriesError(null);
    try {
      const [cats, groups] = await Promise.all([GetCategories(), GetCategoryGroups()]);
      setCategories(cats || []);
      setCategoryGroups(groups || []);
    } catch (err: any) {
      console.error('Error fetching categories:', err);
      setCategoriesError(err.message || 'Failed to fetch categories');
    } finally {
      setIsLoadingCategories(false);
    }
  };

  useEffect(() => {
    fetchBudgetPeriods();
    fetchCategories();
  }, []);

  const handleBudgetPeriodAdded = () => {
    fetchBudgetPeriods();
    setIsCreatePeriodOpen(false);
  };

  const openHandoff = (source: models.BudgetPeriod | null) => {
    if (!source) return;
    setHandoffSource(source);
    const dates = nextBudgetDates(String(source.startDate), String(source.endDate));
    setNextPeriodName('');
    setNextPeriodCadence(dates.cadence);
    setNextPeriodStart(dates.start);
    setNextPeriodEnd(dates.end);
    setHandoffError(null);
    setIsHandoffOpen(true);
  };

  const completeHandoff = async () => {
    if (!handoffSource) return;
    setHandoffError(null);
    setIsHandingOff(true);
    try {
      const next = await StartNextBudget(
        handoffSource.id,
        nextPeriodName,
        nextPeriodStart,
        nextPeriodEnd
      );
      await fetchBudgetPeriods();
      handlePeriodSelect(next);
      setIsHandoffOpen(false);
    } catch (err: unknown) {
      setHandoffError(errorText(err));
    } finally {
      setIsHandingOff(false);
    }
  };

  const handlePeriodSelect = (period: models.BudgetPeriod) => {
    selectedId.current = period.id;
    allocationRequest.current++;
    setAllocations([]);
    setFunding([]);
    setActivity(null);
    setIsLoadingAllocations(true);
    setSelectedPeriod(period);
    setShowAddAllocationForm(false);
    setEditingAllocationId(null);
  };

  const fetchAllocationsForSelectedPeriod = async () => {
    if (!selectedPeriod || selectedPeriod.id !== selectedId.current) return;
    const version = ++allocationRequest.current;
    setIsLoadingAllocations(true);
    setAllocationsError(null);
    try {
      const [fetchedAllocations, reserves] = await Promise.all([
        GetBudgetAllocationsByBudgetPeriodID(selectedPeriod.id),
        GetBudgetRecurringFunding(selectedPeriod.id),
      ]);
      if (version !== allocationRequest.current) return;
      setAllocations(fetchedAllocations || []);
      setFunding(reserves || []);
      setCloseoutRevision((v) => v + 1);
    } catch (err: any) {
      if (version !== allocationRequest.current) return;
      console.error(`Error fetching allocations for period ${selectedPeriod.id}:`, err);
      setAllocationsError(err.message || 'Failed to fetch allocations');
    } finally {
      if (version === allocationRequest.current) setIsLoadingAllocations(false);
    }
  };

  useEffect(() => {
    if (selectedPeriod) {
      fetchAllocationsForSelectedPeriod();
    } else {
      setAllocations([]);
    }
    return () => {
      allocationRequest.current++;
    };
  }, [selectedPeriod]);

  useEffect(() => {
    if (!selectedPeriod) {
      setActivity(null);
      return;
    }
    let active = true;
    let version = 0;
    const load = async () => {
      const request = ++version;
      setActivity(null);
      setActivityError(null);
      setActivityWarnings([]);
      setCarry(null);
      setCarryError('');
      try {
        const [review, carryStatus] = await Promise.all([
          GetBudgetReview(selectedPeriod.id),
          GetCarryStatus(selectedPeriod.id),
        ]);
        if (!active || request !== version) return;
        if (review.bankNotice?.includes('could not be opened')) throw new Error(review.bankNotice);
        setCarry(carryStatus || null);
        setActivity({
          spentByCategory: review.spentByCategory || {},
          incomeByCategory: review.incomeByCategory || {},
          expectedScheduledIncome: review.expectedScheduledIncome || 0,
          activeIncomeSchedules: review.activeIncomeSchedules || 0,
        });
        const warnings: string[] = [];
        if (review.uncategorizedCount)
          warnings.push(`${review.uncategorizedCount} bank transactions need a category`);
        if (review.unsupportedCurrencyCount)
          warnings.push(`${review.unsupportedCurrencyCount} unconverted transactions excluded`);
        if (review.manualCount && review.importedCount)
          warnings.push('Manual and bank transactions may overlap');
        if (review.possibleBankOverlap)
          warnings.push('Connected and disconnected bank transactions may overlap');
        setActivityWarnings(warnings);
      } catch (err: any) {
        if (active && request === version)
          setActivityError(err.message || 'Unable to load transaction totals');
      }
    };
    void load();
    const unsubscribe = onBankFeedsUpdated(() => void load());
    return () => {
      active = false;
      unsubscribe();
    };
  }, [selectedPeriod?.id, selectedPeriod?.startDate, selectedPeriod?.endDate, closeoutRevision]);

  const reconcile = async () => {
    if (!selectedPeriod || reconciling) return;
    setReconciling(true);
    setCarryError('');
    try {
      await ReconcileBudgetCarry(selectedPeriod.id);
      await fetchAllocationsForSelectedPeriod();
    } catch (error) {
      setCarryError(errorText(error));
    } finally {
      setReconciling(false);
    }
  };

  const handleAllocationModified = () => {
    setShowAddAllocationForm(false);
    if (selectedPeriod) {
      fetchAllocationsForSelectedPeriod();
    }
  };

  const handleCategoryCreatedFromBudget = (keepOpen = false) => {
    fetchCategories();
    if (!keepOpen) setIsCreateCategoryOpen(false);
  };

  const populateFromDefaults = async () => {
    if (!selectedPeriod) return;
    try {
      await PopulateBudgetPeriodFromDefaults(selectedPeriod.id);
      fetchAllocationsForSelectedPeriod();
    } catch (err: any) {
      setAllocationsError(err.message || 'Failed to populate defaults');
    }
  };

  const getCategoryName = (categoryId: number): string => {
    const category = categories.find((cat) => cat.id === categoryId);
    return category ? category.name : 'Unknown Category';
  };

  const allocationType = (allocation: models.BudgetAllocation) =>
    categories.find((category) => category.id === allocation.categoryId)?.type || 'Expense';
  const allocationGroup = (allocation: models.BudgetAllocation) => {
    const group = categoryGroups.find(
      (group) =>
        group.type === allocationType(allocation) &&
        group.categoryIds.includes(allocation.categoryId)
    );
    return (
      group?.name ?? (allocationType(allocation) === 'Income' ? 'Income' : 'Ungrouped expenses')
    );
  };
  const groupKey = (allocation: models.BudgetAllocation) =>
    `${allocationType(allocation)}-${allocationGroup(allocation)}`;
  const actual = (allocation: models.BudgetAllocation) =>
    (allocationType(allocation) === 'Income'
      ? activity?.incomeByCategory
      : activity?.spentByCategory)?.[allocation.categoryId] ?? 0;
  const displayAllocations = [...allocations].sort(
    (a, b) =>
      Number(allocationType(b) === 'Income') - Number(allocationType(a) === 'Income') ||
      allocationGroup(a).localeCompare(allocationGroup(b)) ||
      getCategoryName(a.categoryId).localeCompare(getCategoryName(b.categoryId))
  );
  const sumPlanned = (type: string) =>
    allocations
      .filter((a) => allocationType(a) === type)
      .reduce((sum, a) => sum + a.allocatedAmount, 0);
  const expenseGroups = [
    ...new Set(
      displayAllocations.filter((a) => allocationType(a) === 'Expense').map(allocationGroup)
    ),
  ].map((name) => {
    const entries = allocations.filter(
      (a) => allocationType(a) === 'Expense' && allocationGroup(a) === name
    );
    return {
      name,
      planned: entries.reduce((sum, a) => sum + a.allocatedAmount, 0),
      actual: entries.reduce((sum, a) => sum + actual(a), 0),
    };
  });
  const updateFunding = async () => {
    if (!selectedPeriod || fundingBusy) return;
    setFundingBusy(true);
    setAllocationsError(null);
    try {
      await ApplyRecurringFunding(selectedPeriod.id);
      await fetchAllocationsForSelectedPeriod();
    } catch (e) {
      setAllocationsError(errorText(e));
    } finally {
      setFundingBusy(false);
    }
  };

  const requestDeleteAllocation = (id: number) => {
    setAllocationToDelete(id);
    setIsConfirmModalOpen(true);
  };

  const confirmDeleteAllocation = async () => {
    if (allocationToDelete === null) return;
    try {
      await DeleteBudgetAllocation(allocationToDelete);
      fetchAllocationsForSelectedPeriod();
    } catch (err: any) {
      console.error(`Error deleting allocation ${allocationToDelete}:`, err);
      setAllocationsError(err.message || 'Failed to delete allocation');
    } finally {
      setIsConfirmModalOpen(false);
      setAllocationToDelete(null);
    }
  };

  // Inline Editing Handlers
  const startEditingAllocation = (allocation: models.BudgetAllocation) => {
    setEditingAllocationId(allocation.id);
    const reserved =
      allocationType(allocation) === 'Expense'
        ? fundingTotal(funding, allocation.categoryId) +
          (carry?.amounts?.[allocation.categoryId] || 0)
        : 0;
    setEditingAmount(
      String(Math.max(0, Math.round((allocation.allocatedAmount - reserved) * 100) / 100))
    );
  };

  const cancelEditingAllocation = () => {
    setEditingAllocationId(null);
    setEditingAmount('');
  };

  const saveAllocation = async (id: number) => {
    const extra = Number(editingAmount);
    if (!Number.isFinite(extra) || extra < 0) {
      // Could show toast error here
      setAllocationsError('Enter a finite, non-negative amount.');
      return;
    }
    const allocation = allocations.find((entry) => entry.id === id);
    if (!allocation) return;
    const reserved =
      allocationType(allocation) === 'Expense'
        ? fundingTotal(funding, allocation.categoryId) +
          (carry?.amounts?.[allocation.categoryId] || 0)
        : 0;
    const amount = Math.round((extra + reserved) * 100) / 100;
    try {
      await UpdateBudgetAllocation(id, amount);
      setEditingAllocationId(null);
      fetchAllocationsForSelectedPeriod();
    } catch (err: any) {
      console.error('Failed to update allocation', err);
      setAllocationsError(err.message || 'Failed to update allocation');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent, id: number) => {
    if (e.key === 'Enter') {
      saveAllocation(id);
    } else if (e.key === 'Escape') {
      cancelEditingAllocation();
    }
  };

  // Period Editing Handlers
  const openEditPeriodDialog = () => {
    if (!selectedPeriod) return;
    setEditPeriodName(selectedPeriod.name);
    // Format dates for input (YYYY-MM-DD)
    setEditPeriodStart(new Date(selectedPeriod.startDate).toISOString().split('T')[0]);
    setEditPeriodEnd(new Date(selectedPeriod.endDate).toISOString().split('T')[0]);
    setIsEditPeriodOpen(true);
  };

  const handleSavePeriod = async () => {
    if (!selectedPeriod) return;
    try {
      await UpdateBudgetPeriod(selectedPeriod.id, editPeriodName, editPeriodStart, editPeriodEnd);
      setIsEditPeriodOpen(false);
      fetchBudgetPeriods(); // Refresh list and selected period
    } catch (err: any) {
      console.error('Failed to update period', err);
      // Show error in dialog if possible, or alert
      alert('Failed to update period: ' + errorText(err));
    }
  };

  return (
    <div className="page-container max-w-7xl mx-auto py-8 px-6">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Budget</h1>
          <p className="text-muted-foreground mt-2">
            Give each category an envelope. Plan the money, track actual spending, and see what
            remains.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <BudgetDefaultsDialog
            categories={categories}
            period={selectedPeriod}
            disabled={isLoadingCategories || !!categoriesError}
            onSaved={() => {
              void fetchCategories();
              void fetchAllocationsForSelectedPeriod();
            }}
          />
          <Dialog open={isCreatePeriodOpen} onOpenChange={setIsCreatePeriodOpen}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="mr-2 h-4 w-4" />
                Create New Period
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Create New Budget Period</DialogTitle>
              </DialogHeader>
              <AddBudgetPeriodForm onBudgetPeriodAdded={handleBudgetPeriodAdded} />
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <BudgetCloseoutPanel
        onBrowseTransactions={onBrowseTransactions}
        revision={closeoutRevision}
        periods={budgetPeriods}
        selected={selectedPeriod}
        onSelect={handlePeriodSelect}
        onClosed={() => void fetchBudgetPeriods()}
        onStartNext={openHandoff}
      />

      {/* Carousel of Budget Periods */}
      <div className="mb-8">
        {isLoading && <p className="text-muted-foreground">Loading budget periods...</p>}
        {!isLoading && budgetPeriods.length === 0 && (
          <p className="text-muted-foreground">
            No budget periods found. Create one to get started!
          </p>
        )}
        {!isLoading && budgetPeriods.length > 0 && (
          <div className="flex gap-4 overflow-x-auto pb-4 snap-x">
            {budgetPeriods.map((period) => (
              <div key={period.id} className="min-w-[280px] snap-start">
                <BudgetPeriodItem
                  period={period}
                  isSelected={selectedPeriod?.id === period.id}
                  onClick={handlePeriodSelect}
                />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Selected Period Details */}
      <div className="space-y-6">
        {selectedPeriod && onRecurring && (
          <ScheduledActivityPreview
            key={`${selectedPeriod.startDate}-${selectedPeriod.endDate}`}
            title="Scheduled this budget period"
            from={String(selectedPeriod.startDate).slice(0, 10)}
            to={String(selectedPeriod.endDate).slice(0, 10)}
            onRecurring={onRecurring}
          />
        )}
        {selectedPeriod ? (
          <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_19rem]">
            <Card className="min-w-0">
              <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4">
                <div className="flex flex-wrap items-center gap-3">
                  <CardTitle>Envelopes for: {selectedPeriod.name}</CardTitle>
                  {activity && activity.activeIncomeSchedules > 0 && (
                    <p className="text-sm text-muted-foreground">
                      Expected scheduled income: {money(activity.expectedScheduledIncome)}
                    </p>
                  )}
                  <Button variant="ghost" size="icon" onClick={openEditPeriodDialog}>
                    <Edit2 className="h-4 w-4" />
                  </Button>
                </div>
                {!showAddAllocationForm && (
                  <div className="flex flex-wrap gap-2">
                    {selectedPeriod.status === 'Closed' && (
                      <Button
                        variant="outline"
                        onClick={async () => {
                          try {
                            await UpdateBudgetPeriodStatus(selectedPeriod.id, 'Open');
                            await fetchBudgetPeriods();
                          } catch (e: any) {
                            setAllocationsError(e.message || 'Unable to reopen budget');
                          }
                        }}
                        size="sm"
                      >
                        Reopen for review
                      </Button>
                    )}
                    {['Open', 'Closed'].includes(selectedPeriod.status) && (
                      <Button
                        variant="outline"
                        onClick={() => openHandoff(selectedPeriod)}
                        size="sm"
                      >
                        Start next period
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={fundingBusy || selectedPeriod.status !== 'Open'}
                      onClick={() => void updateFunding()}
                    >
                      {fundingBusy ? 'Updating…' : 'Update recurring funding'}
                    </Button>
                    <Button
                      variant="outline"
                      onClick={populateFromDefaults}
                      disabled={selectedPeriod.status !== 'Open'}
                      size="sm"
                    >
                      Populate defaults
                    </Button>
                    <Button onClick={() => setShowAddAllocationForm(true)} size="sm">
                      <Plus className="h-4 w-4 mr-2" />
                      Add Envelope
                    </Button>
                  </div>
                )}
              </CardHeader>
              <CardContent>
                <p className="mb-5 max-w-2xl text-xs text-muted-foreground">
                  Planned includes bill reserves, extra spending, and carryover. Updating recurring
                  funding adds changed reserves once without changing extra spending.
                </p>
                {carry && (
                  <div className="mb-4 space-y-2 text-sm">
                    <p>
                      Carried from {carry.sourceName}. Budgeted amounts include carried balances.
                    </p>
                    {carry.reviewError && (
                      <p role="alert" className="text-destructive">
                        {carry.reviewError}
                      </p>
                    )}
                    {Object.keys(carry.changes || {}).length > 0 && (
                      <div className="rounded border p-3">
                        <p>Changes to {carry.sourceName} affect these balances:</p>
                        <ul className="mt-2 space-y-1">
                          {Object.entries(carry.changes).map(([id, amount]) => (
                            <li key={id}>
                              {getCategoryName(Number(id))}: {money(amount)}
                            </li>
                          ))}
                        </ul>
                        <Button
                          className="mt-3"
                          size="sm"
                          variant="outline"
                          onClick={() => void reconcile()}
                          disabled={
                            reconciling ||
                            carry.sourceStatus !== 'Closed' ||
                            selectedPeriod.status !== 'Open'
                          }
                        >
                          Update carried balances
                        </Button>
                        {(carry.sourceStatus !== 'Closed' || selectedPeriod.status !== 'Open') && (
                          <p className="mt-2 text-muted-foreground">
                            Close the previous budget and reopen this one to update balances.
                          </p>
                        )}
                      </div>
                    )}
                    {carryError && (
                      <p role="alert" className="text-destructive">
                        {carryError}
                      </p>
                    )}
                  </div>
                )}
                {isLoadingAllocations && (
                  <p className="text-muted-foreground">Loading envelopes...</p>
                )}
                {allocationsError && <p className="text-destructive">Error: {allocationsError}</p>}

                {showAddAllocationForm ? (
                  <div className="bg-muted/30 p-6 rounded-lg border mb-6">
                    <h4 className="text-lg font-semibold mb-4">Add Envelope</h4>
                    {isLoadingCategories && <p>Loading categories for form...</p>}
                    {categoriesError && <p className="text-destructive">{categoriesError}</p>}
                    {!isLoadingCategories && !categoriesError && (
                      <AddBudgetAllocationForm
                        budgetPeriodId={selectedPeriod.id}
                        categories={categories}
                        existingAllocations={allocations}
                        onAllocationModified={handleAllocationModified}
                        allocationToEdit={null}
                        onCreateCategory={() => setIsCreateCategoryOpen(true)}
                      />
                    )}
                    <Button
                      variant="ghost"
                      onClick={() => setShowAddAllocationForm(false)}
                      className="mt-4"
                    >
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <>
                    {!isLoadingAllocations && !allocationsError && allocations.length === 0 && (
                      <div className="text-center py-12">
                        <p className="text-muted-foreground mb-4">
                          No envelopes found for this period.
                        </p>
                        <Button onClick={() => setShowAddAllocationForm(true)} variant="outline">
                          Create your first envelope
                        </Button>
                      </div>
                    )}
                    {!isLoadingAllocations && !allocationsError && allocations.length > 0 && (
                      <Table className="min-w-[620px]">
                        <TableHeader>
                          <TableRow>
                            <TableHead>Category / envelope</TableHead>
                            <TableHead className="text-right">Planned</TableHead>
                            <TableHead className="text-right">Actual</TableHead>
                            <TableHead className="text-right">Remaining</TableHead>
                            <TableHead className="text-right">
                              <span className="sr-only">Actions</span>
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {displayAllocations.map((alloc, index) => {
                            const key = groupKey(alloc);
                            const entries = allocations.filter((item) => groupKey(item) === key);
                            const planned = entries.reduce(
                              (sum, item) => sum + item.allocatedAmount,
                              0
                            );
                            const recorded = entries.reduce((sum, item) => sum + actual(item), 0);
                            const income = allocationType(alloc) === 'Income';
                            const remaining = income
                              ? Math.max(0, alloc.allocatedAmount - actual(alloc))
                              : alloc.allocatedAmount - actual(alloc);
                            const carried = carry?.amounts?.[alloc.categoryId] || 0;
                            return (
                              <React.Fragment key={alloc.id}>
                                {index === 0 || groupKey(displayAllocations[index - 1]) !== key ? (
                                  <TableRow className="bg-sky-500/5 hover:bg-sky-500/5">
                                    <TableCell className="font-bold">
                                      <button
                                        type="button"
                                        className="flex items-center gap-2 rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                        aria-expanded={!collapsed[key]}
                                        onClick={() =>
                                          setCollapsed((current) => ({
                                            ...current,
                                            [key]: !current[key],
                                          }))
                                        }
                                      >
                                        <span aria-hidden="true">{collapsed[key] ? '›' : '⌄'}</span>
                                        {allocationGroup(alloc)}
                                        <span className="text-xs font-normal text-muted-foreground">
                                          {entries.length}{' '}
                                          {entries.length === 1 ? 'envelope' : 'envelopes'}
                                        </span>
                                      </button>
                                    </TableCell>
                                    <TableCell className="text-right font-bold tabular-nums">
                                      {money(planned)}
                                    </TableCell>
                                    <TableCell className="text-right font-bold tabular-nums">
                                      {activity ? money(recorded) : '—'}
                                    </TableCell>
                                    <TableCell
                                      className={cn(
                                        'text-right font-bold tabular-nums',
                                        activity && !income && planned - recorded < 0
                                          ? 'text-rose-700 dark:text-rose-300'
                                          : 'text-emerald-700 dark:text-emerald-400'
                                      )}
                                    >
                                      {activity
                                        ? money(
                                            income
                                              ? Math.max(0, planned - recorded)
                                              : planned - recorded
                                          )
                                        : '—'}
                                    </TableCell>
                                    <TableCell />
                                  </TableRow>
                                ) : null}
                                {!collapsed[key] && (
                                  <TableRow>
                                    <TableCell className="min-w-48 py-5">
                                      <p className="font-semibold">
                                        {getCategoryName(alloc.categoryId)}
                                      </p>
                                      {carried !== 0 && (
                                        <p className="mt-1 text-xs text-muted-foreground">
                                          Carried {money(carried)}
                                        </p>
                                      )}
                                      {funding
                                        .filter((line) => line.categoryId === alloc.categoryId)
                                        .map((line) => (
                                          <p
                                            key={line.billId}
                                            className="mt-1 text-xs text-muted-foreground"
                                          >
                                            {line.name} · {money(line.amount)} reserved
                                          </p>
                                        ))}
                                      {funding.some(
                                        (line) => line.categoryId === alloc.categoryId
                                      ) && (
                                        <p className="mt-1 text-xs text-muted-foreground">
                                          Extra spending:{' '}
                                          {money(
                                            alloc.allocatedAmount -
                                              carried -
                                              fundingTotal(funding, alloc.categoryId)
                                          )}
                                        </p>
                                      )}
                                      {activity && (
                                        <div className="mt-3">
                                          <BudgetProgress
                                            planned={alloc.allocatedAmount}
                                            actual={actual(alloc)}
                                            income={income}
                                            label={`${getCategoryName(alloc.categoryId)} ${income ? 'income' : 'spending'}`}
                                          />
                                        </div>
                                      )}
                                    </TableCell>
                                    <TableCell className="text-right tabular-nums">
                                      {editingAllocationId === alloc.id ? (
                                        <div className="flex items-center justify-end gap-1">
                                          <Input
                                            aria-label={`${income ? 'Planned income' : 'Extra spending'} for ${getCategoryName(alloc.categoryId)}`}
                                            type="number"
                                            min="0"
                                            step="0.01"
                                            value={editingAmount}
                                            onChange={(e) => setEditingAmount(e.target.value)}
                                            onKeyDown={(e) => handleKeyDown(e, alloc.id)}
                                            className="h-8 w-24 text-right"
                                            autoFocus
                                          />
                                          <Button
                                            size="icon"
                                            variant="ghost"
                                            className="size-7 text-emerald-600"
                                            aria-label="Save planned amount"
                                            onClick={() => saveAllocation(alloc.id)}
                                          >
                                            <Save className="size-4" />
                                          </Button>
                                          <Button
                                            size="icon"
                                            variant="ghost"
                                            className="size-7"
                                            aria-label="Cancel planned amount"
                                            onClick={cancelEditingAllocation}
                                          >
                                            <X className="size-4" />
                                          </Button>
                                        </div>
                                      ) : (
                                        <button
                                          type="button"
                                          className="rounded-lg border px-3 py-2 font-medium hover:border-foreground/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                          aria-label={`Edit planned amount for ${getCategoryName(alloc.categoryId)}`}
                                          onClick={() => startEditingAllocation(alloc)}
                                        >
                                          {money(alloc.allocatedAmount)}
                                        </button>
                                      )}
                                    </TableCell>
                                    <TableCell className="text-right tabular-nums">
                                      {activity ? money(actual(alloc)) : '—'}
                                    </TableCell>
                                    <TableCell className="text-right">
                                      <span
                                        className={cn(
                                          'inline-block rounded-full px-3 py-1.5 font-semibold tabular-nums',
                                          !activity
                                            ? 'text-muted-foreground'
                                            : remaining < 0
                                              ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
                                              : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                                        )}
                                      >
                                        {activity ? money(remaining) : '—'}
                                      </span>
                                    </TableCell>
                                    <TableCell className="text-right">
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="text-muted-foreground hover:text-destructive"
                                        aria-label={`Delete ${getCategoryName(alloc.categoryId)} envelope`}
                                        onClick={() => requestDeleteAllocation(alloc.id)}
                                      >
                                        <Trash2 className="size-4" />
                                      </Button>
                                    </TableCell>
                                  </TableRow>
                                )}
                              </React.Fragment>
                            );
                          })}
                        </TableBody>
                      </Table>
                    )}
                    {activityError && (
                      <p role="alert" className="mt-3 text-sm text-destructive">
                        {activityError}
                      </p>
                    )}
                    {activityWarnings.map((warning) => (
                      <p key={warning} className="mt-3 text-sm text-muted-foreground">
                        {warning}
                      </p>
                    ))}
                  </>
                )}
              </CardContent>
            </Card>
            {!isLoadingAllocations && !allocationsError && (
              <BudgetSummary
                income={
                  allocations.some((a) => allocationType(a) === 'Income')
                    ? sumPlanned('Income')
                    : (activity?.expectedScheduledIncome ?? 0)
                }
                expenses={sumPlanned('Expense')}
                carry={allocations
                  .filter((a) => allocationType(a) === 'Expense')
                  .reduce((sum, a) => sum + (carry?.amounts?.[a.categoryId] ?? 0), 0)}
                actualIncome={Object.values(activity?.incomeByCategory ?? {}).reduce(
                  (sum, value) => sum + value,
                  0
                )}
                actualExpenses={Object.values(activity?.spentByCategory ?? {}).reduce(
                  (sum, value) => sum + value,
                  0
                )}
                ready={!!activity}
                reserves={funding.reduce((sum, line) => sum + line.amount, 0)}
                groups={expenseGroups}
                unbudgeted={Object.entries(activity?.spentByCategory ?? {})
                  .filter(([id]) => !allocations.some((a) => a.categoryId === Number(id)))
                  .reduce((sum, [, value]) => sum + value, 0)}
              />
            )}
          </div>
        ) : (
          <Card>
            <CardContent className="flex flex-col items-center justify-center py-12 text-center">
              <h3 className="text-lg font-semibold mb-2">No Period Selected</h3>
              <p className="text-muted-foreground">
                Select a budget period from the list above to view its envelopes.
              </p>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Edit Period Dialog */}
      <Dialog open={isHandoffOpen} onOpenChange={setIsHandoffOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {handoffSource?.status === 'Closed'
                ? 'Start next period'
                : 'Close and start next period'}
            </DialogTitle>
          </DialogHeader>
          <DialogDescription>
            {handoffSource?.status === 'Closed'
              ? 'The next period includes your category defaults and carried balances.'
              : `This closes ${handoffSource?.name} and carries remaining balances into the next period.`}
          </DialogDescription>
          {handoffError && (
            <div
              role="alert"
              className="rounded border border-amber-700 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-400 dark:bg-amber-950 dark:text-amber-100"
            >
              <p>{handoffError}</p>
              {handoffError.includes('unbudgeted bank transactions') &&
                onBrowseTransactions &&
                handoffSource && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-2"
                    onClick={() => {
                      setIsHandoffOpen(false);
                      onBrowseTransactions({
                        source: 'connected',
                        from: String(handoffSource.startDate).slice(0, 10),
                        to: String(handoffSource.endDate).slice(0, 10),
                        unresolvedOnly: true,
                      });
                    }}
                  >
                    Review unresolved transactions
                  </Button>
                )}
            </div>
          )}
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="next-period-name">New period name</Label>
              <Input
                id="next-period-name"
                value={nextPeriodName}
                onChange={(e) => setNextPeriodName(e.target.value)}
                placeholder="e.g., October Budget"
              />
            </div>
            <BudgetDateFields
              prefix="next-period"
              start={nextPeriodStart}
              end={nextPeriodEnd}
              onStart={setNextPeriodStart}
              onEnd={setNextPeriodEnd}
              cadence={nextPeriodCadence}
              onCadenceChange={setNextPeriodCadence}
            />
            <Button
              onClick={completeHandoff}
              disabled={isHandingOff || !nextPeriodName || !nextPeriodStart || !nextPeriodEnd}
              className="w-full"
            >
              {isHandingOff
                ? 'Starting…'
                : selectedPeriod?.status === 'Closed'
                  ? 'Create next period'
                  : 'Close current and start next period'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={isCreateCategoryOpen} onOpenChange={setIsCreateCategoryOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create a category</DialogTitle>
          </DialogHeader>
          <AddCategoryForm
            groups={categoryGroups}
            onCategoryAdded={handleCategoryCreatedFromBudget}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={isEditPeriodOpen} onOpenChange={setIsEditPeriodOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Budget Period</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="edit-name">Name</Label>
              <Input
                id="edit-name"
                value={editPeriodName}
                onChange={(e) => setEditPeriodName(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="edit-start">Start Date</Label>
                <Input
                  id="edit-start"
                  type="date"
                  value={editPeriodStart}
                  onChange={(e) => setEditPeriodStart(e.target.value)}
                  className="dark:[color-scheme:dark]"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-end">End Date</Label>
                <Input
                  id="edit-end"
                  type="date"
                  value={editPeriodEnd}
                  onChange={(e) => setEditPeriodEnd(e.target.value)}
                  className="dark:[color-scheme:dark]"
                />
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setIsEditPeriodOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSavePeriod}>Save Changes</Button>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={isConfirmModalOpen} onOpenChange={setIsConfirmModalOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. This will permanently delete the envelope allocation.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setAllocationToDelete(null)}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDeleteAllocation}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default BudgetPage;
