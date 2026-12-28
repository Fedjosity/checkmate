"use client";

import { useState, useEffect, useMemo } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import type { BankAccount } from "@checkmate/shared-types";
import {
  saveBankAccount,
  getBankAccount,
  getBanks,
  resolveBankAccount,
} from "@/lib/api/wallet";
import { getApiErrorMessage } from "@/lib/api/client";
import { useAuthStore } from "@/store/auth.store";
import { toast } from "sonner";
import { Input } from "../ui/Input";
import { Button } from "../ui/Button";
import { Skeleton } from "../ui/Skeleton";
import AccountBalanceIcon from "@mui/icons-material/AccountBalance";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import { CountrySelect, COUNTRIES } from "../utils/CountryDropdowns";

const bankAccountSchema = z.object({
  country: z.string().min(1, "Country is required"),
  bankCode: z.string().min(1, "Bank code is required"),
  accountNumber: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9-]{3,30}$/, "Account number must be 3–30 alphanumeric characters"),
});

type BankAccountFormValues = z.infer<typeof bankAccountSchema>;

function maskAccountNumber(accountNumber: string | undefined | null): string {
  if (!accountNumber || accountNumber.length <= 4) return accountNumber ?? "";
  return `${"•".repeat(Math.min(6, accountNumber.length - 4))}${accountNumber.slice(-4)}`;
}

