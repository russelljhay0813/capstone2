// _layout.tsx – Root layout for Expo Router (mobile app)
import { useEffect } from "react";
import { Slot } from "expo-router";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Provider as PaperProvider, Snackbar } from "react-native-paper";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { initDb } from "../src/lib/db";
import { useSyncStore } from "../src/lib/sync-store";
import { useToastStore } from "../src/lib/toast-store";
import NetInfo from "@react-native-community/netinfo";
import { fetchAttendanceHistory, fetchFacultyOfferings, fetchOfferingStudents } from "../src/lib/api";
import { getAuthData, isJwtExpired, deleteAuthData } from "../src/lib/storage";
import {
  replaceFacultyAssignmentCache,
  replaceOfferingRosterCache,
  upsertServerAttendance,
  upsertStudents,
} from "../src/lib/db";

const queryClient = new QueryClient();

export default function Layout() {
  const sync = useSyncStore();
  const { visible, message, hideToast } = useToastStore();

  useEffect(() => {
    let active = true;
    let stopSync: (() => void) | undefined;
    initDb()
      .then(() => {
        const cleanup = sync.init();
        if (active) stopSync = cleanup;
        else cleanup();
        void getAuthData()
          .then(async (auth) => {
            if (!auth?.token || auth.user.role !== "faculty" || isJwtExpired(auth.token)) {
              if (auth) await deleteAuthData();
              return;
            }
            const network = await NetInfo.fetch();
            if (network.isConnected !== true || network.isInternetReachable === false) return;
            const facultyId = auth.user.id;
            const offerings = await fetchFacultyOfferings();
            await replaceFacultyAssignmentCache(
              facultyId,
              offerings.map((offering) => ({ ...offering, facultyId })),
            );
            for (const offering of offerings) {
              const students = await fetchOfferingStudents(offering.id);
              await upsertStudents(students.map((student) => ({
                id: student.id,
                studentId: student.studentId,
                firstName: student.firstName,
                lastName: student.lastName,
                program: student.program ?? null,
                yearLevel: student.yearLevel ?? null,
                semester: student.semester ?? null,
                academicYear: student.academicYear ?? null,
              })));
              await replaceOfferingRosterCache(offering.id, students.map((student) => student.studentId));
              await upsertServerAttendance(await fetchAttendanceHistory(offering.id));
            }
          })
          .catch((error: unknown) => {
            const message = error instanceof Error ? error.message : String(error);
            useToastStore.getState().showToast(`Unable to refresh assigned subjects: ${message}`, "error");
          });
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        useToastStore.getState().showToast(`Unable to initialize local attendance storage: ${message}`, "error");
      });
    return () => {
      active = false;
      stopSync?.();
    };
  }, [sync.init]);

  return (
    <SafeAreaProvider>
      <PaperProvider>
        <QueryClientProvider client={queryClient}>
          <Slot />
          <Snackbar
            visible={visible}
            onDismiss={hideToast}
            duration={3000}
            action={{
              label: "Dismiss",
              onPress: hideToast,
            }}
          >
            {message}
          </Snackbar>
        </QueryClientProvider>
      </PaperProvider>
    </SafeAreaProvider>
  );
}