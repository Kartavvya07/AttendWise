/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dashboard } from '@/components/Dashboard';
import { Today } from '@/components/Today';
import { Timetable } from '@/components/Timetable';
import { History } from '@/components/History';
import { Settings } from '@/components/Settings';
import { Chatbot } from '@/components/Chatbot';
import { AuthModal } from '@/components/AuthModal';
import {
  LayoutDashboard,
  Calendar,
  CalendarDays,
  History as HistoryIcon,
  Settings as SettingsIcon,
  Bot,
  User,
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
          <span className="text-xs px-2 py-0.5 font-medium rounded-full bg-primary/10 text-primary border border-primary/20">
            v1.1 Alpha
          </span>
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
  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col items-center p-4 sm:p-8">
      <div className="w-full max-w-5xl space-y-8">
        <AppHeader />

        <main>
          <Tabs defaultValue="today" className="w-full">
            <TabsList className="grid w-full grid-cols-6 mb-8">
              <TabsTrigger value="dashboard" className="flex items-center gap-2">
                <LayoutDashboard className="w-4 h-4" />
                <span className="hidden sm:inline">Dashboard</span>
              </TabsTrigger>
              <TabsTrigger value="today" className="flex items-center gap-2">
                <Calendar className="w-4 h-4" />
                <span className="hidden sm:inline">Today</span>
              </TabsTrigger>
              <TabsTrigger value="timetable" className="flex items-center gap-2">
                <CalendarDays className="w-4 h-4" />
                <span className="hidden sm:inline">Timetable</span>
              </TabsTrigger>
              <TabsTrigger value="history" className="flex items-center gap-2">
                <HistoryIcon className="w-4 h-4" />
                <span className="hidden sm:inline">History</span>
              </TabsTrigger>
              <TabsTrigger value="assistant" className="flex items-center gap-2">
                <Bot className="w-4 h-4" />
                <span className="hidden sm:inline">Assistant</span>
              </TabsTrigger>
              <TabsTrigger value="settings" className="flex items-center gap-2">
                <SettingsIcon className="w-4 h-4" />
                <span className="hidden sm:inline">Settings</span>
              </TabsTrigger>
            </TabsList>

            <TabsContent value="dashboard" className="mt-0">
              <Dashboard />
            </TabsContent>

            <TabsContent value="today" className="mt-0">
              <Today />
            </TabsContent>

            <TabsContent value="timetable" className="mt-0">
              <Timetable />
            </TabsContent>

            <TabsContent value="history" className="mt-0">
              <History />
            </TabsContent>

            <TabsContent value="assistant" className="mt-0">
              <Chatbot />
            </TabsContent>

            <TabsContent value="settings" className="mt-0">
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