export function BankAccountForm() {
  const queryClient = useQueryClient();
  const { user, setUser } = useAuthStore();
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [resolvedInfo, setResolvedInfo] = useState<{
    country: string;
    bankCode: string;
    accountNumber: string;
    name: string;
  } | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
    control,
    getValues,
    setValue,
  } = useForm<BankAccountFormValues>({
    resolver: zodResolver(bankAccountSchema),
    defaultValues: {
      country: "Nigeria",
      bankCode: "",
      accountNumber: "",
    },
  });

  const watchCountry = useWatch({ control, name: "country" });
  const watchBankCode = useWatch({ control, name: "bankCode" });
  const watchAccountNumber = useWatch({ control, name: "accountNumber" });

  const selectedCountryIso = useMemo(
    () => COUNTRIES.find((c) => c.name === watchCountry)?.iso ?? "",
    [watchCountry]
  );

  // Fetch saved bank account via React Query
  const savedAccountQuery = useQuery({
    queryKey: ["wallet", "bank-account", user?.uid],
    queryFn: async () => {
      const res = await getBankAccount();
      return (res.data?.bankAccount ?? null) as BankAccount | null;
    },
    enabled: Boolean(user?.uid),
  });

  const savedAccount = savedAccountQuery.data ?? null;

  // Fetch & cache bank list per country ISO
  const banksQuery = useQuery({
    queryKey: ["wallet", "banks", selectedCountryIso],
    queryFn: async () => {
      const res = await getBanks(selectedCountryIso);
      const list = res.data?.banks ?? [];
      return [...list].sort((a, b) => a.name.localeCompare(b.name));
    },
    enabled: Boolean(selectedCountryIso) && (!savedAccount || isEditing),
    staleTime: 1000 * 60 * 30, // 30 minutes
  });

  const banks = banksQuery.data ?? [];

  // Reset bankCode whenever the selected country changes
  useEffect(() => {
    setValue("bankCode", "");
  }, [watchCountry, setValue]);

  const resolvedName =
    resolvedInfo &&
    resolvedInfo.country === watchCountry &&
    resolvedInfo.bankCode === watchBankCode &&
    resolvedInfo.accountNumber === (watchAccountNumber ?? "").trim()
      ? resolvedInfo.name
      : null;

  const handleVerify = async () => {
    const { country, bankCode, accountNumber } = getValues();
    if (!bankCode || !accountNumber || accountNumber.trim().length < 3) {
      toast.error("Please enter a valid bank and account number first.");
      return;
    }

    setIsVerifying(true);
    const trimmedAcc = accountNumber.trim();
    try {
      const res = await resolveBankAccount(bankCode, trimmedAcc);
      const latest = getValues();
      if (latest.bankCode !== bankCode || latest.accountNumber.trim() !== trimmedAcc) {
        return; // Inputs changed while verification was in flight
      }
      if (res.data?.accountName) {
        setResolvedInfo({
          country,
          bankCode,
          accountNumber: trimmedAcc,
          name: res.data.accountName,
        });
        toast.success("Account verified successfully!");
      } else {
        toast.error("Could not verify account details.");
        setResolvedInfo(null);
      }
    } catch (err: unknown) {
      toast.error(getApiErrorMessage(err, "Failed to verify account"));
      setResolvedInfo(null);
    } finally {
      setIsVerifying(false);
    }
  };

  const onSubmit = async (data: BankAccountFormValues) => {
    if (!resolvedName) {
      toast.error("Please verify the account before saving.");
      return;
    }

    setIsSaving(true);
    try {
      const bankName =
        banks.find((b) => b.code === data.bankCode)?.name || data.bankCode;

      const res = await saveBankAccount({
        country: data.country,
        bankCode: data.bankCode,
        bankName,
        accountNumber: data.accountNumber.trim(),
      });

      if (res.data?.bankAccount) {
        const finalAccount: BankAccount = {
          ...res.data.bankAccount,
          bankName: res.data.bankAccount.bankName || bankName,
        };

        // Sync both React Query cache and AuthStore so WithdrawModal sees it immediately
        queryClient.setQueryData(
          ["wallet", "bank-account", user?.uid],
          finalAccount
        );
        if (user) {
          setUser({ ...user, bankAccount: finalAccount });
        }

        toast.success("Bank account saved successfully!");
        reset({ country: data.country, bankCode: "", accountNumber: "" });
        setResolvedInfo(null);
        setIsEditing(false);
      }
    } catch (err: unknown) {
      toast.error(getApiErrorMessage(err, "Failed to save bank account"));
    } finally {
      setIsSaving(false);
    }
  };

  if (!user) {
    return (
      <div className="p-4 rounded-xl border border-border bg-surface-bright text-center">
        <p className="text-sm text-muted">Sign in to manage your payout bank account.</p>
      </div>
    );
  }

  if (savedAccountQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-32" />
      </div>
    );
  }

  if (savedAccountQuery.isError) {
    return (
      <div className="p-4 rounded-xl border border-border bg-surface-bright text-center space-y-3">
        <p className="text-sm text-red-400">Failed to load saved bank account.</p>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => savedAccountQuery.refetch()}
          className="min-h-[44px]"
        >
          Try Again
        </Button>
      </div>
    );
  }

  const showForm = !savedAccount || isEditing;

  return (
    <div className="space-y-6">
      {savedAccount && !isEditing && (
        <div className="bg-surface-bright p-4 rounded-xl border border-border flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-12 h-12 rounded-full bg-gold/10 flex-shrink-0 flex items-center justify-center text-gold">
              <AccountBalanceIcon />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-white truncate">
                {savedAccount.bankName || "Saved Bank Account"}
              </p>
              <p className="text-xs text-muted font-stats-mono mt-1">
                {maskAccountNumber(savedAccount.accountNumber)}
              </p>
              <p className="text-xs text-gold font-bold uppercase tracking-widest mt-1 truncate">
                {savedAccount.accountName}
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setIsEditing(true)}
            className="text-xs min-h-[44px] flex-shrink-0"
          >
            Change
          </Button>
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
          <div className="space-y-2">
            <label className="text-xs font-bold text-muted uppercase tracking-widest">
              Country
            </label>
            <CountrySelect
              {...register("country")}
              allowedISOs={["NG", "GH", "KE", "UG", "ZA", "TZ", "RW", "US", "GB"]}
              className="min-h-[44px] h-auto"
            />
            {errors.country && (
              <p className="text-xs text-red-500 mt-1">{errors.country.message}</p>
            )}
          </div>

          <div className="space-y-2">
            <label className="text-xs font-bold text-muted uppercase tracking-widest">
              Select Bank
            </label>
            <select
              {...register("bankCode")}
              disabled={banksQuery.isLoading}
              className="w-full min-h-[44px] bg-background border border-border rounded-lg px-4 py-3 text-sm text-white focus:outline-none focus:border-gold/50 focus:ring-1 focus:ring-gold/50 transition-all appearance-none disabled:opacity-50"
            >
              <option value="">
                {banksQuery.isLoading ? "Loading banks..." : "Select a bank..."}
              </option>
              {banks.map((bank) => (
                <option key={bank.code} value={bank.code}>
                  {bank.name}
                </option>
              ))}
            </select>
            {banksQuery.isError && (
              <p className="text-xs text-red-400 mt-1">
                Could not load banks for {watchCountry}. Try again shortly.
              </p>
            )}
            {!banksQuery.isLoading && !banksQuery.isError && banks.length === 0 && watchCountry && (
              <p className="text-xs text-muted mt-1">No banks available for {watchCountry}.</p>
            )}
            {errors.bankCode && (
              <p className="text-xs text-red-500 mt-1">{errors.bankCode.message}</p>
            )}
          </div>

          <Input
            label="Account Number"
            type="text"
            placeholder="Account number"
            {...register("accountNumber")}
            error={errors.accountNumber?.message}
            className="font-stats-mono min-h-[44px]"
          />

          {resolvedName && (
            <div className="bg-green-500/10 border border-green-500/20 rounded-lg p-3 flex items-center gap-3">
              <CheckCircleIcon className="text-green-500 text-xl flex-shrink-0" />
              <div className="min-w-0">
                <p className="text-xs text-muted uppercase tracking-widest font-bold">
                  Verified Account Name
                </p>
                <p className="text-sm font-bold text-white truncate">{resolvedName}</p>
              </div>
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            {!resolvedName ? (
              <Button
                type="button"
                variant="secondary"
                isLoading={isVerifying}
                onClick={handleVerify}
                className="w-full sm:w-auto min-h-[44px]"
              >
                Verify Account Details
              </Button>
            ) : (
              <Button
                type="submit"
                variant="primary"
                isLoading={isSaving}
                className="w-full sm:w-auto min-h-[44px]"
              >
                Confirm & Save Account
              </Button>
            )}

            {savedAccount && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setIsEditing(false);
                  setResolvedInfo(null);
                }}
                className="w-full sm:w-auto min-h-[44px]"
              >
                Cancel
              </Button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
