import { Platform } from "react-native";
import Constants from "expo-constants";
import Purchases, {
  CustomerInfo,
  PACKAGE_TYPE,
  PurchasesOfferings,
  PurchasesPackage,
  CustomerInfoUpdateListener,
} from "@revenuecat/purchases-react-native";
import { useSettingsStore } from "../state/settings-store";

type RevenueCatExtra = {
  REVENUECAT_API_KEY_IOS?: string;
  REVENUECAT_API_KEY_ANDROID?: string;
  REVENUECAT_API_KEY_IOS_PROD?: string;
  REVENUECAT_API_KEY_ANDROID_PROD?: string;
};

const extra = (Constants?.expoConfig?.extra ?? {}) as RevenueCatExtra;

const getApiKeyForPlatform = (): string | undefined => {
  if (__DEV__) {
    // Use test keys in development
    return Platform.OS === "ios"
      ? extra.REVENUECAT_API_KEY_IOS
      : extra.REVENUECAT_API_KEY_ANDROID;
  } else {
    // Use production keys in release/TestFlight builds
    return Platform.OS === "ios"
      ? extra.REVENUECAT_API_KEY_IOS_PROD
      : extra.REVENUECAT_API_KEY_ANDROID_PROD;
  }
};

const updateStoreFromCustomerInfo = (info: CustomerInfo | null): void => {
  const hasPro = Boolean(info?.entitlements?.active?.pro);
  useSettingsStore.getState().setProUser(hasPro);
};

let configured = false;
let customerInfoListener: CustomerInfoUpdateListener | null = null;

const ensureCustomerInfoListener = () => {
  if (customerInfoListener) {
    return;
  }

  customerInfoListener = (info: CustomerInfo) => {
    updateStoreFromCustomerInfo(info);
  };

  Purchases.addCustomerInfoUpdateListener(customerInfoListener);
};

const selectMonthlyPackage = (
  offerings: PurchasesOfferings | null
): PurchasesPackage | null => {
  if (!offerings?.current) {
    return null;
  }

  return (
    offerings.current.monthly ??
    offerings.current.availablePackages.find(
      (pkg) => pkg.packageType === PACKAGE_TYPE.MONTHLY
    ) ??
    offerings.current.availablePackages[0] ??
    null
  );
};

export const initRevenueCat = async (): Promise<void> => {
  if (configured) {
    return;
  }

  const apiKey = getApiKeyForPlatform();

  if (!apiKey) {
    console.warn("[RevenueCat] Missing API key for platform:", Platform.OS);
    return;
  }

  try {
    Purchases.configure({ apiKey });
    ensureCustomerInfoListener();
    const customerInfo = await Purchases.getCustomerInfo();
    updateStoreFromCustomerInfo(customerInfo);
    configured = true;
  } catch (error) {
    console.error("[RevenueCat] Failed to initialize:", error);
  }
};

export const getOfferings = async (): Promise<PurchasesOfferings | null> => {
  await initRevenueCat();

  try {
    const offerings = await Purchases.getOfferings();
    if (!offerings.current || offerings.current.availablePackages.length === 0) {
      console.warn("[RevenueCat] No offerings configured for the current user.");
      return null;
    }

    return offerings;
  } catch (error) {
    console.error("[RevenueCat] Error fetching offerings:", error);
    return null;
  }
};

export const purchaseMonthly = async (): Promise<CustomerInfo | null> => {
  await initRevenueCat();

  try {
    const offerings = await getOfferings();
    const monthlyPackage = selectMonthlyPackage(offerings);

    if (!monthlyPackage) {
      console.warn("[RevenueCat] No monthly package available for purchase.");
      return null;
    }

    const { customerInfo } = await Purchases.purchasePackage(monthlyPackage);
    updateStoreFromCustomerInfo(customerInfo);
    return customerInfo;
  } catch (error: any) {
    if (error?.userCancelled) {
      console.log("[RevenueCat] Purchase cancelled by user.");
      return null;
    }

    console.error("[RevenueCat] Purchase failed:", error);
    throw error;
  }
};

export const restorePurchases = async (): Promise<CustomerInfo | null> => {
  await initRevenueCat();

  try {
    const customerInfo = await Purchases.restorePurchases();
    updateStoreFromCustomerInfo(customerInfo);
    return customerInfo;
  } catch (error) {
    console.error("[RevenueCat] Restore failed:", error);
    throw error;
  }
};

export const hasActiveProEntitlement = (info: CustomerInfo | null): boolean => {
  return Boolean(info?.entitlements?.active?.pro);
};

