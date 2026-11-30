"use client";

import { LoaderCircle, RefreshCw, RotateCcw, Trash2, X } from "lucide-react";
import { AdminProductOption, AdminProductOptionsInput } from "../../lib/admin";
import { ToggleSwitch } from "./ToggleSwitch";
import { formatRupiah } from "./format";

/** Sama dengan batas harga di admin_save_product_options (supabase/admin.sql). */
const MAX_OPTION_PRICE = 1_000_000;

export type OptionValueDraft = {
  id: string;
  value: string;
  /** Harga tambahan sebagai teks isian (hanya angka). */
  price: string;
  removed: boolean;
};

export type OptionGroupDraft = {
  id: string;
  name: string;
  input_type: string;
  is_required: boolean;
  max_selections: number | null;
  removed: boolean;
  values: OptionValueDraft[];
};

export type OptionsState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | {
      status: "ready";
      original: OptionGroupDraft[];
      draft: OptionGroupDraft[];
    };

export function toOptionDrafts(options: AdminProductOption[]): OptionGroupDraft[] {
  return options.map((option) => ({
    id: option.id,
    name: option.name,
    input_type: option.input_type,
    is_required: option.is_required,
    max_selections: option.max_selections,
    removed: false,
    values: option.values.map((value) => ({
      id: value.id,
      value: value.value,
      price: String(value.price),
      removed: false,
    })),
  }));
}

export function isOptionsDirty(state: OptionsState) {
  if (state.status !== "ready") return false;
  return JSON.stringify(state.draft) !== JSON.stringify(state.original);
}

/** Jumlah grup dan pilihan yang akan dihapus saat disimpan. */
export function countRemovals(groups: OptionGroupDraft[]) {
  let removedGroups = 0;
  let removedValues = 0;

  for (const group of groups) {
    if (group.removed) {
      removedGroups += 1;
      continue;
    }
    removedValues += group.values.filter((value) => value.removed).length;
  }

  return { removedGroups, removedValues };
}

/** Pesan error per grup (id grup -> pesan). Kosong = valid. */
export function validateOptionDrafts(groups: OptionGroupDraft[]) {
  const errors: Record<string, string> = {};

  for (const group of groups) {
    if (group.removed) continue;

    const kept = group.values.filter((value) => !value.removed);
    if (kept.length === 0) {
      errors[group.id] =
        "Sisakan minimal satu pilihan, atau hapus seluruh grup ini.";
      continue;
    }

    const badPrice = kept.some((value) => {
      const price = Number(value.price);
      return value.price === "" || !Number.isInteger(price) || price > MAX_OPTION_PRICE;
    });
    if (badPrice) {
      errors[group.id] = `Harga tambahan harus 0 sampai ${formatRupiah(MAX_OPTION_PRICE)}.`;
    }
  }

  return errors;
}

export function toOptionsInput(groups: OptionGroupDraft[]): AdminProductOptionsInput {
  return groups
    .filter((group) => !group.removed)
    .map((group) => ({
      id: group.id,
      is_required: group.is_required,
      values: group.values
        .filter((value) => !value.removed)
        .map((value) => ({ id: value.id, price: Number(value.price) })),
    }));
}

function selectionHint(group: OptionGroupDraft) {
  if (group.input_type !== "checkbox") return "Pilih satu";
  return group.max_selections
    ? `Boleh pilih sampai ${group.max_selections}`
    : "Boleh pilih lebih dari satu";
}

