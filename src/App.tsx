/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dashboard } from '@/components/Dashboard';
import { Today } from '@/components/Today';
import { History } from '@/components/History';
import { Settings } from '@/components/Settings';
import { Chatbot } from '@/components/Chatbot';
import { LayoutDashboard, Calendar, History as HistoryIcon, Settings as SettingsIcon, Bot } from 'lucide-react';
import { AttendanceProvider } from '@/lib/useAttendance';

export default function App() {
  return (
    <AttendanceProvider>
      <div className="min-h-screen bg-background text-foreground flex flex-col items-center p-4 sm:p-8">
        <div className="w-full max-w-5xl space-y-8">
          <header className="flex items-center justify-between border-b pb-6">
            <div>
              <h1 className="text-3xl font-bold tracking-tight">Attendance Tracker</h1>
              <p className="text-muted-foreground mt-1">
                Keep your attendance above 85% effortlessly.
              </p>
            </div>
          </header>

          <main>
            <Tabs defaultValue="today" className="w-full">
              <TabsList className="grid w-full grid-cols-5 mb-8">
                <TabsTrigger value="dashboard" className="flex items-center gap-2">
                  <LayoutDashboard className="w-4 h-4" />
                  <span className="hidden sm:inline">Dashboard</span>
                </TabsTrigger>
                <TabsTrigger value="today" className="flex items-center gap-2">
                  <Calendar className="w-4 h-4" />
                  <span className="hidden sm:inline">Today</span>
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
    </AttendanceProvider>
  );
}
