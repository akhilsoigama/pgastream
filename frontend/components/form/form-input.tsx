"use client";

import { Description, FieldError, Input, Label, TextField } from "@heroui/react";
import type { LucideIcon } from "lucide-react";
import { Controller, type Control, type FieldPath, type FieldValues } from "react-hook-form";
import { cn } from "@/lib/utils";

interface FormInputProps<TFieldValues extends FieldValues> {
  control: Control<TFieldValues>;
  name: FieldPath<TFieldValues>;
  label?: string;
  description?: string;
  placeholder?: string;
  type?: "text" | "email" | "password" | "url" | "number";
  autoComplete?: string;
  isDisabled?: boolean;
  icon?: LucideIcon;
  tone?: "dark" | "light";
  className?: string;
  containerClassName?: string;
}

export function FormInput<TFieldValues extends FieldValues>({
  control,
  name,
  label,
  description,
  placeholder,
  type = "text",
  autoComplete,
  isDisabled,
  icon: Icon,
  tone = "dark",
  className,
  containerClassName,
}: FormInputProps<TFieldValues>) {
  const isLight = tone === "light";

  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <TextField
          name={field.name}
          type={type}
          value={String(field.value ?? "")}
          onChange={field.onChange}
          onBlur={field.onBlur}
          isDisabled={isDisabled}
          isInvalid={Boolean(fieldState.error)}
          fullWidth
          className={cn("flex flex-col gap-1.5", containerClassName)}
        >
          {label && (
            <Label
              className={cn(
                "text-xs font-semibold tracking-[0.01em]",
                isLight ? "text-[#3f4842]" : "text-slate-200"
              )}
            >
              {label}
            </Label>
          )}

          <div className="relative">
            {Icon && (
              <Icon
                className={cn(
                  "pointer-events-none absolute top-1/2 left-3.5 z-10 size-4 -translate-y-1/2",
                  isLight ? "text-[#646d67]" : "text-slate-400"
                )}
              />
            )}
            <Input
              placeholder={placeholder}
              autoComplete={autoComplete}
              variant="secondary"
              fullWidth
              className={cn(
                "h-11 rounded-xl border text-[13.5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fy-a,#1d7347)]/30",
                isLight
                  ? "border-[#dde2de] bg-[#f5f6f5] text-[#131a15] placeholder:text-[#7c867f] hover:border-[#c3cdc6] focus:border-[var(--fy-a,#1d7347)] focus:bg-[#fdfdfc]"
                  : "border-white/15 bg-[#111712] text-[#e7eee9] placeholder:text-[#8d9891] hover:border-white/25 focus:border-[var(--fy-a,#34d399)]",
                Icon && "pl-10",
                className
              )}
            />
          </div>

          {description && !fieldState.error && (
            <Description
              className={cn("text-[11px]", isLight ? "text-[#646d67]" : "text-slate-400")}
            >
              {description}
            </Description>
          )}
          {fieldState.error?.message && (
            <FieldError
              className={cn("text-[11px] font-medium", isLight ? "text-[#c23b3b]" : "text-rose-400")}
            >
              {fieldState.error.message}
            </FieldError>
          )}
        </TextField>
      )}
    />
  );
}
