import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister';
import { QueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import type { Session } from '@supabase/supabase-js';
import {
  Calculator,
  Calendar,
  ClipboardCheck,
  GraduationCap,
  LogOut,
  Menu,
  WifiOff,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError, OFFLINE_MUTATION_MESSAGE } from './api/client';
import { Toast, type ToastMessage } from './components/Toast';
import { AttendanceView } from './features/attendance/AttendanceView';
import { AuthScreen } from './features/auth/AuthScreen';
import { ExamView } from './features/exam/ExamView';
import { GpaView } from './features/gpa/GpaView';
import { MigrationScreen } from './features/migration/MigrationScreen';
import { DailyCheckinBanner } from './features/schedule/DailyCheckinBanner';
import { ScheduleView } from './features/schedule/ScheduleView';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  useCourseMutations,
  useCourses,
  useExamMutations,
  useGpaMutations,
  useGpaOverview,
  useMe,
  useSavedExams,
  useSchedule,
  useScheduleMutations,
  useTodayCheckins,
} from './hooks/useUnitoolQueries';
import { getTodayDateString } from './lib/calculations';
import { exportScheduleToICS } from './lib/ics';
import { hasPendingLegacyData } from './lib/legacyStorage';
import { supabase } from './lib/supabase';
import type { TabId } from './types/api';

const TAB_META: Record<TabId, { title: string; actionLabel: string }> = {
  attendance: { title: 'Devamsızlık Takibi', actionLabel: '+ Yeni Ders' },
  schedule: { title: 'Haftalık Program', actionLabel: '+ Ders Ekle' },
  gpa: { title: 'GPA & Hedef Hesaplayıcı', actionLabel: '+ Ders Ekle' },
  exam: { title: 'Vize / Final & Çan', actionLabel: 'Sıfırla' },
};

