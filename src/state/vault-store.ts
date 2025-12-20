import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";

export interface VaultEntry {
  id: string;
  name: string;
  addresses: string[]; // Multiple addresses for the same location
  gateCodes: string[];
  notes: string;
  photoUri?: string;
  category: "apartment" | "hotel" | "business" | "other";
  createdAt: number;
  updatedAt: number;
  // Legacy field for backward compatibility (migrated to addresses[])
  address?: string;
}

export type VaultFilter = "all" | "apartment" | "hotel";

interface VaultState {
  entries: VaultEntry[];

  // Actions
  addEntry: (entry: Omit<VaultEntry, "id" | "createdAt" | "updatedAt">) => void;
  updateEntry: (id: string, updates: Partial<Omit<VaultEntry, "id" | "createdAt">>) => void;
  deleteEntry: (id: string) => void;
  getEntry: (id: string) => VaultEntry | undefined;
  searchEntries: (query: string) => VaultEntry[];
  filterEntries: (filter: VaultFilter) => VaultEntry[];
  logLocationToVault: (address: string, gateCodes: string[], notes: string, category: VaultEntry["category"]) => void;
}

// Helper function to normalize address for matching
const normalizeAddress = (address: string): string => {
  return address.toLowerCase().trim();
};

// Helper function to check if two addresses match (case-insensitive, trimmed)
const addressesMatch = (addr1: string, addr2: string): boolean => {
  return normalizeAddress(addr1) === normalizeAddress(addr2);
};

// Migration function to convert legacy entries with address to addresses[]
const migrateEntry = (entry: any): VaultEntry => {
  // If entry already has addresses array, return as-is
  if (entry.addresses && Array.isArray(entry.addresses)) {
    return entry as VaultEntry;
  }
  
  // Migrate legacy address field to addresses array
  if (entry.address && typeof entry.address === "string") {
    return {
      ...entry,
      addresses: [entry.address],
      // Keep address field for backward compatibility during migration period
    } as VaultEntry;
  }
  
  // Fallback: empty addresses array (shouldn't happen, but be safe)
  return {
    ...entry,
    addresses: [],
  } as VaultEntry;
};

export const useVaultStore = create<VaultState>()(
  persist(
    (set, get) => {
      // Migrate entries on store initialization
      const migrateEntries = (entries: any[]): VaultEntry[] => {
        return entries.map(migrateEntry);
      };

      return {
        entries: [],

        addEntry: (entry) => {
          // Ensure addresses array is provided and non-empty
          const addresses = entry.addresses && entry.addresses.length > 0 
            ? entry.addresses.filter((addr: string) => addr.trim().length > 0)
            : [];
          
          if (addresses.length === 0) {
            throw new Error("At least one address is required");
          }

          const newEntry: VaultEntry = {
            ...entry,
            addresses,
            id: `vault-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          };
          set((state) => ({
            entries: [newEntry, ...state.entries],
          }));
        },

      updateEntry: (id, updates) => {
        set((state) => ({
          entries: state.entries.map((entry) =>
            entry.id === id
              ? { ...entry, ...updates, updatedAt: Date.now() }
              : entry
          ),
        }));
      },

      deleteEntry: (id) => {
        set((state) => ({
          entries: state.entries.filter((entry) => entry.id !== id),
        }));
      },

      getEntry: (id) => {
        return get().entries.find((entry) => entry.id === id);
      },

      searchEntries: (query) => {
        const lowerQuery = query.toLowerCase().trim();
        if (!lowerQuery) {
          const entries = get().entries;
          return migrateEntries(entries);
        }

        const entries = get().entries;
        const migratedEntries = migrateEntries(entries);

        return migratedEntries.filter((entry) => {
          // Create a searchable index from all text fields
          const searchIndex = [
            entry.name,
            ...entry.addresses,
            entry.notes,
            ...entry.gateCodes,
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();

          // Also check if query matches any word or fragment in the index
          return searchIndex.includes(lowerQuery);
        });
      },

      filterEntries: (filter) => {
        const entries = get().entries;
        const migratedEntries = migrateEntries(entries);

        if (filter === "all") {
          return migratedEntries;
        }

        return migratedEntries.filter((entry) => entry.category === filter);
      },

      logLocationToVault: (address, gateCodes, notes, category) => {
        const entries = get().entries;
        const migratedEntries = migrateEntries(entries);

        // Find existing entry by checking ALL addresses (case-insensitive match)
        const normalizedAddress = normalizeAddress(address);
        const existingEntry = migratedEntries.find((entry) =>
          entry.addresses.some((addr) => addressesMatch(addr, address))
        );

        if (existingEntry) {
          // Check if this address is already in the entry's addresses
          const addressExists = existingEntry.addresses.some((addr) =>
            addressesMatch(addr, address)
          );

          // Merge gate codes (avoid duplicates)
          const mergedGateCodes = Array.from(
            new Set([...existingEntry.gateCodes, ...gateCodes])
          );

          // Merge notes (avoid duplicates)
          const existingNotes = existingEntry.notes.trim();
          const newNotes = notes.trim();
          let mergedNotes = existingNotes;

          if (newNotes && !existingNotes.toLowerCase().includes(newNotes.toLowerCase())) {
            mergedNotes = existingNotes
              ? `${existingNotes}\n${newNotes}`
              : newNotes;
          }

          // Update existing entry
          // Add address if it doesn't already exist
          const updatedAddresses = addressExists
            ? existingEntry.addresses
            : [...existingEntry.addresses, address.trim()];

          get().updateEntry(existingEntry.id, {
            addresses: updatedAddresses,
            gateCodes: mergedGateCodes,
            notes: mergedNotes,
          });
        } else {
          // Create new entry with inferred category
          get().addEntry({
            name: address.split(",")[0].trim(), // Use first part of address as name
            addresses: [address.trim()],
            gateCodes,
            notes,
            category,
          });
        }
      },
      };
    },
    {
      name: "rout-vault-storage",
      storage: createJSONStorage(() => AsyncStorage),
      // Migrate entries on load
      onRehydrateStorage: () => (state) => {
        if (state?.entries) {
          state.entries = migrateEntries(state.entries);
        }
      },
    }
  )
);
