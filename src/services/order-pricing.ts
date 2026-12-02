import { calculateTaxBreakdown } from "@/lib/utils";
import type {
  FoodType,
  MenuProduct,
  ProductAddon,
  ProductCustomizationGroup,
  ProductCustomizationOption,
} from "@/types/database";

export interface AuthoritativeItemInput {
  productId: string;
  quantity: number;
  selectedOptionIds: string[];
  selectedAddonIds: string[];
  specialNote?: string;
}

export interface ComputedOrderItem {
  productId: string;
  productNameSnapshot: string;
  foodTypeSnapshot: FoodType;
  unitBasePricePaise: number;
  customizationTotalPaise: number;
  unitFinalPricePaise: number;
  quantity: number;
  lineTotalPaise: number;
  specialNote: string | null;
  customizations: Array<{
    customizationType: "OPTION" | "ADDON";
    groupNameSnapshot: string;
    optionNameSnapshot: string;
    pricePaise: number;
  }>;
}

export interface ComputedOrderPricing {
  items: ComputedOrderItem[];
  subtotalPaise: number;
  discountPaise: number;
  taxPaise: number;
  totalPaise: number;
}

export class OrderValidationError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "OrderValidationError";
    this.statusCode = statusCode;
  }
}

export function calculateAuthoritativeOrderTotals(params: {
  requestedItems: AuthoritativeItemInput[];
  productsById: Map<string, MenuProduct>;
  gstPercentage: number;
  taxInclusive: boolean;
  discountPaise?: number;
}): ComputedOrderPricing {
  const {
    requestedItems,
    productsById,
    gstPercentage,
    taxInclusive,
    discountPaise = 0,
  } = params;

  if (!requestedItems.length) {
    throw new OrderValidationError("Order must contain at least one item.", 400);
  }

  const computedItems: ComputedOrderItem[] = [];
  let subtotalPaise = 0;

  for (const reqItem of requestedItems) {
    const product = productsById.get(reqItem.productId);
    if (!product) {
      throw new OrderValidationError(
        "One or more selected menu items could not be found.",
        404
      );
    }

    if (!product.is_available || !product.is_in_stock) {
      throw new OrderValidationError(
        `"${product.name}" is currently unavailable or out of stock.`,
        409
      );
    }

    const groups: ProductCustomizationGroup[] = product.customization_groups ?? [];
    const addons: ProductAddon[] = product.addons ?? [];

    const optionsById = new Map<
      string,
      { group: ProductCustomizationGroup; option: ProductCustomizationOption }
    >();
    for (const group of groups) {
      for (const option of group.options ?? []) {
        optionsById.set(option.id, { group, option });
      }
    }

    const addonsById = new Map<string, ProductAddon>();
    for (const addon of addons) {
      addonsById.set(addon.id, addon);
    }

    const uniqueOptionIds = Array.from(new Set(reqItem.selectedOptionIds));
    const uniqueAddonIds = Array.from(new Set(reqItem.selectedAddonIds));

    // Group selection counts for validation
    const selectionsPerGroup = new Map<string, number>();
    const chosenCustomizations: ComputedOrderItem["customizations"] = [];
    let customizationTotalPaise = 0;

    for (const optId of uniqueOptionIds) {
      const entry = optionsById.get(optId);
      if (!entry) {
        throw new OrderValidationError(
          `Invalid customization option selected for "${product.name}".`,
          400
        );
      }
      if (!entry.option.is_available) {
        throw new OrderValidationError(
          `Option "${entry.option.name}" for "${product.name}" is currently unavailable.`,
          409
        );
      }

      const prevCount = selectionsPerGroup.get(entry.group.id) ?? 0;
      selectionsPerGroup.set(entry.group.id, prevCount + 1);

      customizationTotalPaise += entry.option.price_delta_paise;
      chosenCustomizations.push({
        customizationType: "OPTION",
        groupNameSnapshot: entry.group.name,
        optionNameSnapshot: entry.option.name,
        pricePaise: entry.option.price_delta_paise,
      });
    }

    // Validate required / min / max constraints on each customization group
    for (const group of groups) {
      const count = selectionsPerGroup.get(group.id) ?? 0;
      const minRequired = group.is_required ? Math.max(1, group.min_selections) : group.min_selections;
      if (count < minRequired) {
        throw new OrderValidationError(
          `Please select at least ${minRequired} option(s) for "${group.name}" on "${product.name}".`,
          400
        );
      }
      const maxAllowed =
        group.selection_type === "SINGLE" ? 1 : Math.max(1, group.max_selections);
      if (count > maxAllowed) {
        throw new OrderValidationError(
          `Too many options selected for "${group.name}" on "${product.name}".`,
          400
        );
      }
    }

    for (const addonId of uniqueAddonIds) {
      const addon = addonsById.get(addonId);
      if (!addon) {
        throw new OrderValidationError(
          `Invalid add-on selected for "${product.name}".`,
          400
        );
      }
      if (!addon.is_available) {
        throw new OrderValidationError(
          `Add-on "${addon.name}" for "${product.name}" is currently unavailable.`,
          409
        );
      }

      customizationTotalPaise += addon.price_paise;
      chosenCustomizations.push({
        customizationType: "ADDON",
        groupNameSnapshot: "Extra Toppings & Add-ons",
        optionNameSnapshot: addon.name,
        pricePaise: addon.price_paise,
      });
    }

    const unitFinalPricePaise = Math.max(
      0,
      product.base_price_paise + customizationTotalPaise
    );
    const lineTotalPaise = unitFinalPricePaise * reqItem.quantity;
    subtotalPaise += lineTotalPaise;

    computedItems.push({
      productId: product.id,
      productNameSnapshot: product.name,
      foodTypeSnapshot: product.food_type,
      unitBasePricePaise: product.base_price_paise,
      customizationTotalPaise,
      unitFinalPricePaise,
      quantity: reqItem.quantity,
      lineTotalPaise,
      specialNote: reqItem.specialNote?.trim() || null,
      customizations: chosenCustomizations,
    });
  }

  const taxBreakdown = calculateTaxBreakdown(
    subtotalPaise,
    discountPaise,
    gstPercentage,
    taxInclusive
  );

  return {
    items: computedItems,
    subtotalPaise,
    discountPaise,
    taxPaise: taxBreakdown.taxPaise,
    totalPaise: taxBreakdown.totalPaise,
  };
}