function AuthenticatedShell({ userEmail }: { userEmail: string | null }) {
  const isOnline = useOnlineStatus();
  const [activeTab, setActiveTab] = useState<TabId>('attendance');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [attendanceModalOpen, setAttendanceModalOpen] = useState(false);
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [examResetSignal, setExamResetSignal] = useState(0);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const showToast = useCallback((type: ToastMessage['type'], text: string) => {
    setToast({ id: Date.now(), type, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const handleMutationError = useCallback(
    (err: Error) => {
      if (err instanceof ApiError && err.isOffline) {
        showToast('offline', OFFLINE_MUTATION_MESSAGE);
      } else if (!navigator.onLine) {
        showToast('offline', OFFLINE_MUTATION_MESSAGE);
      } else {
        showToast('error', err.message || 'İşlem başarısız oldu.');
      }
    },
    [showToast]
  );

  const guardOnline = useCallback((): boolean => {
    if (!navigator.onLine) {
      showToast('offline', OFFLINE_MUTATION_MESSAGE);
      return false;
    }
    return true;
  }, [showToast]);

  // Queries (read-only cached via TanStack Query persister)
  const meQuery = useMe(true);
  const coursesQuery = useCourses();
  const scheduleQuery = useSchedule();
  const checkinsQuery = useTodayCheckins();
  const gpaQuery = useGpaOverview();
  const examsQuery = useSavedExams();

  // Mutations (online-only)
  const courseMuts = useCourseMutations(handleMutationError);
  const scheduleMuts = useScheduleMutations(handleMutationError);
  const gpaMuts = useGpaMutations(handleMutationError);
  const examMuts = useExamMutations(handleMutationError);

  const courses = coursesQuery.data ?? [];
  const scheduleSlots = scheduleQuery.data ?? [];
  const todayCheckins = checkinsQuery.data ?? [];
  const gpaOverview = gpaQuery.data;
  const savedExams = examsQuery.data ?? [];

  const allCourseNames = useMemo(() => {
    const names = new Set<string>();
    courses.forEach((c) => names.add(c.name));
    gpaOverview?.courses.forEach((g) => names.add(g.name));
    return Array.from(names);
  }, [courses, gpaOverview]);

  function handleHeaderAction() {
    if (activeTab === 'attendance') {
      if (guardOnline()) setAttendanceModalOpen(true);
    } else if (activeTab === 'schedule') {
      if (guardOnline()) setScheduleModalOpen(true);
    } else if (activeTab === 'gpa') {
      if (!guardOnline()) return;
      gpaMuts.createCourse.mutate({
        name: `Ders ${(gpaOverview?.courses.length ?? 0) + 1}`,
        credits: 5,
        grade_value: null,
      });
    } else if (activeTab === 'exam') {
      setExamResetSignal((n) => n + 1);
    }
  }

  function handleSyncSchedule() {
    if (!guardOnline()) return;
    scheduleMuts.syncToAttendance.mutate(undefined, {
      onSuccess: (res) => {
        showToast(
          'success',
          `Eşitleme tamamlandı: ${res.created_courses} yeni ders eklendi, ${res.updated_courses} ders güncellendi.`
        );
      },
    });
  }

  function handleExportICSFromDrawer() {
    const ok = exportScheduleToICS(scheduleSlots);
    if (!ok) {
      showToast('error', 'Önce haftalık programa ders eklemelisin.');
    }
    setDrawerOpen(false);
  }

  const navItems: { id: TabId; label: string; icon: typeof ClipboardCheck }[] = [
    { id: 'attendance', label: 'Devamsızlık Takibi', icon: ClipboardCheck },
    { id: 'schedule', label: 'Haftalık Program', icon: Calendar },
    { id: 'gpa', label: 'GPA & Hedef Hesaplayıcı', icon: GraduationCap },
    { id: 'exam', label: 'Vize / Final & Çan', icon: Calculator },
  ];

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-50">
      {/* Drawer Backdrop */}
      {drawerOpen && (
        <div
          onClick={() => setDrawerOpen(false)}
          className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm transition-opacity"
        />
      )}

      {/* Side Drawer */}
      <aside
        className={`safe-top-drawer fixed top-0 left-0 z-50 flex h-full w-72 flex-col justify-between border-r border-slate-800 bg-slate-900 p-5 transition-transform duration-300 ${
          drawerOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="flex items-center justify-between border-b border-slate-800 pb-4">
            <div className="flex items-center gap-2.5">
              <span className="rounded-lg bg-indigo-600 px-2.5 py-1 text-sm font-black text-white">
                UT
              </span>
              <div>
                <span className="block text-base font-bold leading-none text-white">UniTool</span>
                <span className="mt-1 block text-[11px] text-slate-400">
                  v5.0 Bulut &bull; Gemini AI
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="p-1 text-slate-400 hover:text-white"
              aria-label="Menüyü kapat"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <nav className="mt-6 space-y-2">
            <p className="mb-2 px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Modüller
            </p>
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setDrawerOpen(false);
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-semibold transition ${
                    isActive
                      ? 'bg-indigo-600 text-white shadow-lg'
                      : 'text-slate-300 hover:bg-slate-800/60'
                  }`}
                >
                  <Icon className="h-5 w-5 shrink-0" />
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="mt-6 space-y-2 border-t border-slate-800 pt-4">
            <p className="mb-1 px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Otomasyon
            </p>
            <button
              type="button"
              onClick={() => {
                handleSyncSchedule();
                setDrawerOpen(false);
              }}
              className="w-full rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-left text-xs font-medium text-emerald-300"
            >
              ⚡ Programı Devamsızlığa Eşitle
            </button>
            <button
              type="button"
              onClick={handleExportICSFromDrawer}
              className="w-full rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-left text-xs font-medium text-amber-300"
            >
              📲 iPhone Yoklama Alarmı Kur (.ics)
            </button>
          </div>
        </div>

        <div className="space-y-3 border-t border-slate-800 pt-3">
          <div className="truncate text-[11px] text-slate-400">
            {meQuery.data?.email || userEmail || 'Bulut Hesabı'}
            {meQuery.data?.active_semester && (
              <span className="mt-0.5 block text-[10px] text-indigo-400">
                Dönem: {meQuery.data.active_semester.name}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => supabase.auth.signOut()}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 py-2 text-xs font-semibold text-rose-300"
          >
            <LogOut className="h-3.5 w-3.5" />
            Çıkış Yap
          </button>
        </div>
      </aside>

      {/* Sticky Top Header */}
      <header className="safe-top-header sticky top-0 z-20 border-b border-slate-800 bg-[#090d16]/90 px-4 py-3.5 backdrop-blur-md">
        <div className="mx-auto flex max-w-md items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="-ml-1 rounded-xl border border-slate-800 bg-slate-900 p-2 text-slate-200 transition active:scale-95"
              aria-label="Menüyü aç"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-lg font-bold leading-none tracking-tight text-white">UniTool</h1>
              <p className="mt-1 text-[11px] font-medium text-indigo-400">
                {TAB_META[activeTab].title}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleHeaderAction}
            className="rounded-xl bg-indigo-600 px-3.5 py-2.5 text-xs font-semibold text-white shadow-lg transition active:scale-95"
          >
            {TAB_META[activeTab].actionLabel}
          </button>
        </div>
      </header>

      {/* Offline Read-Only Banner */}
      {!isOnline && (
        <div className="border-b border-amber-500/30 bg-amber-950/60 px-4 py-2 text-center text-[11px] font-medium text-amber-200">
          <span className="inline-flex items-center gap-1.5">
            <WifiOff className="h-3.5 w-3.5" />
            Çevrimdışı mod (Salt-Okunur Önbellek): Değişiklik için internet bağlantısı gerekli.
          </span>
        </div>
      )}

      {/* Main Content */}
      <main className="mx-auto mt-4 max-w-md space-y-4 px-4">
        <DailyCheckinBanner
          scheduleSlots={scheduleSlots}
          todayCheckins={todayCheckins}
          isSubmitting={scheduleMuts.answerCheckin.isPending}
          onAnswer={(slotId, status) => {
            if (!guardOnline()) return;
            scheduleMuts.answerCheckin.mutate({
              schedule_slot_id: slotId,
              checkin_date: getTodayDateString(),
              status,
            });
          }}
        />

        {activeTab === 'attendance' && (
          <AttendanceView
            courses={courses}
            isLoading={coursesQuery.isLoading}
            isModalOpen={attendanceModalOpen}
            onOpenModal={() => {
              if (guardOnline()) setAttendanceModalOpen(true);
            }}
            onCloseModal={() => setAttendanceModalOpen(false)}
            onGoToSchedule={() => setActiveTab('schedule')}
            onCreateCourse={async (data) => {
              if (!guardOnline()) return;
              await courseMuts.createCourse.mutateAsync(data);
            }}
            onDeleteCourse={(courseId) => {
              if (guardOnline()) courseMuts.deleteCourse.mutate(courseId);
            }}
            onAddAbsence={(courseId, hours, occurredOn) => {
              if (guardOnline())
                courseMuts.addAbsence.mutate({ courseId, hours, occurred_on: occurredOn });
            }}
            onDecrementAbsence={(courseId) => {
              if (guardOnline()) courseMuts.decrementAbsence.mutate(courseId);
            }}
            onDeleteAbsenceLog={(courseId, logId) => {
              if (guardOnline()) courseMuts.deleteAbsenceLog.mutate({ courseId, logId });
            }}
            isMutating={
              courseMuts.createCourse.isPending ||
              courseMuts.addAbsence.isPending ||
              courseMuts.decrementAbsence.isPending ||
              courseMuts.deleteAbsenceLog.isPending ||
              courseMuts.deleteCourse.isPending
            }
          />
        )}

        {activeTab === 'schedule' && (
          <ScheduleView
            scheduleSlots={scheduleSlots}
            todayCheckins={todayCheckins}
            isModalOpen={scheduleModalOpen}
            onOpenModal={() => {
              if (guardOnline()) setScheduleModalOpen(true);
            }}
            onCloseModal={() => setScheduleModalOpen(false)}
            onCreateSlot={async (data) => {
              if (!guardOnline()) return;
              await scheduleMuts.createSlot.mutateAsync(data);
            }}
            onBulkCreateSlots={async (items) => {
              if (!guardOnline()) return;
              await scheduleMuts.bulkCreateSlots.mutateAsync({
                items,
                sync_to_attendance: true,
              });
            }}
            onDeleteSlot={(slotId) => {
              if (guardOnline()) scheduleMuts.deleteSlot.mutate(slotId);
            }}
            onSyncToAttendance={handleSyncSchedule}
            onParseFile={async (file) => {
              if (!guardOnline()) throw new Error(OFFLINE_MUTATION_MESSAGE);
              return scheduleMuts.parseFile.mutateAsync(file);
            }}
            onNotify={showToast}
            isMutating={
              scheduleMuts.createSlot.isPending ||
              scheduleMuts.bulkCreateSlots.isPending ||
              scheduleMuts.deleteSlot.isPending ||
              scheduleMuts.syncToAttendance.isPending
            }
          />
        )}

        {activeTab === 'gpa' && (
          <GpaView
            overview={gpaOverview}
            onUpdateSettings={(body) => {
              if (guardOnline()) gpaMuts.updateSettings.mutate(body);
            }}
            onCreateCourse={() => {
              if (!guardOnline()) return;
              gpaMuts.createCourse.mutate({
                name: `Ders ${(gpaOverview?.courses.length ?? 0) + 1}`,
                credits: 5,
                grade_value: null,
              });
            }}
            onUpdateCourse={(courseId, body) => {
              if (guardOnline()) gpaMuts.updateCourse.mutate({ courseId, body });
            }}
            onDeleteCourse={(courseId) => {
              if (guardOnline()) gpaMuts.deleteCourse.mutate(courseId);
            }}
            onImportFromAttendance={() => {
              if (!guardOnline()) return;
              gpaMuts.importFromAttendance.mutate(undefined, {
                onSuccess: (res) => {
                  showToast(
                    'success',
                    res.added_count > 0
                      ? `${res.added_count} ders devamsızlık listesinden GPA'ya aktarıldı.`
                      : 'Tüm dersler zaten GPA listesinde mevcut.'
                  );
                },
              });
            }}
            isMutating={
              gpaMuts.updateSettings.isPending ||
              gpaMuts.createCourse.isPending ||
              gpaMuts.updateCourse.isPending ||
              gpaMuts.deleteCourse.isPending ||
              gpaMuts.importFromAttendance.isPending
            }
          />
        )}

        {activeTab === 'exam' && (
          <ExamView
            courseNames={allCourseNames}
            savedExams={savedExams}
            resetSignal={examResetSignal}
            onSaveExam={(body) => {
              if (!guardOnline()) return;
              examMuts.createExam.mutate(body, {
                onSuccess: () => showToast('success', 'Sınav hesabı kaydedildi.'),
              });
            }}
            onDeleteExam={(examId) => {
              if (guardOnline()) examMuts.deleteExam.mutate(examId);
            }}
            isMutating={examMuts.createExam.isPending || examMuts.deleteExam.isPending}
          />
        )}
      </main>

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [needsMigration, setNeedsMigration] = useState<boolean>(() => hasPendingLegacyData());

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthReady(true);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setNeedsMigration(hasPendingLegacyData());
    });

    return () => subscription.unsubscribe();
  }, []);

  const userId = session?.user.id ?? 'anon';

  const { queryClient, persister } = useMemo(() => {
    const qc = new QueryClient({
      defaultOptions: {
        queries: {
          staleTime: 60_000,
          gcTime: 1000 * 60 * 60 * 24, // 24h read-only cache
          retry: 1,
          refetchOnWindowFocus: false,
        },
        mutations: {
          networkMode: 'online',
          retry: false,
        },
      },
    });

    const p = createSyncStoragePersister({
      storage: typeof window !== 'undefined' ? window.localStorage : undefined,
      key: `unitool_rq_cache_v2_${userId}`,
    });

    return { queryClient: qc, persister: p };
  }, [userId]);

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#090d16] text-xs text-slate-400">
        UniTool yükleniyor...
      </div>
    );
  }

  if (!session) {
    return <AuthScreen />;
  }

  if (needsMigration) {
    return (
      <MigrationScreen
        userEmail={session.user.email ?? null}
        onComplete={() => setNeedsMigration(false)}
      />
    );
  }

  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{ persister, maxAge: 1000 * 60 * 60 * 24 }}
    >
      <AuthenticatedShell userEmail={session.user.email ?? null} />
    </PersistQueryClientProvider>
  );
}
