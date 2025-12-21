import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";

export interface ScheduleEntry {
  id: string;
  dayOfWeek: number; // 0-6 (Sunday=0, Monday=1, etc.)
  startTime: string; // "HH:MM" format (24-hour, e.g., "17:00" for 5:00 PM)
}

interface ScheduleState {
  entries: ScheduleEntry[];
  notificationMinutesBefore: number; // 30 or 60
  scheduleImageUri: string | null; // URI of the uploaded schedule image
  addEntry: (entry: ScheduleEntry) => void;
  removeEntry: (id: string) => void;
  updateEntry: (id: string, entry: Partial<ScheduleEntry>) => void;
  setNotificationMinutesBefore: (minutes: number) => void;
  setScheduleImageUri: (uri: string | null) => void;
  clearSchedule: () => void;
  hasSchedule: () => boolean; // Derived state: true if schedule exists
}

export const useScheduleStore = create<ScheduleState>()(
  persist(
    (set, get) => ({
      entries: [],
      notificationMinutesBefore: 30, // Default to 30 minutes
      scheduleImageUri: null,

      addEntry: (entry) =>
        set((state) => ({
          entries: [...state.entries, entry],
        })),

      removeEntry: (id) =>
        set((state) => ({
          entries: state.entries.filter((entry) => entry.id !== id),
        })),

      updateEntry: (id, updates) =>
        set((state) => ({
          entries: state.entries.map((entry) =>
            entry.id === id ? { ...entry, ...updates } : entry
          ),
        })),

      setNotificationMinutesBefore: (minutes) =>
        set({ notificationMinutesBefore: minutes }),

      setScheduleImageUri: (uri) =>
        set({ scheduleImageUri: uri }),

      clearSchedule: () =>
        set({
          entries: [],
          scheduleImageUri: null,
        }),

      hasSchedule: () => {
        const state = get();
        return state.entries.length > 0 || state.scheduleImageUri !== null;
      },
    }),
    {
      name: "rout-schedule-storage",
      storage: createJSONStorage(() => AsyncStorage),
    }
  )
);
