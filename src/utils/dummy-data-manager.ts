import { generateDummyRoutes, generateDummyTips, generateDummyVaultEntries } from "./dummy-data-generator";
import { useDeliveryStore } from "../state/delivery-store";
import { useTipHistoryStore } from "../state/tip-history-store";
import { useVaultStore } from "../state/vault-store";

/**
 * Add dummy data to all stores
 */
export const addDummyData = () => {
  // Add dummy routes
  const dummyRoutes = generateDummyRoutes(5);
  const deliveryStore = useDeliveryStore.getState();
  const currentHistory = deliveryStore.routeHistory;
  
  // Filter out any existing dummy routes to avoid duplicates
  const nonDummyRoutes = currentHistory.filter(route => !route.id.startsWith("dummy-route-"));
  
  // Add new dummy routes
  useDeliveryStore.setState({
    routeHistory: [...dummyRoutes, ...nonDummyRoutes],
  });

  // Add dummy tips
  const dummyTips = generateDummyTips(30);
  const tipStore = useTipHistoryStore.getState();
  const currentTips = tipStore.entries;
  
  // Filter out any existing dummy tips to avoid duplicates
  const nonDummyTips = currentTips.filter(tip => !tip.orderKey?.startsWith("dummy-tip-"));
  
  // Add new dummy tips
  useTipHistoryStore.setState({
    entries: [...dummyTips, ...nonDummyTips],
  });

  // Add dummy vault entries
  const dummyVaultEntries = generateDummyVaultEntries(8);
  const vaultStore = useVaultStore.getState();
  const currentVaultEntries = vaultStore.entries;
  
  // Filter out any existing dummy vault entries to avoid duplicates
  const nonDummyVaultEntries = currentVaultEntries.filter(entry => !entry.id.startsWith("dummy-vault-"));
  
  // Add new dummy vault entries
  useVaultStore.setState({
    entries: [...dummyVaultEntries, ...nonDummyVaultEntries],
  });
};

/**
 * Remove all dummy data from all stores
 */
export const removeDummyData = () => {
  // Remove dummy routes
  const deliveryStore = useDeliveryStore.getState();
  const currentHistory = deliveryStore.routeHistory;
  const nonDummyRoutes = currentHistory.filter(route => !route.id.startsWith("dummy-route-"));
  
  useDeliveryStore.setState({
    routeHistory: nonDummyRoutes,
  });

  // Remove dummy tips
  const tipStore = useTipHistoryStore.getState();
  const currentTips = tipStore.entries;
  const nonDummyTips = currentTips.filter(tip => !tip.orderKey?.startsWith("dummy-tip-"));
  
  useTipHistoryStore.setState({
    entries: nonDummyTips,
  });

  // Remove dummy vault entries
  const vaultStore = useVaultStore.getState();
  const currentVaultEntries = vaultStore.entries;
  const nonDummyVaultEntries = currentVaultEntries.filter(entry => !entry.id.startsWith("dummy-vault-"));
  
  useVaultStore.setState({
    entries: nonDummyVaultEntries,
  });
};

