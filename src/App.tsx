/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dashboard } from '@/components/Dashboard';
import { Subjects } from '@/components/Subjects';
import { Today } from '@/components/Today';
import { Timetable } from '@/components/Timetable';
import { History } from '@/components/History';
import { CalendarPlanner } from '@/components/CalendarPlanner';
import { CertificationVault } from '@/components/CertificationVault';
import { Settings } from '@/components/Settings';
import { AuthModal } from '@/components/AuthModal';
import {
  LayoutDashboard,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  History as HistoryIcon,
  CalendarRange,
  Award,
  Settings as SettingsIcon,
  LogOut,
  LogIn,
} from 'lucide-react';
import { AttendanceProvider } from '@/lib/useAttendance';
import { AuthProvider, useAuth } from '@/src/context/AuthContext';
import { Button } from '@/components/ui/button';

function AppHeader() {
  const { user, isLoading, logout } = useAuth();
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');

  const openAuth = (mode: 'login' | 'register') => {
    setAuthMode(mode);
    setAuthModalOpen(true);
  };

  return (
    <header className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b pb-6">
      <div>
        <div className="flex items-center gap-2.5">
          <h1 className="text-3xl font-bold tracking-tight">AttendWise</h1>
        </div>
        <p className="text-muted-foreground mt-1 text-sm">
          Intelligent Attendance Planner & Certificates Vault
        </p>
      </div>

      <div className="flex items-center gap-3">
        {isLoading ? (
          <div className="h-9 w-24 bg-muted animate-pulse rounded-lg" />
        ) : user ? (
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 text-sm bg-muted/50 px-3 py-1.5 rounded-lg border">
              <div className="w-6 h-6 rounded-full bg-primary/10 text-primary flex items-center justify-center font-semibold text-xs">
                {user.displayName.charAt(0).toUpperCase()}
              </div>
              <div className="flex flex-col">
                <span className="font-medium text-xs leading-none">{user.displayName}</span>
                <span className="text-[10px] text-muted-foreground leading-tight mt-0.5">{user.email}</span>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={logout}
              className="text-xs text-muted-foreground hover:text-red-600 gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Log out</span>
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => openAuth('login')} className="gap-1.5 text-xs">
              <LogIn className="w-3.5 h-3.5" />
              Sign In
            </Button>
            <Button size="sm" onClick={() => openAuth('register')} className="text-xs">
              Sign Up
            </Button>
          </div>
        )}
      </div>

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        defaultMode={authMode}
      />
    </header>
  );
}

function MainContent() {
  const [activeTab, setActiveTab] = useState<string>('dashboard');

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col items-center p-4 sm:p-8">
      <div className="w-full max-w-5xl space-y-8">
        <AppHeader />

        <main>
          <Tabs value={activeTab} onValueChange={(val) => setActiveTab(String(val))} className="w-full">
            <div className="w-full overflow-x-auto overflow-y-hidden pb-1 mb-6">
              <TabsList className="w-full flex md:grid md:grid-cols-8 h-auto p-1.5 bg-muted/60 border rounded-xl gap-1">
                <TabsTrigger value="dashboard" className="flex-1 md:flex-initial flex items-center justify-center gap-1.5 py-2 px-2.5 text-xs sm:text-sm font-medium rounded-lg">
                  <LayoutDashboard className="w-4 h-4 shrink-0" />
                  <span className="truncate">Dashboard</span>
                </TabsTrigger>
                <TabsTrigger value="subjects" className="flex-1 md:flex-initial flex items-center justify-center gap-1.5 py-2 px-2.5 text-xs sm:text-sm font-medium rounded-lg">
                  <BookOpen className="w-4 h-4 shrink-0" />
                  <span className="truncate">Subjects</span>
                </TabsTrigger>
                <TabsTrigger value="today" className="flex-1 md:flex-initial flex items-center justify-center gap-1.5 py-2 px-2.5 text-xs sm:text-sm font-medium rounded-lg">
                  <CalendarCheck className="w-4 h-4 shrink-0" />
                  <span className="truncate">Today</span>
                </TabsTrigger>
                <TabsTrigger value="timetable" className="flex-1 md:flex-initial flex items-center justify-center gap-1.5 py-2 px-2.5 text-xs sm:text-sm font-medium rounded-lg">
                  <CalendarDays className="w-4 h-4 shrink-0" />
                  <span className="truncate">Timetable</span>
                </TabsTrigger>
                <TabsTrigger value="history" className="flex-1 md:flex-initial flex items-center justify-center gap-1.5 py-2 px-2.5 text-xs sm:text-sm font-medium rounded-lg">
                  <HistoryIcon className="w-4 h-4 shrink-0" />
                  <span className="truncate">History</span>
                </TabsTrigger>
                <TabsTrigger value="planner" className="flex-1 md:flex-initial flex items-center justify-center gap-1.5 py-2 px-2.5 text-xs sm:text-sm font-medium rounded-lg">
                  <CalendarRange className="w-4 h-4 shrink-0" />
                  <span className="truncate">Planner</span>
                </TabsTrigger>
                <TabsTrigger value="vault" className="flex-1 md:flex-initial flex items-center justify-center gap-1.5 py-2 px-2.5 text-xs sm:text-sm font-medium rounded-lg">
                  <Award className="w-4 h-4 shrink-0" />
                  <span className="truncate">Vault</span>
                </TabsTrigger>
                <TabsTrigger value="settings" className="flex-1 md:flex-initial flex items-center justify-center gap-1.5 py-2 px-2.5 text-xs sm:text-sm font-medium rounded-lg">
                  <SettingsIcon className="w-4 h-4 shrink-0" />
                  <span className="truncate">Settings</span>
                </TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value="dashboard" className="mt-0 outline-none">
              <Dashboard onNavigateTab={setActiveTab} />
            </TabsContent>

            <TabsContent value="subjects" className="mt-0 outline-none">
              <Subjects onNavigateTab={setActiveTab} />
            </TabsContent>

            <TabsContent value="today" className="mt-0 outline-none">
              <Today />
            </TabsContent>

            <TabsContent value="timetable" className="mt-0 outline-none">
              <Timetable />
            </TabsContent>

            <TabsContent value="history" className="mt-0 outline-none">
              <History />
            </TabsContent>

            <TabsContent value="planner" className="mt-0 outline-none">
              <CalendarPlanner />
            </TabsContent>

            <TabsContent value="vault" className="mt-0 outline-none">
              <CertificationVault />
            </TabsContent>

            <TabsContent value="settings" className="mt-0 outline-none">
              <Settings />
            </TabsContent>
          </Tabs>
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AttendanceProvider>
        <MainContent />
      </AttendanceProvider>
    </AuthProvider>
  );
}
