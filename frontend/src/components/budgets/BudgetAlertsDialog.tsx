import React, { useEffect, useState } from 'react';
import { FieldError } from '@/components/shared/FieldError';
import { budgetAPI, type Budget, type BudgetAlert } from '@/services/api';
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

const describeAlert = (alert: BudgetAlert) => {
  switch (alert.alertType) {
    case 'BUDGET_EXCEEDED':
      return 'Budget exceeded';
    case 'BUDGET_APPROACHING':
      return 'Approaching budget';
    case 'SPENDING_THRESHOLD':
    default:
      return 'Spending threshold';
  }
};

const PERCENT_PROBLEM = 'Enter a percent from 0 to 200.';

export interface BudgetAlertsDialogProps {
  budget: Budget | null;
  alerts: BudgetAlert[];
  onClose: () => void;
  onAlertsChange: (budgetId: string, nextAlerts: BudgetAlert[]) => void;
}

export const BudgetAlertsDialog: React.FC<BudgetAlertsDialogProps> = ({
  budget,
  alerts,
  onClose,
  onAlertsChange,
}) => {
  const [alertForm, setAlertForm] = useState({
    thresholdPercent: '90',
    alertType: 'BUDGET_APPROACHING' as BudgetAlert['alertType'],
    emailEnabled: true,
    isEnabled: true,
  });
  const [alertError, setAlertError] = useState<string | null>(null);
  const [percentError, setPercentError] = useState<string | undefined>();
  const [savingAlert, setSavingAlert] = useState(false);
  const [savingToggle, setSavingToggle] = useState<string | null>(null);

  useEffect(() => {
    if (!budget) return;
    setAlertForm({
      thresholdPercent: '90',
      alertType: 'BUDGET_APPROACHING',
      emailEnabled: true,
      isEnabled: true,
    });
    setAlertError(null);
    setPercentError(undefined);
  }, [budget]);

  const toggleAlertFlag = async (alert: BudgetAlert, field: 'isEnabled' | 'emailEnabled') => {
    if (!budget) return;
    setSavingToggle(`${alert.id}-${field}`);
    try {
      const response = await budgetAPI.updateAlert(budget.id, alert.id, { [field]: !alert[field] });
      onAlertsChange(
        budget.id,
        alerts.map((item) => (item.id === response.alert.id ? response.alert : item))
      );
    } catch (err: any) {
      setAlertError(err.response?.data?.error || 'Could not update this alert. Try again.');
    } finally {
      setSavingToggle(null);
    }
  };

  const removeAlert = async (alertId: string) => {
    if (!budget) return;
    try {
      await budgetAPI.deleteAlert(budget.id, alertId);
      onAlertsChange(
        budget.id,
        alerts.filter((item) => item.id !== alertId)
      );
    } catch (err: any) {
      setAlertError(err.response?.data?.error || 'Could not remove this alert. Try again.');
    }
  };

  const percent = Number(alertForm.thresholdPercent);
  const percentOk = alertForm.thresholdPercent !== '' && percent >= 0 && percent <= 200;

  const handleAddAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!budget) return;
    if (!percentOk) {
      setPercentError(PERCENT_PROBLEM);
      return;
    }

    try {
      setSavingAlert(true);
      setAlertError(null);
      const response = await budgetAPI.createAlert(budget.id, {
        thresholdPercent: parseFloat(alertForm.thresholdPercent),
        alertType: alertForm.alertType,
        emailEnabled: alertForm.emailEnabled,
        isEnabled: alertForm.isEnabled,
      });

      onAlertsChange(budget.id, [...alerts, response.alert]);
      setAlertForm({
        thresholdPercent: '90',
        alertType: 'BUDGET_APPROACHING',
        emailEnabled: true,
        isEnabled: true,
      });
    } catch (err: any) {
      setAlertError(err.response?.data?.error || 'Could not save this alert. Try again.');
    } finally {
      setSavingAlert(false);
    }
  };

  return (
    <Dialog
      open={Boolean(budget)}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent className="md:max-w-md">
        <DialogHeader className="pr-8">
          <DialogTitle>Alerts{budget ? ` for ${budget.name}` : ''}</DialogTitle>
          <DialogDescription>
            We tell you when this budget gets near its amount. Alerts check this month.
          </DialogDescription>
        </DialogHeader>

        {alertError && (
          <p role="alert" className="rounded-md bg-negative-tint px-3 py-2 text-sm text-negative">
            {alertError}
          </p>
        )}

        <ul className="md:max-h-64 md:overflow-y-auto">
          {alerts.map((alert) => {
            const busy =
              savingToggle === `${alert.id}-isEnabled` || savingToggle === `${alert.id}-emailEnabled`;
            return (
              <li
                key={alert.id}
                className="row-line flex items-center justify-between gap-3 py-3 last:border-b-0"
              >
                <div className="min-w-0">
                  <p className="text-base font-medium text-ink">
                    {`${describeAlert(alert)} · ${alert.thresholdPercent}%`}
                  </p>
                  <div className="mt-2 flex items-center gap-5">
                    <span className="flex items-center gap-2">
                      <Checkbox
                        id={`alert-${alert.id}-on`}
                        checked={alert.isEnabled}
                        disabled={busy}
                        onCheckedChange={() => toggleAlertFlag(alert, 'isEnabled')}
                      />
                      <Label htmlFor={`alert-${alert.id}-on`} className="font-normal text-muted-foreground">
                        On
                      </Label>
                    </span>
                    <span className="flex items-center gap-2">
                      <Checkbox
                        id={`alert-${alert.id}-email`}
                        checked={alert.emailEnabled}
                        disabled={busy}
                        onCheckedChange={() => toggleAlertFlag(alert, 'emailEnabled')}
                      />
                      <Label htmlFor={`alert-${alert.id}-email`} className="font-normal text-muted-foreground">
                        Email
                      </Label>
                    </span>
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  className="text-muted-foreground hover:text-negative"
                  onClick={() => removeAlert(alert.id)}
                >
                  Remove
                </Button>
              </li>
            );
          })}
          {alerts.length === 0 && (
            <li className="pb-1 text-sm text-muted-foreground">No alerts on this budget yet.</li>
          )}
        </ul>

        <form
          onSubmit={handleAddAlert}
          onChange={() => {
            setAlertError(null);
            setPercentError(undefined);
          }}
          noValidate
          className="space-y-4 border-t border-rule pt-4"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_8.5rem]">
            <div className="space-y-1.5">
              <Label htmlFor="alert-type">When</Label>
              <Select
                value={alertForm.alertType}
                onValueChange={(value) =>
                  setAlertForm((prev) => ({ ...prev, alertType: value as BudgetAlert['alertType'] }))
                }
              >
                <SelectTrigger id="alert-type" aria-label="When" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="BUDGET_APPROACHING">Approaching the amount</SelectItem>
                  <SelectItem value="BUDGET_EXCEEDED">Over the amount</SelectItem>
                  <SelectItem value="SPENDING_THRESHOLD">A custom threshold</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="alert-threshold">At this percent</Label>
              <div className="relative">
                <Input
                  id="alert-threshold"
                  type="number"
                  min={0}
                  max={200}
                  value={alertForm.thresholdPercent}
                  onChange={(e) => setAlertForm((prev) => ({ ...prev, thresholdPercent: e.target.value }))}
                  onBlur={() => !percentOk && setPercentError(PERCENT_PROBLEM)}
                  aria-invalid={Boolean(percentError)}
                  className="pr-7 tabular-nums"
                  required
                />
                <span
                  aria-hidden
                  className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground"
                >
                  %
                </span>
              </div>
              <FieldError message={percentError} />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5">
            <span className="flex items-center gap-2">
              <Checkbox
                id="alert-form-on"
                checked={alertForm.isEnabled}
                onCheckedChange={(value) => setAlertForm((prev) => ({ ...prev, isEnabled: value === true }))}
              />
              <Label htmlFor="alert-form-on" className="font-normal">
                Alert is on
              </Label>
            </span>
            <span className="flex items-center gap-2">
              <Checkbox
                id="alert-form-email"
                checked={alertForm.emailEnabled}
                onCheckedChange={(value) =>
                  setAlertForm((prev) => ({ ...prev, emailEnabled: value === true }))
                }
              />
              <Label htmlFor="alert-form-email" className="font-normal">
                Email me
              </Label>
            </span>
          </div>

          <DialogFooter className="pt-1 max-md:flex-col-reverse md:flex-row md:justify-end">
            <Button type="button" variant="outline" className="max-md:w-full" onClick={onClose}>
              Done
            </Button>
            <Button type="submit" className="max-md:w-full" disabled={savingAlert}>
              Add alert
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
