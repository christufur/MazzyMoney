import React, { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { FieldError } from '@/components/shared/FieldError';
import type { Budget } from '@/services/api';
import { IconBadge } from '@/components/shared/IconBadge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { categoryIcon } from '@/lib/category';
import { cn } from '@/lib/utils';

export interface CreateBudgetRequest {
  name: string;
  category: string;
  amount: number;
  rollover?: boolean;
  startMonth?: string;
}

export interface UpdateBudgetRequest {
  name?: string;
  category?: string;
  amount?: number;
  rollover?: boolean;
}

interface BudgetFormData {
  name: string;
  category: string;
  amount: string;
  rollover: boolean;
  startMonth: string;
}

export interface BudgetFormDialogProps {
  open: boolean;
  editingBudget: Budget | null;
  defaultStartMonth: string;
  categories: string[];
  loadingCategories: boolean;
  onRefreshCategories: () => void;
  onClose: () => void;
  onCreate: (data: CreateBudgetRequest) => Promise<void>;
  onUpdate: (id: string, data: UpdateBudgetRequest) => Promise<void>;
}

export const BudgetFormDialog: React.FC<BudgetFormDialogProps> = ({
  open,
  editingBudget,
  defaultStartMonth,
  categories,
  loadingCategories,
  onRefreshCategories,
  onClose,
  onCreate,
  onUpdate,
}) => {
  const [formData, setFormData] = useState<BudgetFormData>({
    name: '',
    category: '',
    amount: '',
    rollover: false,
    startMonth: defaultStartMonth,
  });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingBudget) {
      setFormData({
        name: editingBudget.name,
        category: editingBudget.category,
        amount: editingBudget.amount.toString(),
        rollover: editingBudget.rollover,
        startMonth: defaultStartMonth,
      });
    } else {
      setFormData({
        name: '',
        category: '',
        amount: '',
        rollover: false,
        startMonth: defaultStartMonth,
      });
    }
    setFormErrors({});
  }, [open, editingBudget, defaultStartMonth]);

  const validateForm = () => {
    const errors: Record<string, string> = {};

    if (!formData.name.trim()) errors.name = 'Give this budget a name.';
    if (!formData.category) errors.category = 'Pick a category.';
    if (!formData.amount || parseFloat(formData.amount) <= 0) errors.amount = 'Enter an amount above $0.';
    if (!editingBudget && !/^\d{4}-(0[1-9]|1[0-2])$/.test(formData.startMonth)) {
      errors.startMonth = 'Pick a start month.';
    }

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleAmountChange = (value: string) => {
    if (value === '' || /^\d*\.?\d*$/.test(value)) {
      setFormData((prev) => ({ ...prev, amount: value }));
      if (formErrors.amount && parseFloat(value) > 0) {
        setFormErrors((prev) => ({ ...prev, amount: '' }));
      }
    }
  };

  const handleAmountFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    if (e.target.value === '0') {
      setFormData((prev) => ({ ...prev, amount: '' }));
    }
  };

  const handleAmountBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    if (e.target.value === '') return;
    const numValue = parseFloat(e.target.value);
    if (!isNaN(numValue) && numValue > 0) {
      setFormData((prev) => ({ ...prev, amount: numValue.toFixed(2) }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    try {
      setSubmitting(true);
      setFormErrors({});

      if (editingBudget) {
        await onUpdate(editingBudget.id, {
          name: formData.name.trim(),
          category: formData.category,
          amount: parseFloat(formData.amount),
          rollover: formData.rollover,
        });
      } else {
        await onCreate({
          name: formData.name.trim(),
          category: formData.category,
          amount: parseFloat(formData.amount),
          rollover: formData.rollover,
          startMonth: formData.startMonth,
        });
      }

      onClose();
    } catch (err: any) {
      const errorMessage =
        err.response?.data?.error ||
        `Could not ${editingBudget ? 'save' : 'create'} this budget. Try again.`;

      if (errorMessage.includes('already have a')) {
        setFormErrors({ category: errorMessage });
      } else {
        setFormErrors({ general: errorMessage });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent className="md:max-w-md">
        <DialogHeader className="pr-8">
          <DialogTitle>{editingBudget ? 'Edit budget' : 'New budget'}</DialogTitle>
          <DialogDescription>
            {editingBudget
              ? 'Change the name, category, amount, or rollover.'
              : 'One category with a monthly amount. It repeats every month until you delete it.'}
          </DialogDescription>
        </DialogHeader>

        {formErrors.general && (
          <p className="rounded-md bg-negative-tint px-3 py-2 text-sm text-negative">{formErrors.general}</p>
        )}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="budget-name">Name</Label>
            <Input
              id="budget-name"
              type="text"
              value={formData.name}
              onChange={(e) => {
                setFormData((prev) => ({ ...prev, name: e.target.value }));
                if (formErrors.name) setFormErrors((prev) => ({ ...prev, name: '' }));
              }}
              placeholder="e.g., Groceries, Entertainment"
              aria-invalid={Boolean(formErrors.name)}
            />
            <FieldError message={formErrors.name} />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="budget-category">Category</Label>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={onRefreshCategories}
                disabled={loadingCategories}
                className="text-muted-foreground"
              >
                <RefreshCw className={cn(loadingCategories && 'animate-spin')} />
                Refresh
              </Button>
            </div>
            <Select
              value={formData.category}
              onValueChange={(value) => {
                setFormData((prev) => ({ ...prev, category: value }));
                if (formErrors.category) setFormErrors((prev) => ({ ...prev, category: '' }));
              }}
              disabled={loadingCategories}
            >
              <SelectTrigger
                id="budget-category"
                aria-label="Category"
                aria-invalid={Boolean(formErrors.category)}
                className="w-full"
              >
                <SelectValue placeholder={loadingCategories ? 'Loading categories…' : 'Pick a category'} />
              </SelectTrigger>
              <SelectContent>
                {categories.map((category) => (
                  <SelectItem key={category} value={category}>
                    <span className="flex items-center gap-2">
                      <IconBadge
                        {...categoryIcon(category)}
                        size="sm"
                        className="size-5 [&_svg]:size-3 [&_svg]:text-[var(--cat)]!"
                      />
                      <span>{category}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError message={formErrors.category} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="budget-amount">Monthly amount</Label>
            <div className="relative">
              <span
                aria-hidden
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground"
              >
                $
              </span>
              <Input
                id="budget-amount"
                type="text"
                inputMode="decimal"
                value={formData.amount}
                onChange={(e) => handleAmountChange(e.target.value)}
                onFocus={handleAmountFocus}
                onBlur={handleAmountBlur}
                className="pl-7 tabular-nums"
                placeholder="0.00"
                aria-invalid={Boolean(formErrors.amount)}
              />
            </div>
            <FieldError message={formErrors.amount} />
          </div>

          <div className="flex items-center gap-3">
            <Checkbox
              id="budget-rollover"
              checked={formData.rollover}
              onCheckedChange={(value) => setFormData((prev) => ({ ...prev, rollover: value === true }))}
            />
            <Label htmlFor="budget-rollover" className="font-normal">
              Roll over unused money to next month
            </Label>
          </div>

          {!editingBudget && (
            <div className="space-y-1.5">
              <Label htmlFor="budget-start">Start month</Label>
              <Input
                id="budget-start"
                type="month"
                value={formData.startMonth}
                onChange={(e) => {
                  setFormData((prev) => ({ ...prev, startMonth: e.target.value }));
                  if (formErrors.startMonth) setFormErrors((prev) => ({ ...prev, startMonth: '' }));
                }}
                aria-invalid={Boolean(formErrors.startMonth)}
              />
              <FieldError message={formErrors.startMonth} />
              <p className="text-xs text-muted-foreground">
                Spending already in this category counts from this month on.
              </p>
            </div>
          )}

          <DialogFooter className="pt-2 max-md:flex-col-reverse md:flex-row md:justify-end">
            <Button type="button" variant="outline" className="max-md:w-full" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" className="max-md:w-full" disabled={submitting}>
              {editingBudget ? 'Save changes' : 'Save budget'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
