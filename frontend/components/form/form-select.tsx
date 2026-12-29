"use client";

import { FieldError, Label, ListBox, Select } from "@heroui/react";
import { Controller, type Control, type FieldPath, type FieldValues } from "react-hook-form";
import type { SelectOption } from "@/constants/studio.constants";
import { cn } from "@/lib/utils";

interface FormSelectProps<TFieldValues extends FieldValues> {
  control: Control<TFieldValues>;
  name: FieldPath<TFieldValues>;
  label?: string;
  placeholder?: string;
  options: SelectOption[];
  isDisabled?: boolean;
  tone?: "dark" | "light";
  triggerClassName?: string;
  containerClassName?: string;
}

export function FormSelect<TFieldValues extends FieldValues>({
  control,
  name,
  label,
  placeholder = "Select an option",
  options,
  isDisabled,
  tone = "dark",
  triggerClassName,
  containerClassName,
}: FormSelectProps<TFieldValues>) {
  const isLight = tone === "light";

  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Select
          name={field.name}
          value={field.value ?? null}
          onChange={(value) => value !== null && field.onChange(String(value))}
          onBlur={field.onBlur}
          isDisabled={isDisabled}
          isInvalid={Boolean(fieldState.error)}
          placeholder={placeholder}
          variant="secondary"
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

          <Select.Trigger
            className={cn(
              "h-11 rounded-xl border text-[13.5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fy-a,#1d7347)]/30",
              isLight
                ? "border-[#dde2de] bg-[#f5f6f5] text-[#131a15] hover:border-[#c3cdc6] data-[open=true]:border-[var(--fy-a,#1d7347)] data-[open=true]:bg-[#fdfdfc]"
                : "border-white/15 bg-[#111712] text-[#e7eee9] hover:border-white/25 data-[open=true]:border-[var(--fy-a,#34d399)]",
              triggerClassName
            )}
          >
            <Select.Value />
            <Select.Indicator />
          </Select.Trigger>

          <Select.Popover
            className={cn(
              "rounded-xl border shadow-xl",
              isLight
                ? "border-[#e3e7e4] bg-[#fdfdfc] text-[#131a15]"
                : "border-[#243029] bg-[#172019] text-[#e7eee9]"
            )}
          >
            <ListBox className="fy-scroll max-h-60 overflow-y-auto p-1">
              {options.map((option) => (
                <ListBox.Item
                  key={option.value}
                  id={option.value}
                  textValue={option.label}
                  className={cn(
                    "rounded-lg text-[13px]",
                    isLight
                      ? "text-[#131a15] data-[hovered=true]:bg-[#eef2ef]"
                      : "text-[#e7eee9] data-[hovered=true]:bg-white/10"
                  )}
                >
                  {option.label}
                  <ListBox.ItemIndicator />
                </ListBox.Item>
              ))}
            </ListBox>
          </Select.Popover>

          {fieldState.error?.message && (
            <FieldError
              className={cn("text-[11px] font-medium", isLight ? "text-[#c23b3b]" : "text-rose-400")}
            >
              {fieldState.error.message}
            </FieldError>
          )}
        </Select>
      )}
    />
  );
}