export function ProductOptionsEditor({
  state,
  showErrors,
  disabled,
  onChange,
  onRetry,
}: {
  state: OptionsState;
  showErrors: boolean;
  disabled: boolean;
  onChange: (draft: OptionGroupDraft[]) => void;
  onRetry: () => void;
}) {
  if (state.status === "loading") {
    return (
      <section className="rounded-[22px] bg-surface p-4 shadow-card" aria-busy="true">
        <p className="flex items-center gap-2 text-sm font-bold text-ink">
          Pilihan menu
          <LoaderCircle size={14} className="animate-spin text-muted" />
        </p>
        <div className="mt-3 space-y-2" aria-hidden="true">
          <div className="h-10 animate-pulse rounded-2xl bg-surface-alt" />
          <div className="h-10 animate-pulse rounded-2xl bg-surface-alt" />
        </div>
      </section>
    );
  }

  if (state.status === "error") {
    return (
      <section className="rounded-[22px] bg-surface p-4 shadow-card">
        <p className="text-sm font-bold text-ink">Pilihan menu</p>
        <p className="mt-1 text-xs text-red-600">{state.message}</p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-full bg-ink px-4 text-xs font-semibold text-white transition hover:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        >
          <RefreshCw size={13} /> Coba lagi
        </button>
      </section>
    );
  }

  const { draft } = state;
  const errors = showErrors ? validateOptionDrafts(draft) : {};
  const dirty = isOptionsDirty(state);
  const { removedGroups, removedValues } = countRemovals(draft);

  const updateGroup = (id: string, change: Partial<OptionGroupDraft>) =>
    onChange(draft.map((group) => (group.id === id ? { ...group, ...change } : group)));

  const updateValue = (
    groupId: string,
    valueId: string,
    change: Partial<OptionValueDraft>,
  ) =>
    onChange(
      draft.map((group) =>
        group.id === groupId
          ? {
              ...group,
              values: group.values.map((value) =>
                value.id === valueId ? { ...value, ...change } : value,
              ),
            }
          : group,
      ),
    );

  return (
    <section
      className="rounded-[22px] bg-surface p-4 shadow-card"
      aria-labelledby="product-options-title"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id="product-options-title" className="text-sm font-bold text-ink">
            Pilihan menu
          </h3>
          <p className="mt-0.5 text-[11px] leading-4 text-muted">
            {draft.length === 0
              ? "Produk ini tidak punya pilihan. Pembeli langsung memesan."
              : "Hapus pilihan yang tidak dijual, atur harga tambahan, dan tentukan mana yang wajib dipilih."}
          </p>
        </div>
        {dirty && (
          <button
            type="button"
            onClick={() => onChange(state.original)}
            disabled={disabled}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-surface-alt px-3 text-[11px] font-semibold text-secondary transition hover:bg-[#e8e8e8] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-wait"
          >
            <RotateCcw size={12} strokeWidth={2.2} />
            Kembalikan
          </button>
        )}
      </div>

      {draft.length > 0 && (
        <ul className="mt-3 space-y-3">
          {draft.map((group) => {
            const keptCount = group.values.filter((value) => !value.removed).length;
            const error = errors[group.id];

            if (group.removed) {
              return (
                <li
                  key={group.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border-[1.5px] border-dashed border-red-200 bg-red-50/60 px-3.5 py-3"
                >
                  <p className="min-w-0 text-xs text-red-700">
                    Grup <span className="font-semibold">{group.name}</span>{" "}
                    beserta {group.values.length} pilihannya akan dihapus.
                  </p>
                  <button
                    type="button"
                    onClick={() => updateGroup(group.id, { removed: false })}
                    disabled={disabled}
                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-surface px-3 text-[11px] font-semibold text-ink shadow-card transition hover:bg-primary-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <RotateCcw size={12} strokeWidth={2.2} />
                    Batal hapus
                  </button>
                </li>
              );
            }

            return (
              <li
                key={group.id}
                className={`rounded-2xl border-[1.5px] p-3 ${
                  error ? "border-red-300" : "border-border-subtle"
                }`}
              >
                {/* ===== KEPALA GRUP ===== */}
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-semibold text-ink">
                      {group.name}
                    </p>
                    <p className="text-[11px] text-muted tabular-nums">
                      {selectionHint(group)} · {keptCount} pilihan
                    </p>
                  </div>
                  <span
                    className={`shrink-0 text-[10px] font-semibold uppercase tracking-wide ${
                      group.is_required ? "text-primary-strong" : "text-muted"
                    }`}
                    aria-hidden="true"
                  >
                    {group.is_required ? "Wajib" : "Opsional"}
                  </span>
                  <ToggleSwitch
                    checked={group.is_required}
                    label={`${group.name} wajib dipilih`}
                    disabled={disabled}
                    onChange={() =>
                      updateGroup(group.id, { is_required: !group.is_required })
                    }
                  />
                  <button
                    type="button"
                    onClick={() => updateGroup(group.id, { removed: true })}
                    disabled={disabled}
                    className="grid size-9 shrink-0 place-items-center rounded-full text-muted transition hover:bg-red-50 hover:text-red-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
                    aria-label={`Hapus grup ${group.name}`}
                    title="Hapus seluruh grup"
                  >
                    <Trash2 size={16} strokeWidth={1.9} />
                  </button>
                </div>

                {/* ===== ISI GRUP ===== */}
                <ul className="mt-2.5 space-y-1.5">
                  {group.values.map((value) => (
                    <li
                      key={value.id}
                      className={`flex items-center gap-2 rounded-xl py-1 pl-3 pr-1 ${
                        value.removed ? "bg-red-50/60" : "bg-surface-alt"
                      }`}
                    >
                      <span
                        className={`min-w-0 flex-1 truncate text-xs ${
                          value.removed
                            ? "text-red-700/70 line-through"
                            : "font-medium text-ink"
                        }`}
                      >
                        {value.value}
                      </span>

                      {value.removed ? (
                        <button
                          type="button"
                          onClick={() =>
                            updateValue(group.id, value.id, { removed: false })
                          }
                          disabled={disabled}
                          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-surface px-3 text-[11px] font-semibold text-ink shadow-card transition hover:bg-primary-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          <RotateCcw size={12} strokeWidth={2.2} />
                          Batal
                        </button>
                      ) : (
                        <>
                          <label className="relative shrink-0">
                            <span className="sr-only">
                              Harga tambahan {value.value}
                            </span>
                            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-muted">
                              +Rp
                            </span>
                            <input
                              inputMode="numeric"
                              value={value.price}
                              onChange={(event) =>
                                updateValue(group.id, value.id, {
                                  price: event.target.value
                                    .replace(/[^\d]/g, "")
                                    .slice(0, 7),
                                })
                              }
                              disabled={disabled}
                              className="h-8 w-[104px] rounded-full border border-border-subtle bg-surface pl-10 pr-3 text-right text-xs font-semibold text-ink outline-none transition focus:border-primary focus:ring-4 focus:ring-primary/20 tabular-nums"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              updateValue(group.id, value.id, { removed: true })
                            }
                            disabled={disabled}
                            className="grid size-8 shrink-0 place-items-center rounded-full text-muted transition hover:bg-red-50 hover:text-red-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
                            aria-label={`Hapus pilihan ${value.value}`}
                          >
                            <X size={15} strokeWidth={2.2} />
                          </button>
                        </>
                      )}
                    </li>
                  ))}
                </ul>

                {error && (
                  <p role="alert" className="mt-2 px-1 text-[11px] text-red-600">
                    {error}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {(removedGroups > 0 || removedValues > 0) && (
        <p className="mt-3 rounded-2xl bg-amber-50 px-3 py-2.5 text-[11px] leading-4 text-amber-800">
          Saat disimpan akan dihapus permanen:{" "}
          {[
            removedGroups > 0 ? `${removedGroups} grup` : null,
            removedValues > 0 ? `${removedValues} pilihan` : null,
          ]
            .filter(Boolean)
            .join(" dan ")}
          . Pembeli yang sudah menaruh menu ini di keranjang dengan pilihan
          tersebut akan diminta menambahkannya ulang.
        </p>
      )}
    </section>
  );
}
