import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";

export interface VaultEntry {
  id: string;
  name: string;
  address: string;
  gateCodes: string[];
  notes: string;
  photoUri?: string;
  category: "apartment" | "hotel" | "business" | "other";
  createdAt: number;
  updatedAt: number;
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
  generateDummyVault: () => void;
}

export const useVaultStore = create<VaultState>()(
  persist(
    (set, get) => ({
      entries: [],

      addEntry: (entry) => {
        const newEntry: VaultEntry = {
          ...entry,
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
        if (!lowerQuery) return get().entries;

        return get().entries.filter((entry) => {
          // Create a searchable index from all text fields
          const searchIndex = [
            entry.name,
            entry.address,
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

        if (filter === "all") {
          return entries;
        }

        return entries.filter((entry) => entry.category === filter);
      },

      logLocationToVault: (address, gateCodes, notes, category) => {
        const entries = get().entries;

        // Find existing entry by address (case-insensitive match)
        const existingEntry = entries.find(
          (entry) => entry.address.toLowerCase().trim() === address.toLowerCase().trim()
        );

        if (existingEntry) {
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

          // Update existing entry (keep existing category)
          get().updateEntry(existingEntry.id, {
            gateCodes: mergedGateCodes,
            notes: mergedNotes,
          });
        } else {
          // Create new entry with inferred category
          get().addEntry({
            name: address.split(",")[0].trim(), // Use first part of address as name
            address,
            gateCodes,
            notes,
            category,
          });
        }
      },

      // Generate dummy vault entries (unified dummy system)
      generateDummyVault: () => {
        try {
          const generator = require("../utils/dummy-data-generator");
          if (generator && typeof generator.generateDummyVaultEntries === "function") {
            const vaultEntries = generator.generateDummyVaultEntries(10); // 10 dummy vault entries
            set({ entries: vaultEntries });
          } else {
            console.log("generateDummyVaultEntries() not found in dummy-data-generator");
          }
        } catch (e) {
          console.log("Error running generateDummyVault():", e);
        }
      },
    }),
    {
      name: "rout-vault-storage",
      storage: createJSONStorage(() => AsyncStorage),
    }
  )
);
